import express from 'express';
import path from 'node:path';
import dotenv from 'dotenv';
import { registerYouTubeDashboardRoutes } from './youtube-agent-dashboard-routes.js';

dotenv.config();

const app = express();
const ROOT = process.cwd();
const PUBLIC_DIR = path.join(ROOT, 'public');
const PORT = Number(process.env.YOUTUBE_DASHBOARD_PORT || 3010);
const HOST = process.env.YOUTUBE_DASHBOARD_HOST || '127.0.0.1');

app.use(express.json({ limit: '2mb' }));
app.use(express.static(PUBLIC_DIR));
registerYouTubeDashboardRoutes(app);

app.listen(PORT, HOST, () => {
  console.log(`YouTube Agent Dashboard: http://${HOST}:${PORT}/youtube-agent-dashboard.html`);
});
