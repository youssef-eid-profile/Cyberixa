import { createClient } from '@libsql/client';

const db = createClient({
  url: process.env.TURSO_DATABASE_URL,
  authToken: process.env.TURSO_AUTH_TOKEN,
});

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') return res.status(200).end();

  const authHeader = req.headers.authorization || '';
  const token = authHeader.replace('Bearer ', '');
  const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;

  if (!ADMIN_PASSWORD || token !== ADMIN_PASSWORD) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  try {
    await db.execute(`
      CREATE TABLE IF NOT EXISTS certificates (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        course TEXT NOT NULL,
        date TEXT,
        partner_id TEXT DEFAULT '',
        partner_name TEXT DEFAULT '',
        partner_logo TEXT DEFAULT '',
        partner2_id TEXT DEFAULT '',
        partner2_name TEXT DEFAULT '',
        partner2_logo TEXT DEFAULT '',
        signature TEXT DEFAULT ''
      )
    `);

    await db.execute(`
      CREATE TABLE IF NOT EXISTS partners (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        logo TEXT DEFAULT '',
        contact_name TEXT DEFAULT '',
        contact_phone TEXT DEFAULT ''
      )
    `);

    await db.execute(`
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT DEFAULT ''
      )
    `);

    // Safe column migrations for certificates
    const cols = await db.execute("PRAGMA table_info(certificates)");
    const colNames = cols.rows.map(r => r.name);
    if (!colNames.includes('partner_id')) await db.execute("ALTER TABLE certificates ADD COLUMN partner_id TEXT DEFAULT ''");
    if (!colNames.includes('partner_name')) await db.execute("ALTER TABLE certificates ADD COLUMN partner_name TEXT DEFAULT ''");
    if (!colNames.includes('partner_logo')) await db.execute("ALTER TABLE certificates ADD COLUMN partner_logo TEXT DEFAULT ''");
    if (!colNames.includes('partner2_id')) await db.execute("ALTER TABLE certificates ADD COLUMN partner2_id TEXT DEFAULT ''");
    if (!colNames.includes('partner2_name')) await db.execute("ALTER TABLE certificates ADD COLUMN partner2_name TEXT DEFAULT ''");
    if (!colNames.includes('partner2_logo')) await db.execute("ALTER TABLE certificates ADD COLUMN partner2_logo TEXT DEFAULT ''");
    if (!colNames.includes('signature')) await db.execute("ALTER TABLE certificates ADD COLUMN signature TEXT DEFAULT ''");

    // Safe column migrations for partners
    const pCols = await db.execute("PRAGMA table_info(partners)");
    const pColNames = pCols.rows.map(r => r.name);
    if (!pColNames.includes('contact_name')) await db.execute("ALTER TABLE partners ADD COLUMN contact_name TEXT DEFAULT ''");
    if (!pColNames.includes('contact_phone')) await db.execute("ALTER TABLE partners ADD COLUMN contact_phone TEXT DEFAULT ''");

    const type = req.query.type || 'certs';

    // ================= SETTINGS (global signature) =================
    if (type === 'settings') {
      if (req.method === 'GET') {
        const result = await db.execute("SELECT key, value FROM settings");
        const out = {};
        result.rows.forEach(r => { out[r.key] = r.value; });
        return res.status(200).json(out);
      }
      if (req.method === 'POST') {
        const { signature } = req.body || {};
        await db.execute({
          sql: "INSERT OR REPLACE INTO settings (key, value) VALUES ('signature', ?)",
          args: [signature || ''],
        });
        return res.status(200).json({ success: true });
      }
      if (req.method === 'DELETE') {
        await db.execute("DELETE FROM settings WHERE key = 'signature'");
        await db.execute("UPDATE certificates SET signature = ''");
        return res.status(200).json({ success: true });
      }
    }

    // ================= PARTNERS =================
    if (type === 'partners') {
      if (req.method === 'GET') {
        const result = await db.execute('SELECT id, name, logo, contact_name, contact_phone FROM partners ORDER BY name ASC');
        return res.status(200).json(result.rows);
      }
      if (req.method === 'POST') {
        const { id, name, logo, contact_name, contact_phone } = req.body || {};
        if (!id || !name) return res.status(400).json({ error: 'Missing partner ID or name' });

        await db.execute({
          sql: 'INSERT OR REPLACE INTO partners (id, name, logo, contact_name, contact_phone) VALUES (?, ?, ?, ?, ?)',
          args: [id, name, logo || '', contact_name || '', contact_phone || ''],
        });
        await db.execute({
          sql: 'UPDATE certificates SET partner_name = ?, partner_logo = ? WHERE partner_id = ?',
          args: [name, logo || '', id],
        });
        await db.execute({
          sql: 'UPDATE certificates SET partner2_name = ?, partner2_logo = ? WHERE partner2_id = ?',
          args: [name, logo || '', id],
        });
        return res.status(201).json({ success: true });
      }
      if (req.method === 'DELETE') {
        const { id } = req.body || {};
        if (!id) return res.status(400).json({ error: 'Missing partner ID' });
        await db.execute({ sql: 'DELETE FROM partners WHERE id = ?', args: [id] });
        await db.execute({
          sql: "UPDATE certificates SET partner_id = '', partner_name = '', partner_logo = '' WHERE partner_id = ?",
          args: [id],
        });
        await db.execute({
          sql: "UPDATE certificates SET partner2_id = '', partner2_name = '', partner2_logo = '' WHERE partner2_id = ?",
          args: [id],
        });
        return res.status(200).json({ success: true });
      }
    }

    // ================= CERTIFICATES =================
    if (req.method === 'GET') {
      const result = await db.execute(`
        SELECT id, name, course, date,
               partner_id, partner_name, partner_logo,
               partner2_id, partner2_name, partner2_logo,
               signature
        FROM certificates
        ORDER BY date DESC
      `);
      return res.status(200).json(result.rows);
    }

    if (req.method === 'POST' && Array.isArray(req.body)) {
      const results = [];
      for (const item of req.body) {
        const {
          id, name, course, date,
          partner_id, partner_name, partner_logo,
          partner2_id, partner2_name, partner2_logo,
          signature
        } = item || {};
        if (!id || !name || !course) {
          results.push({ id, success: false, error: 'Missing fields' });
          continue;
        }
        try {
          await db.execute({
            sql: `INSERT INTO certificates
                  (id, name, course, date,
                   partner_id, partner_name, partner_logo,
                   partner2_id, partner2_name, partner2_logo,
                   signature)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            args: [
              id, name, course, date || '',
              partner_id || '', partner_name || '', partner_logo || '',
              partner2_id || '', partner2_name || '', partner2_logo || '',
              signature || ''
            ],
          });
          results.push({ id, success: true });
        } catch (e) {
          results.push({ id, success: false, error: 'Duplicate or DB error' });
        }
      }
      return res.status(200).json({ results });
    }

    if (req.method === 'POST') {
      const {
        id, name, course, date,
        partner_id, partner_name, partner_logo,
        partner2_id, partner2_name, partner2_logo,
        signature
      } = req.body || {};

      if (!id || !name || !course) return res.status(400).json({ error: 'Missing required fields' });

      await db.execute({
        sql: `INSERT INTO certificates
              (id, name, course, date,
               partner_id, partner_name, partner_logo,
               partner2_id, partner2_name, partner2_logo,
               signature)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          id, name, course, date || '',
          partner_id || '', partner_name || '', partner_logo || '',
          partner2_id || '', partner2_name || '', partner2_logo || '',
          signature || ''
        ],
      });
      return res.status(201).json({ success: true });
    }

    if (req.method === 'PUT') {
      const {
        id,
        partner_id, partner_name, partner_logo,
        partner2_id, partner2_name, partner2_logo,
        signature
      } = req.body || {};

      if (!id) return res.status(400).json({ error: 'Missing certificate ID' });

      await db.execute({
        sql: `UPDATE certificates
              SET partner_id = ?, partner_name = ?, partner_logo = ?,
                  partner2_id = ?, partner2_name = ?, partner2_logo = ?,
                  signature = ?
              WHERE id = ?`,
        args: [
          partner_id || '', partner_name || '', partner_logo || '',
          partner2_id || '', partner2_name || '', partner2_logo || '',
          signature || '', id
        ],
      });
      return res.status(200).json({ success: true });
    }

    if (req.method === 'DELETE') {
      const { id } = req.body || {};
      if (!id) return res.status(400).json({ error: 'Missing certificate ID' });
      await db.execute({ sql: 'DELETE FROM certificates WHERE id = ?', args: [id] });
      return res.status(200).json({ success: true });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('Manage error:', err);
    return res.status(500).json({ error: 'Database error' });
  }
}