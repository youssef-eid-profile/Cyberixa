import { createClient } from '@libsql/client';

const db = createClient({
  url: process.env.TURSO_DATABASE_URL,
  authToken: process.env.TURSO_AUTH_TOKEN,
});

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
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
        date TEXT
      )
    `);

    if (req.method === 'GET') {
      const result = await db.execute('SELECT id, name, course, date FROM certificates ORDER BY date DESC');
      return res.status(200).json(result.rows);
    }

    // BULK INSERT: body is an array of { id, name, course, date }
    if (req.method === 'POST' && Array.isArray(req.body)) {
      const results = [];
      for (const item of req.body) {
        const { id, name, course, date } = item || {};
        if (!id || !name || !course) {
          results.push({ id, success: false, error: 'Missing fields' });
          continue;
        }
        try {
          await db.execute({
            sql: 'INSERT INTO certificates (id, name, course, date) VALUES (?, ?, ?, ?)',
            args: [id, name, course, date || ''],
          });
          results.push({ id, success: true });
        } catch (e) {
          results.push({ id, success: false, error: 'Duplicate or DB error' });
        }
      }
      return res.status(200).json({ results });
    }

    // SINGLE INSERT
    if (req.method === 'POST') {
      const { id, name, course, date } = req.body || {};
      if (!id || !name || !course) {
        return res.status(400).json({ error: 'Missing required fields' });
      }
      await db.execute({
        sql: 'INSERT INTO certificates (id, name, course, date) VALUES (?, ?, ?, ?)',
        args: [id, name, course, date || ''],
      });
      return res.status(201).json({ success: true });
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