import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';

dotenv.config();

const ROOT = process.cwd();
const OUTPUT_DIR = path.join(ROOT, 'out', 'youtube-agent');
const TOKEN_PATH = path.join(OUTPUT_DIR, 'youtube-oauth-token.json');
const DATA_PATH = path.join(OUTPUT_DIR, 'growth-data.json');
const REPORT_PATH = path.join(OUTPUT_DIR, 'growth-report.json');
const MODEL = process.env.YOUTUBE_AGENT_GEMINI_MODEL || 'gemini-3.8-flash';
const CHANNEL_HANDLE = process.env.YOUTUBE_TARGET_HANDLE || '@3n04';
const CHANNEL_ID = process.env.YOUTUBE_TARGET_CHANNEL_ID || 'UClauSn_CUbpnMdpnFS-K8iw';

let oauthState = null;
let oauthStateCreatedAt = 0;

function ensureOutputDir() {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
}

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch { return null; }
}

function writePrivateJson(file, data) {
  ensureOutputDir();
  fs.writeFileSync(file, JSON.stringify(data, null, 2), { mode: 0o600 });
  try { fs.chmodSync(file, 0o600); } catch {}
}

function oauthConfig() {
  const redirectUri = process.env.YOUTUBE_REDIRECT_URI || 'http://localhost:3000/api/youtube/oauth/callback';
  let redirectUrl;
  try { redirectUrl = new URL(redirectUri); }
  catch { throw new Error('YOUTUBE_REDIRECT_URI harus berupa URL yang valid.'); }
  if (!['http:', 'https:'].includes(redirectUrl.protocol)) {
    throw new Error('YOUTUBE_REDIRECT_URI harus menggunakan HTTP atau HTTPS.');
  }
  if (redirectUrl.pathname !== '/api/youtube/oauth/callback') {
    throw new Error('Path YOUTUBE_REDIRECT_URI harus /api/youtube/oauth/callback.');
  }
  return {
    clientId: process.env.YOUTUBE_CLIENT_ID_NEW,
    clientSecret: process.env.YOUTUBE_CLIENT_SECRET_NEW,
    redirectUri: redirectUrl.toString().replace(/\/$/, '')
  };
}

export function getYouTubeOAuthConfigStatus() {
  let cfg;
  try { cfg = oauthConfig(); }
  catch (error) {
    return { configured: false, error: error.message };
  }
  return {
    configured: Boolean(cfg.clientId && cfg.clientSecret),
    clientIdConfigured: Boolean(cfg.clientId),
    clientSecretConfigured: Boolean(cfg.clientSecret),
    redirectUri: cfg.redirectUri,
    callbackPath: '/api/youtube/oauth/callback',
    clientIdFormatValid: Boolean(cfg.clientId && cfg.clientId.endsWith('.apps.googleusercontent.com'))
  };
}

export function disconnectYouTube() {
  try { fs.unlinkSync(TOKEN_PATH); } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  oauthState = null;
  oauthStateCreatedAt = 0;
  return { disconnected: true };
}

export function getGrowthStatus() {
  const cfg = oauthConfig();
  const token = readJson(TOKEN_PATH);
  const data = readJson(DATA_PATH);
  const report = readJson(REPORT_PATH);
  return {
    target: { handle: CHANNEL_HANDLE, channelId: CHANNEL_ID },
    youtubeOAuthConfigured: Boolean(cfg.clientId && cfg.clientSecret),
    youtubeConnected: Boolean(token?.refresh_token || (token?.access_token && token?.expiry_date > Date.now())),
    youtubeAnalyticsAvailable: Boolean(token?.refresh_token || (token?.access_token && token?.expiry_date > Date.now())),
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    vidiqMode: 'manual-snapshot-import',
    vidiqSnapshotImported: Boolean(data?.vidiq),
    lastSyncAt: data?.syncedAt || null,
    lastAnalysisAt: report?.generatedAt || null,
    channel: data?.channel || null,
    report: report || null
  };
}

export function createYouTubeOAuthUrl() {
  const cfg = oauthConfig();
  if (!cfg.clientId || !cfg.clientSecret) {
    throw new Error('Konfigurasi YOUTUBE_CLIENT_ID_NEW dan YOUTUBE_CLIENT_SECRET_NEW belum tersedia di .env.');
  }
  if (!cfg.clientId.endsWith('.apps.googleusercontent.com')) {
    throw new Error('YOUTUBE_CLIENT_ID_NEW bukan format OAuth Client ID Google. Gunakan Client ID tipe Web application.');
  }
  oauthState = crypto.randomBytes(24).toString('hex');
  oauthStateCreatedAt = Date.now();
  const params = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: cfg.redirectUri,
    response_type: 'code',
    scope: [
      'https://www.googleapis.com/auth/youtube.readonly',
      'https://www.googleapis.com/auth/yt-analytics.readonly'
    ].join(' '),
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    state: oauthState
  });
  return 'https://accounts.google.com/o/oauth2/v2/auth?' + params.toString();
}

