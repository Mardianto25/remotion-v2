import {
  completeYouTubeOAuth,
  createYouTubeOAuthUrl,
  getGrowthStatus,
  importVidiqSnapshot,
  runGrowthAnalysis,
  syncYouTubeChannel
} from './youtube-growth-agent.js';

export function registerYouTubeGrowthRoutes(app) {
  app.get('/api/growth/status', (req, res) => {
    res.json(getGrowthStatus());
  });

  app.get('/api/youtube/oauth/start', (req, res) => {
    try {
      res.redirect(createYouTubeOAuthUrl());
    } catch (error) {
      res.status(400).send(error.message);
    }
  });

  app.get('/api/youtube/oauth/callback', async (req, res) => {
    try {
      if (req.query.error) throw new Error(String(req.query.error));
      await completeYouTubeOAuth(String(req.query.code || ''), String(req.query.state || ''));
      res.redirect('/youtube-agent-dashboard.html?youtube=connected');
    } catch (error) {
      res.status(400).send('Koneksi YouTube gagal: ' + error.message);
    }
  });

  app.post('/api/growth/sync', async (req, res) => {
    try {
      const data = await syncYouTubeChannel();
      res.json({ success: true, data, status: getGrowthStatus() });
    } catch (error) {
      res.status(400).json({ success: false, error: error.message });
    }
  });

  app.post('/api/growth/vidiq-import', (req, res) => {
    try {
      const snapshot = importVidiqSnapshot(req.body);
      res.json({ success: true, snapshot, status: getGrowthStatus() });
    } catch (error) {
      res.status(400).json({ success: false, error: error.message });
    }
  });

  app.post('/api/growth/analyze', async (req, res) => {
    try {
      const report = await runGrowthAnalysis();
      res.json({ success: true, report, status: getGrowthStatus() });
    } catch (error) {
      res.status(400).json({ success: false, error: error.message });
    }
  });
}
