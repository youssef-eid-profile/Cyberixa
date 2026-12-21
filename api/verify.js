import { createClient } from '@libsql/client';

const db = createClient({
  url: process.env.TURSO_DATABASE_URL,
  authToken: process.env.TURSO_AUTH_TOKEN,
});

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const { id } = req.query;
  if (!id) return res.status(400).json({ valid: false, error: 'Missing certificate ID' });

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
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT DEFAULT ''
      )
    `);

    const result = await db.execute({
      sql: `SELECT id, name, course, date,
                   partner_id, partner_name, partner_logo,
                   partner2_id, partner2_name, partner2_logo,
                   signature
            FROM certificates WHERE id = ?`,
      args: [id],
    });

    if (result.rows.length === 0) return res.status(404).json({ valid: false });

    const cert = result.rows[0];
    let signature = cert.signature || '';
    if (!signature) {
      const s = await db.execute("SELECT value FROM settings WHERE key = 'signature'");
      if (s.rows.length > 0) signature = s.rows[0].value || '';
    }

    return res.status(200).json({
      valid: true,
      name: cert.name,
      course: cert.course,
      date: cert.date || '',
      partner_id: cert.partner_id || '',
      partner_name: cert.partner_name || '',
      partner_logo: cert.partner_logo || '',
      partner2_id: cert.partner2_id || '',
      partner2_name: cert.partner2_name || '',
      partner2_logo: cert.partner2_logo || '',
      signature: signature || '',
    });
  } catch (err) {
    console.error('Verify error:', err);
    return res.status(500).json({ valid: false, error: 'Database error' });
  }
}