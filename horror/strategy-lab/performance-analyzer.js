import "dotenv/config";
import fs from "node:fs/promises";
import path from "node:path";
import { google } from "googleapis";
import { LONG_DATA_DIR } from "../src/config.js";

const required = ["YOUTUBE_CLIENT_ID_3N", "YOUTUBE_CLIENT_SECRET_3N", "YOUTUBE_ANALYTICS_REFRESH_TOKEN_3N"];
for (const key of required) if (!process.env[key]) throw new Error("GitHub Secret belum diatur: " + key);

const oauth = new google.auth.OAuth2(process.env.YOUTUBE_CLIENT_ID_3N, process.env.YOUTUBE_CLIENT_SECRET_3N);
oauth.setCredentials({ refresh_token: process.env.YOUTUBE_ANALYTICS_REFRESH_TOKEN_3N });
const youtube = google.youtube({ version: "v3", auth: oauth });
const analytics = google.youtubeAnalytics({ version: "v2", auth: oauth });

const channelResponse = await youtube.channels.list({ part: ["snippet"], mine: true });
const channel = channelResponse.data.items?.[0];
if (!channel) throw new Error("OAuth Analytics tidak memiliki akses ke channel YouTube.");
const expected = String(process.env.YOUTUBE_CHANNEL_HANDLE || "3n04").replace(/^@/, "").toLowerCase();
const actual = String(channel.snippet?.customUrl || "").replace(/^@/, "").toLowerCase();
if (actual !== expected) throw new Error("Channel Analytics tidak cocok. Expected @" + expected + ", actual @" + actual + ".");

function jakartaDate(date) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const p = Object.fromEntries(parts.map(x => [x.type, x.value]));
  return p.year + "-" + p.month + "-" + p.day;
}
const end = new Date(Date.now() - 24 * 60 * 60 * 1000);
const start = new Date(end.getTime() - 27 * 24 * 60 * 60 * 1000);
const startDate = jakartaDate(start), endDate = jakartaDate(end);
const base = { ids: "channel==MINE", startDate, endDate, dimensions: "video", sort: "-views", maxResults: 200 };

const coreMetrics = "views,estimatedMinutesWatched,averageViewDuration,averageViewPercentage,likes,comments,shares,subscribersGained,subscribersLost";
const optionalMetrics = "impressions,impressionClickThroughRate";
const query = async metrics => (await analytics.reports.query({ ...base, metrics })).data;
const core = await query(coreMetrics);
let packaging = null, packagingUnavailable = null;
try { packaging = await query(optionalMetrics); }
catch (error) { packagingUnavailable = String(error.message || error).slice(0, 500); }

const headers = core.columnHeaders?.map(h => h.name) || [];
const rows = (core.rows || []).map(row => Object.fromEntries(headers.map((name, i) => [name, row[i]])));
const packagingHeaders = packaging?.columnHeaders?.map(h => h.name) || [];
const packagingRows = (packaging?.rows || []).map(row => Object.fromEntries(packagingHeaders.map((name, i) => [name, row[i]])));
const packagingByVideo = new Map(packagingRows.map(row => [row.video, row]));
const videos = rows.map(row => ({ ...row, ...(packagingByVideo.get(row.video) || {}) }));
const videoTitles = new Map();
const videoIds = videos.map(row => row.video).filter(Boolean);
for (let i = 0; i < videoIds.length; i += 50) {
  const response = await youtube.videos.list({ part: ["snippet"], id: videoIds.slice(i, i + 50) });
  for (const item of response.data.items || []) {
    videoTitles.set(item.id, {
      title: item.snippet?.title || "",
      publishedAt: item.snippet?.publishedAt || "",
      channelTitle: item.snippet?.channelTitle || ""
    });
  }
}
for (const row of videos) Object.assign(row, videoTitles.get(row.video) || {});

