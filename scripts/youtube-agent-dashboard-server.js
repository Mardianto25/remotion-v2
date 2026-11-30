import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

dotenv.config();

const ROOT = process.cwd();
const PUBLIC_DIR = path.join(ROOT, 'public');
const AGENT_DIR = path.join(ROOT, 'out', 'youtube-agent');
const PORT = Number(process.env.YOUTUBE_DASHBOARD_PORT || 3010);
const HOST = process.env.YOUTUBE_DASHBOARD_HOST || '127.0.0.1';
const app = express();

app.use(express.json({ limit: '2mb' }));
app.use(express.static(PUBLIC_DIR));

function readJson(filePath) {
  if (!fs.existsSync(filePath)) return null;
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function runNodeScript(relativePath) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(ROOT, relativePath)], {
      cwd: ROOT,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', chunk => { stdout += chunk.toString(); });
    child.stderr.on('data', chunk => { stderr += chunk.toString(); });
    child.on('error', reject);
    child.on('close', code => {
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error((stderr || stdout || `Process exit ${code}`).slice(-5000)));
    });
  });
}

app.get('/api/dashboard', (req, res) => {
  try {
    const metadata = readJson(path.join(AGENT_DIR, 'metadata.json'));
    const thumbnailBrief = readJson(path.join(AGENT_DIR, 'thumbnail-brief.json'));
    const performance = readJson(path.join(AGENT_DIR, 'performance.json'));
    const evaluationPath = path.join(AGENT_DIR, 'evaluation.md');
    const reviewPath = path.join(AGENT_DIR, 'review.md');
    res.json({
      ready: Boolean(metadata),
      metadata,
      thumbnailBrief,
      performance,
      evaluation: fs.existsSync(evaluationPath) ? fs.readFileSync(evaluationPath, 'utf8') : null,
      review: fs.existsSync(reviewPath) ? fs.readFileSync(reviewPath, 'utf8') : null,
      thumbnailUrl: fs.existsSync(path.join(PUBLIC_DIR, 'youtube-thumbnail.jpg')) ? '/youtube-thumbnail.jpg' : null,
      transcriptReady: fs.existsSync(path.join(PUBLIC_DIR, 'transcript.txt')),
      subtitlesReady: fs.existsSync(path.join(PUBLIC_DIR, 'subtitles.json'))
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/package', async (req, res) => {
  try {
    const result = await runNodeScript('scripts/youtube-agent-package.js');
    res.json({ success: true, output: result.stdout.slice(-3000) });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/api/performance', (req, res) => {
  try {
    const data = req.body;
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return res.status(400).json({ error: 'Payload performance harus berupa JSON object.' });
    }
    fs.mkdirSync(AGENT_DIR, { recursive: true });
    fs.writeFileSync(path.join(AGENT_DIR, 'performance.json'), JSON.stringify(data, null, 2));
    return res.json({ success: true });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

app.post('/api/evaluate', async (req, res) => {
  try {
    const performancePath = path.join(AGENT_DIR, 'performance.json');
    if (!fs.existsSync(performancePath)) {
      return res.status(400).json({ error: 'Simpan data performa terlebih dahulu.' });
    }
    const result = await runNodeScript('scripts/youtube-agent-evaluate.js');
    res.json({ success: true, output: result.stdout.slice(-3000) });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.listen(PORT, HOST, () => {
  console.log(`YouTube Agent Dashboard: http://${HOST}:${PORT}`);
});
