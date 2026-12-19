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
        date TEXT
      )
    `);

    const result = await db.execute({
      sql: 'SELECT id, name, course, date FROM certificates WHERE id = ?',
      args: [id],
    });

    if (result.rows.length === 0) {
      return res.status(404).json({ valid: false });
    }

    const cert = result.rows[0];
    return res.status(200).json({
      valid: true,
      name: cert.name,
      course: cert.course,
      date: cert.date || '',
    });
  } catch (err) {
    console.error('Verify error:', err);
    return res.status(500).json({ valid: false, error: 'Database error' });
  }
}