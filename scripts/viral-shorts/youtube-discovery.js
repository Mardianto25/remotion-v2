const YOUTUBE_API_BASE = 'https://www.googleapis.com/youtube/v3';

function parseIsoDuration(value = '') {
  const match = value.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!match) return 0;
  return Number(match[1] || 0) * 3600 +
    Number(match[2] || 0) * 60 +
    Number(match[3] || 0);
}

async function youtubeRequest(endpoint, params, apiKey) {
  const url = new URL(`${YOUTUBE_API_BASE}/${endpoint}`);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      url.searchParams.set(key, String(value));
    }
  }
  url.searchParams.set('key', apiKey);

  const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = payload?.error?.message || `YouTube API HTTP ${response.status}`;
    throw new Error(message);
  }
  return payload;
}

export async function discoverYouTubeShorts({
  apiKey = process.env.YOUTUBE_API_KEY,
  queries = [],
  lookbackDays = 30,
  regionCode = process.env.VIRAL_REGION_CODE || 'ID',
  maxResultsPerQuery = 50
} = {}) {
  if (!apiKey) {
    throw new Error('YOUTUBE_API_KEY belum dikonfigurasi pada GitHub Actions Secrets.');
  }
  if (!Array.isArray(queries) || queries.length === 0) {
    throw new Error('VIRAL_SEARCH_QUERIES belum berisi kata kunci pencarian.');
  }

  const publishedAfter = new Date(Date.now() - lookbackDays * 86400000).toISOString();
  const found = new Map();

  for (const query of queries) {
    const search = await youtubeRequest('search', {
      part: 'snippet',
      type: 'video',
      q: query,
      order: 'viewCount',
      publishedAfter,
      videoDuration: 'short',
      maxResults: Math.min(50, Math.max(1, maxResultsPerQuery)),
      regionCode,
      relevanceLanguage: 'id'
    }, apiKey);

    const ids = (search.items || [])
      .map(item => item.id?.videoId)
      .filter(Boolean);

    if (!ids.length) continue;

    const details = await youtubeRequest('videos', {
      part: 'snippet,contentDetails,statistics',
      id: ids.join(',')
    }, apiKey);

    for (const item of details.items || []) {
      const durationSeconds = parseIsoDuration(item.contentDetails?.duration);
      const publishedAt = item.snippet?.publishedAt;
      const publishedTime = Date.parse(publishedAt || '');
      const cutoff = Date.now() - lookbackDays * 86400000;

      // Shorts can be up to three minutes. Exclude long-form videos returned
      // by YouTube's broader "short" duration filter.
      if (!durationSeconds || durationSeconds > 180) continue;
      if (!Number.isFinite(publishedTime) || publishedTime < cutoff) continue;

      const id = item.id;
      const previous = found.get(id);
      const candidate = {
        id: `youtube_${id}`,
        platform: 'youtube',
        sourceUrl: `https://www.youtube.com/shorts/${id}`,
        sourceVideoId: id,
        title: item.snippet?.title || '',
        channelTitle: item.snippet?.channelTitle || '',
        channelId: item.snippet?.channelId || '',
        description: (item.snippet?.description || '').slice(0, 1000),
        publishedAt,
        durationSeconds,
        views: Number(item.statistics?.viewCount || 0),
        likes: item.statistics?.likeCount == null ? null : Number(item.statistics.likeCount),
        comments: item.statistics?.commentCount == null ? null : Number(item.statistics.commentCount),
        matchedQueries: [...new Set([...(previous?.matchedQueries || []), query])],
        discoveredAt: new Date().toISOString(),
        audioStatus: 'not_checked',
        analysisStatus: 'pending',
        productionStatus: 'discovered'
      };
      found.set(id, candidate);
    }
  }

  return [...found.values()];
}
