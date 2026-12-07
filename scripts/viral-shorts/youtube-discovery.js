import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

function parseUploadDate(value) {
  if (!/^\d{8}$/.test(String(value || ''))) return null;
  return `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}T00:00:00.000Z`;
}

function toCandidate(item, query) {
  const id = item.id || item.display_id;
  if (!id) return null;

  const durationSeconds = Number(item.duration || 0);
  const exactTimestamp = Number(item.timestamp || item.release_timestamp || 0);
  const publishedAt = exactTimestamp > 0
    ? new Date(exactTimestamp * 1000).toISOString()
    : parseUploadDate(item.upload_date);
  const views = Number(item.view_count || 0);

  if (!durationSeconds || durationSeconds > 180 || !publishedAt) return null;

  return {
    id: `youtube_${id}`,
    platform: 'youtube',
    sourceUrl: `https://www.youtube.com/shorts/${id}`,
    sourceVideoId: id,
    title: item.title || '',
    channelTitle: item.channel || item.uploader || '',
    channelId: item.channel_id || item.uploader_id || '',
    description: (item.description || '').slice(0, 1000),
    publishedAt,
    publishedAtPrecision: exactTimestamp > 0 ? 'timestamp' : 'date_only',
    durationSeconds,
    views,
    likes: item.like_count == null ? null : Number(item.like_count),
    comments: item.comment_count == null ? null : Number(item.comment_count),
    matchedQueries: [query],
    discoveredAt: new Date().toISOString(),
    audioStatus: 'not_checked',
    analysisStatus: 'pending',
    productionStatus: 'discovered'
  };
}

async function searchYouTube(query, maxResults) {
  const searchTerm = `ytsearch${maxResults}:${query}`;
  const { stdout, stderr } = await execFileAsync('yt-dlp', [
    '--dump-json',
    '--skip-download',
    '--no-warnings',
    '--ignore-errors',
    '--no-progress',
    '--playlist-end', String(maxResults),
    searchTerm
  ], {
    timeout: 120000,
    maxBuffer: 20 * 1024 * 1024,
    env: { ...process.env, PYTHONUNBUFFERED: '1' }
  });

  const entries = stdout.split('\n')
    .filter(line => line.trim())
    .flatMap(line => {
      try { return [JSON.parse(line)]; } catch { return []; }
    });
  const blocked = /sign in to confirm you.?re not a bot|confirm you.?re not a bot|http error 429|too many requests/i.test(stderr || '');
  return { entries, blocked, warning: blocked ? 'YouTube meminta autentikasi atau membatasi request dari runner GitHub Actions.' : null };
}

export async function discoverYouTubeShorts({
  queries = [],
  lookbackDays = 30,
  maxResultsPerQuery = 30
} = {}) {
  if (!Array.isArray(queries) || queries.length === 0) {
    throw new Error('Daftar VIRAL_SEARCH_QUERIES kosong.');
  }

  const cutoff = Date.now() - lookbackDays * 86400000;
  const found = new Map();
  const queryWarnings = [];
  let blockedQueries = 0;

  for (const query of queries) {
    console.log(`[YouTube discovery] Searching: ${query}`);
    try {
      const result = await searchYouTube(query, Math.min(50, Math.max(1, maxResultsPerQuery)));
      if (result.blocked) {
        blockedQueries += 1;
        queryWarnings.push({ query, warning: result.warning });
      }
      for (const entry of result.entries) {
        const candidate = toCandidate(entry, query);
        if (!candidate || Date.parse(candidate.publishedAt) < cutoff) continue;

        const previous = found.get(candidate.sourceVideoId);
        if (previous) {
          candidate.matchedQueries = [...new Set([...previous.matchedQueries, query])];
        }
        found.set(candidate.sourceVideoId, candidate);
      }
    } catch (error) {
      const blocked = /sign in to confirm|not a bot|429|too many requests/i.test(error.message);
      if (blocked) blockedQueries += 1;
      queryWarnings.push({ query, warning: error.message });
      console.warn(`[YouTube discovery] Query gagal "${query}": ${error.message}`);
    }
  }

  const candidates = [...found.values()];
  return {
    candidates,
    status: candidates.length > 0 ? 'partial_or_completed' : (blockedQueries > 0 ? 'blocked' : 'no_results'),
    blockedQueryCount: blockedQueries,
    queryCount: queries.length,
    warnings: queryWarnings
  };
}
