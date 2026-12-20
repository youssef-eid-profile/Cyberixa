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