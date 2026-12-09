import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { ensureDbReady } from './db.js';
import { apiRouter } from './routes.js';

await ensureDbReady();

const app = express();
app.use(express.json({ limit: '2mb' }));

app.use('/api', apiRouter);

const distDir = path.resolve(process.cwd(), 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

const PORT = Number(process.env.PORT || 3000);
app.listen(PORT, '0.0.0.0', () => {
  console.log(`==================================================`);
  console.log(`Ứng dụng đặt xe Chi Cục Chăn Nuôi và Thú y TPHCM đang chạy tại:`);
  console.log(`- Máy chủ nội bộ: http://localhost:${PORT}`);
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        console.log(`- Điện thoại/Tablet (LAN): http://${net.address}:${PORT}`);
      }
    }
  }
  console.log(`==================================================`);
});