async function exchangeCode(code) {
  const cfg = oauthConfig();
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      redirect_uri: cfg.redirectUri,
      grant_type: 'authorization_code'
    })
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error_description || result.error || 'OAuth token exchange gagal.');
  const previous = readJson(TOKEN_PATH) || {};
  const token = {
    ...previous,
    ...result,
    expiry_date: Date.now() + Number(result.expires_in || 3600) * 1000
  };
  writePrivateJson(TOKEN_PATH, token);
  return token;
}

export async function completeYouTubeOAuth(code, state) {
  if (!oauthState || state !== oauthState || Date.now() - oauthStateCreatedAt > 10 * 60 * 1000) {
    throw new Error('OAuth state tidak valid atau sudah kedaluwarsa. Ulangi koneksi YouTube.');
  }
  oauthState = null;
  return exchangeCode(code);
}

async function getAccessToken() {
  const token = readJson(TOKEN_PATH);
  if (!token) throw new Error('YouTube belum terhubung. Klik Connect YouTube terlebih dahulu.');
  if (token.access_token && token.expiry_date > Date.now() + 60_000) return token.access_token;
  if (!token.refresh_token) throw new Error('Refresh token tidak tersedia. Putuskan dan hubungkan ulang akun Google.');
  const cfg = oauthConfig();
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      refresh_token: token.refresh_token,
      grant_type: 'refresh_token'
    })
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error_description || result.error || 'Refresh token YouTube gagal.');
  writePrivateJson(TOKEN_PATH, {
    ...token, ...result, refresh_token: token.refresh_token,
    expiry_date: Date.now() + Number(result.expires_in || 3600) * 1000
  });
  return result.access_token;
}

async function googleGet(url, accessToken) {
  const response = await fetch(url, { headers: { Authorization: 'Bearer ' + accessToken } });
  const body = await response.json();
  if (!response.ok) {
    const reason = body?.error?.message || 'Google API request gagal.';
    throw new Error(reason + ' (HTTP ' + response.status + ')');
  }
  return body;
}

export async function syncYouTubeChannel() {
  const accessToken = await getAccessToken();
  const channelUrl = new URL('https://www.googleapis.com/youtube/v3/channels');
  channelUrl.search = new URLSearchParams({ part: 'snippet,statistics', mine: 'true' }).toString();
  const channelResponse = await googleGet(channelUrl, accessToken);
  const channel = (channelResponse.items || []).find(item =>
    item.id === CHANNEL_ID || item.snippet?.customUrl === CHANNEL_HANDLE.replace('@', '')
  ) || channelResponse.items?.[0];
  if (!channel) throw new Error('Tidak ada channel YouTube yang dapat diakses akun Google ini.');
  if (channel.id !== CHANNEL_ID) {
    throw new Error('Akun Google terhubung ke channel ' + (channel.snippet?.title || channel.id) +
      ', bukan target ' + CHANNEL_HANDLE + '. Hubungkan akun pemilik channel @3n04.');
  }

  const end = new Date();
  end.setUTCDate(end.getUTCDate() - 2);
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - 27);
  const fmt = date => date.toISOString().slice(0, 10);
  const base = new URL('https://youtubeanalytics.googleapis.com/v2/reports');
  const common = {
    ids: 'channel==MINE',
    startDate: fmt(start),
    endDate: fmt(end),
    metrics: 'views,engagedViews,estimatedMinutesWatched,subscribersGained,subscribersLost,likes,comments,shares',
    // The Analytics API expects the creatorContentType filter value in lowercase.
    filters: 'creatorContentType==shorts'
  };
  const dailyUrl = new URL(base);
  dailyUrl.search = new URLSearchParams({ ...common, dimensions: 'day', sort: 'day' }).toString();
  const videosUrl = new URL(base);
  videosUrl.search = new URLSearchParams({
    ...common, dimensions: 'video', sort: '-views', maxResults: '25'
  }).toString();

  const [daily, videos] = await Promise.all([
    googleGet(dailyUrl, accessToken),
    googleGet(videosUrl, accessToken)
  ]);
  const data = {
    targetHandle: CHANNEL_HANDLE,
    channel: {
      id: channel.id,
      title: channel.snippet?.title || null,
      customUrl: channel.snippet?.customUrl || CHANNEL_HANDLE,
      publishedAt: channel.snippet?.publishedAt || null,
      subscriberCount: channel.statistics?.hiddenSubscriberCount ? null : (channel.statistics?.subscriberCount == null ? null : Number(channel.statistics.subscriberCount)),
      viewCount: channel.statistics?.viewCount == null ? null : Number(channel.statistics.viewCount),
      videoCount: channel.statistics?.videoCount == null ? null : Number(channel.statistics.videoCount)
    },
    period: { start: fmt(start), end: fmt(end), days: 28, contentType: 'SHORTS' },
    daily: { headers: daily.columnHeaders || [], rows: daily.rows || [] },
    topShorts: { headers: videos.columnHeaders || [], rows: videos.rows || [] },
    syncedAt: new Date().toISOString()
  };
  const existing = readJson(DATA_PATH) || {};
  writePrivateJson(DATA_PATH, { ...existing, ...data });
  return data;
}

