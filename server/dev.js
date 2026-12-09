import { spawn } from 'node:child_process';
import express from 'express';
import { ensureDbReady } from './db.js';
import { apiRouter } from './routes.js';

await ensureDbReady();

const app = express();
app.use(express.json({ limit: '2mb' }));
app.use('/api', apiRouter);

const API_PORT = 3001;
const server = app.listen(API_PORT, '0.0.0.0', () => {
  console.log(`[API] Server listening on http://localhost:${API_PORT}`);
});

const viteCmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const vite = spawn(viteCmd, ['vite', '--host'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

function shutdown() {
  vite.kill();
  server.close();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
