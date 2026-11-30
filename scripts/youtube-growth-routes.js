import {
  completeYouTubeOAuth,
  createYouTubeOAuthUrl,
  getYouTubeOAuthConfigStatus,
  getGrowthStatus,
  disconnectYouTube,
  importVidiqSnapshot,
  runGrowthAnalysis,
  syncYouTubeChannel
} from './youtube-growth-agent.js';

export function registerYouTubeGrowthRoutes(app) {
  app.get('/api/growth/status', (req, res) => {
    res.json(getGrowthStatus());
  });

  app.post('/api/youtube/oauth/disconnect', (req, res) => {
    try {
      disconnectYouTube();
      res.json({ success: true, status: getGrowthStatus() });
    } catch (error) {
      res.status(500).json({ success: false, error: error.message });
    }
  });

  app.get('/api/youtube/oauth/start', (req, res) => {
    try {
      res.redirect(createYouTubeOAuthUrl());
    } catch (error) {
      res.status(400).send(error.message);
    }
  });

  app.get('/api/youtube/oauth/config', (req, res) => {
    res.json(getYouTubeOAuthConfigStatus());
  });

  app.get('/api/youtube/oauth/callback', async (req, res) => {
    try {
      if (req.query.error) {
        const reason = String(req.query.error);
        throw new Error(reason === 'access_denied'
          ? 'Akses ditolak di halaman Google. Periksa OAuth consent screen dan daftar Test users di Google Cloud Console.'
          : 'Google OAuth mengembalikan error: ' + reason);
      }
      if (!req.query.code || !req.query.state) {
        throw new Error('Google tidak mengirim authorization code atau state. Ulangi koneksi YouTube.');
      }
      await completeYouTubeOAuth(String(req.query.code), String(req.query.state));
      res.redirect('/youtube-agent-dashboard.html?youtube=connected');
    } catch (error) {
      res.status(400).type('html').send(`<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Koneksi YouTube gagal</title><body style="font:16px system-ui;background:#0b1020;color:#edf2ff;padding:28px"><h2>Koneksi YouTube gagal</h2><p>${String(error.message).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))}</p><p>Periksa OAuth Client tipe Web application, Authorized redirect URI yang persis sama dengan YOUTUBE_REDIRECT_URI, dan Test users pada OAuth consent screen.</p><a style="color:#a6b3ff" href="/youtube-agent-dashboard.html">Kembali ke dashboard</a></body></html>`);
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