export function importVidiqSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) {
    throw new Error('Snapshot vidIQ harus berupa JSON object.');
  }
  const safeSnapshot = {
    importedAt: new Date().toISOString(),
    source: 'vidIQ MCP/manual export',
    channelHandle: CHANNEL_HANDLE,
    data: snapshot
  };
  const existing = readJson(DATA_PATH) || {};
  writePrivateJson(DATA_PATH, { ...existing, vidiq: safeSnapshot });
  return safeSnapshot;
}

export async function runGrowthAnalysis() {
  if (!process.env.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY belum dikonfigurasi.');
  const data = readJson(DATA_PATH);
  if (!data?.channel || !data?.daily) throw new Error('Sinkronkan YouTube Analytics terlebih dahulu.');
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  const prompt = `
Anda adalah YouTube Shorts Growth & Monetization Strategist untuk channel Indonesia.
Target: @3n04, niche renungan Islam dan motivasi.
Prioritas: pertumbuhan dan monetisasi seimbang. Strategi format: Shorts.
Analisis HANYA data yang tersedia. Jangan mengarang metrik atau menyatakan data publik sebagai data privat.
Pisahkan fakta, interpretasi, dan hipotesis. Hindari janji viral atau jaminan monetisasi.
Berikan JSON valid dengan struktur:
{
 "executiveSummary": "...",
 "observations": [{"metric":"...","value":"...","meaning":"..."}],
 "shortsDiagnosis": {"whatWorks":["..."],"whatNeedsWork":["..."],"dataGaps":["..."]},
 "contentOpportunities": [{"idea":"...","hook":"...","storyBeat":"...","whyItFits":"...","test":"..."}],
 "weeklyPlan": [{"day":"...","format":"Shorts","topic":"...","hook":"...","goal":"..."}],
 "monetization": {"currentEligibility":"unknown|not_yet|expanded_ypp_candidate|ads_candidate","progressTo500":null,"progressTo1000":null,"watchHoursOrShortsViews":"...","nextActions":["..."],"policyRisks":["..."]},
 "experiments": [{"hypothesis":"...","change":"...","successMetric":"...","duration":"..."}],
 "limitations":["..."]
}
Compute subscriber progress percentages toward 500 and 1,000 only when subscriberCount is available; this is progress tracking, not YPP eligibility. Do not infer YPP eligibility from subscriber count alone. Monetization requirements may change; explain that YouTube Studio Earn tab is authoritative.
Data:
${JSON.stringify(data)}
`;
  const response = await ai.models.generateContent({ model: MODEL, contents: prompt });
  const raw = String(response?.text || '').trim().replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/\s*```$/, '');
  let analysis;
  try { analysis = JSON.parse(raw); }
  catch { throw new Error('Gemini mengembalikan format yang bukan JSON valid. Coba analisis ulang.'); }
  const report = {
    target: CHANNEL_HANDLE,
    generatedAt: new Date().toISOString(),
    model: MODEL,
    sourcePeriod: data.period,
    analysis,
    sources: {
      youtubeAnalytics: 'YouTube Analytics API (OAuth read-only)',
      vidiq: data.vidiq ? 'Imported vidIQ MCP snapshot' : 'Not connected to local app; no vidIQ snapshot imported'
    }
  };
  writePrivateJson(REPORT_PATH, report);
  return report;
}
