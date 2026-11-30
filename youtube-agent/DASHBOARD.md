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


## Shorts Growth & Monetization Agent (@3n04)

The YouTube Agent dashboard also includes a read-only Shorts growth workflow:

1. Copy `.env.example` to `.env` and fill in the YouTube OAuth client ID and secret. Keep `.env` private.
2. In Google Cloud Console, enable **YouTube Data API v3** and **YouTube Analytics API**.
3. Configure an OAuth Web application with this exact authorized redirect URI:
   `http://localhost:3000/api/youtube/oauth/callback`
4. Restart `npm start`, open the YouTube Agent page, and click **Connect YouTube (OAuth)**. Sign in with the Google account that owns @3n04.
5. Click **Sync Shorts Analytics** to retrieve the last 28 complete reporting days of Shorts data (daily totals and top Shorts).
6. Optionally paste a JSON snapshot from vidIQ MCP into **vidIQ Research Snapshot**, import it, then run **Analyze with Gemini**.

The target is pinned to channel ID `UClauSn_CUbpnMdpnFS-K8iw` and handle `@3n04`. The app rejects a different connected channel instead of silently analyzing the wrong one.

### Data sources and limitations

- YouTube Data API and YouTube Analytics API use Google OAuth read-only scopes. Tokens are stored locally under ignored `out/youtube-agent/` files with restrictive file permissions.
- Gemini combines the synced Shorts analytics and any imported vidIQ snapshot. It labels missing evidence and must not invent monetization eligibility.
- The local Node app cannot call ChatGPT's connected vidIQ MCP session directly. vidIQ is supported through an explicit JSON snapshot import; this is not represented as a live vidIQ API integration. Use vidIQ MCP in ChatGPT to gather channel audit, keyword, competitor and outlier research, then paste its structured result into the import area.
- YouTube Analytics API reporting can lag. The sync intentionally ends two days before the current date and covers 28 complete days.
- Monetization eligibility must be confirmed in YouTube Studio's Earn tab. API metrics alone do not prove YPP eligibility.
- The dashboard does not upload, publish, edit metadata, or change channel settings.
- Do not expose this local app to the public internet without authentication, HTTPS, CSRF protection and secure secret management.