const totals = videos.reduce((acc, row) => {
  for (const key of ["views", "estimatedMinutesWatched", "likes", "comments", "shares", "subscribersGained", "subscribersLost"]) acc[key] = (acc[key] || 0) + Number(row[key] || 0);
  return acc;
}, {});
const weighted = (key, weightKey = "views") => {
  const weight = videos.reduce((sum, row) => sum + Number(row[weightKey] || 0), 0);
  return weight ? videos.reduce((sum, row) => sum + Number(row[key] || 0) * Number(row[weightKey] || 0), 0) / weight : null;
};
const ranked = [...videos].sort((a, b) => Number(b.views || 0) - Number(a.views || 0));
const avgRetention = weighted("averageViewPercentage");
const avgDuration = weighted("averageViewDuration");
const report = {
  generatedAt: new Date().toISOString(),
  channel: { id: channel.id, title: channel.snippet?.title, handle: "@" + actual },
  period: { startDate, endDate, days: 28 },
  source: "YouTube Analytics API v2",
  metrics: {
    ...totals,
    averageViewPercentageWeighted: avgRetention,
    averageViewDurationWeightedSeconds: avgDuration,
    impressions: videos.reduce((s, r) => s + Number(r.impressions || 0), 0),
    impressionClickThroughRate: weighted("impressionClickThroughRate", "impressions")
  },
  topVideos: ranked.slice(0, 30),
  bottomVideos: [...ranked].filter(v => Number(v.views || 0) > 0).sort((a, b) => Number(a.averageViewPercentage || 0) - Number(b.averageViewPercentage || 0)).slice(0, 20),
  dataLimitations: {
    impressionsAndCtr: packaging ? "Returned where available by YouTube Analytics." : "Not available for this query/channel/permission: " + packagingUnavailable,
    shortsViewedVsSwiped: "Viewed vs swiped away is a Shorts-specific Studio metric and is not assumed to be available from this report query.",
    audienceRetentionCurve: "This report includes averageViewPercentage and averageViewDuration, not the full per-second retention curve.",
    missingRows: "Only videos with reportable activity in the selected date range may appear.",
    audienceProfile: "This report does not provide a complete demographic or interest profile; topic-level audience hypotheses must be validated with YouTube Studio audience reports."
  }
};

const outDir = path.join(LONG_DATA_DIR, "performance", endDate.replaceAll("-", ""));
await fs.mkdir(outDir, { recursive: true });
const jsonPath = path.join(outDir, "channel-performance.json");
await fs.writeFile(jsonPath, JSON.stringify(report, null, 2) + "\n");
const pct = value => value == null ? "N/A" : Number(value).toFixed(1) + "%";
const sec = value => value == null ? "N/A" : Math.round(Number(value)) + " detik";
const lines = [
  "# Laporan Performa 3n04",
  "",
  "- Channel: @" + actual,
  "- Periode: " + startDate + " sampai " + endDate + " (28 hari)",
  "- Views: " + (totals.views || 0),
  "- Watch time: " + Number(totals.estimatedMinutesWatched || 0).toFixed(1) + " menit",
  "- Average view duration (weighted): " + sec(avgDuration),
  "- Average view percentage (weighted): " + pct(avgRetention),
  "- Likes / comments / shares: " + [totals.likes || 0, totals.comments || 0, totals.shares || 0].join(" / "),
  "- Subscribers gained / lost: " + [totals.subscribersGained || 0, totals.subscribersLost || 0].join(" / "),
  "- Impressions: " + (report.metrics.impressions || 0),
  "- Impression CTR: " + pct(report.metrics.impressionClickThroughRate),
  "",
  "## 10 video berdasarkan views",
  "",
  "| Video ID | Judul | Views | Avg view % | Avg duration | Likes |",
  "|---|---|---:|---:|---:|---:|",
  ...ranked.slice(0, 10).map(v => "| " + v.video + " | " + String(v.title || "").replace(/\\|/g, "/") + " | " + (v.views || 0) + " | " + pct(v.averageViewPercentage) + " | " + sec(v.averageViewDuration) + " | " + (v.likes || 0) + " |"),
  "",
  "## Catatan",
  "- Viewed vs swiped away Shorts dan kurva retensi per detik tidak diasumsikan tersedia dari query ini.",
  "- CTR thumbnail hanya ditampilkan jika metrik impressions dan impressionClickThroughRate dikembalikan API.",
  "- Laporan mengukur data channel; evaluasi kualitas hook/cerita membutuhkan interpretasi metrik per video dan data Studio tambahan.\n  - Judul video disertakan agar AI riset berikutnya dapat mengelompokkan performa berdasarkan tema/pilar.",
  "",
  "Data JSON: channel-performance.json"
];
const mdPath = path.join(outDir, "channel-performance.md");
await fs.writeFile(mdPath, lines.join("\n") + "\n");
console.log("[performance] Laporan disimpan:", jsonPath);
console.log("[performance] Views:", totals.views || 0, "| Avg view %:", pct(avgRetention), "| Avg duration:", sec(avgDuration));
if (packagingUnavailable) console.warn("[performance] Impressions/CTR tidak tersedia:", packagingUnavailable);
