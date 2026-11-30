# YouTube Agent Dashboard

Run the local dashboard with:

```bash
npm run youtube:dashboard
```

Open http://127.0.0.1:3010/youtube-agent-dashboard.html.

The dashboard is a separate local Express process. It does not modify the Instagram processing server. It reads generated package files from `out/youtube-agent`, displays the thumbnail from `public/youtube-thumbnail.jpg`, saves manually supplied YouTube Studio metrics to `out/youtube-agent/performance.json`, and invokes the existing evaluation script.

Security:
- Binds to 127.0.0.1 by default; do not expose it to the public internet without authentication and HTTPS.
- Does not upload or publish videos, thumbnails, titles, or descriptions.
- Analytics must be provided by the channel owner; it does not claim to fetch private YouTube Studio metrics automatically.
