# Remotion AI Studio Dashboard

The dashboard is integrated into the existing Auto-Shorts Express application.

Run the whole application with:

```bash
npm start
# or
node server.js
```

Open http://localhost:3000.

The sidebar provides:
- Overview
- Auto Shorts (existing audio upload, Instagram URL, and story workflow UI)
- YouTube Agent (metadata, SEO, thumbnail preview, and post-publish evaluation)

Architecture:
- One Node.js process.
- One Express application.
- One HTTP listener on `PORT` (default 3000).
- The YouTube Agent API routes are registered on the existing Express app.
- The existing Instagram pipeline and original audio behavior are preserved.

The dashboard does not publish automatically. YouTube Studio performance data must be supplied by the channel owner. Do not expose this local application publicly without adding authentication and HTTPS.
