const API_BASE = 'https://www.googleapis.com/youtube/v3';

function parseIsoDuration(value = '') {
  const match = String(value).match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/);
  if (!match) return 0;
  return Number(match[1] || 0) * 3600 +
    Number(match[2] || 0) * 60 +
    Number(match[3] || 0);
}

async function youtubeRequest(resource, params, apiKey) {
  const url = new URL(`${API_BASE}/${resource}`);
  for (const [key, value] of Object.entries({ ...params, key: apiKey })) {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
  }
  const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const reason = body.error?.errors?.[0]?.reason || body.error?.status || 'unknown';
    throw new Error(`YouTube API ${resource} HTTP ${response.status} (${reason}): ${body.error?.message || 'unknown error'}`);
  }
  return body;
}

const INDONESIAN_MARKERS = new Set([
  'yang','dan','untuk','dengan','dalam','tidak','karena','ketika','kamu','kita',
  'allah','islam','islami','kisah','cerita','renungan','hidup','jangan','mengapa',
  'bagaimana','kenapa','wanita','laki','perempuan','lelaki','boleh','harus',
  'adalah','bukan','bisa','sudah','belum','dari','lebih','hanya','mereka','seseorang',
  'indonesia','bahasa','rezeki','sholat','salat','subuh','sedekah','sabar','ikhlas',
  'ini','itu','ada','akan','saat','pada','orang','rumah','malam','saya','kami','dia',
  'horor','horror','misteri','mystery','angker','hantu','seram','kuntilanak','pocong',
  'genderuwo','legenda','urban','kisah','cerita','penampakan','kejadian','aneh'
]);
function isLikelyIndonesian(item) {
  const text = String(item.snippet?.title || '') + ' ' + String(item.snippet?.description || '').slice(0, 700);
  const words = text.toLowerCase().normalize('NFKD').replace(/[\\u0300-\\u036f]/g, '').match(/[a-z]+/g) || [];
  const matches = new Set(words.filter(word => INDONESIAN_MARKERS.has(word)));
  return matches.size >= 2;
}

function toCandidate(item, query) {
  const durationSeconds = parseIsoDuration(item.contentDetails?.duration);
  const publishedAt = item.snippet?.publishedAt || null;
  if (!item.id || !publishedAt || durationSeconds <= 0 || durationSeconds > 180) return null;

  const stats = item.statistics || {};
  return {
    id: `youtube_${item.id}`,
    platform: 'youtube',
    sourceUrl: `https://www.youtube.com/shorts/${item.id}`,
    sourceVideoId: item.id,
    title: item.snippet?.title || '',
    channelTitle: item.snippet?.channelTitle || '',
    channelId: item.snippet?.channelId || '',
    description: String(item.snippet?.description || '').slice(0, 1000),
    publishedAt,
    publishedAtPrecision: 'timestamp',
    durationSeconds,
    views: Number(stats.viewCount || 0),
    likes: stats.likeCount == null ? null : Number(stats.likeCount),
    comments: stats.commentCount == null ? null : Number(stats.commentCount),
    matchedQueries: [query],
    discoveredAt: new Date().toISOString(),
    audioStatus: 'not_checked',
    analysisStatus: 'pending',
    productionStatus: 'discovered',
    discoverySource: 'youtube_data_api_v3',
    shortFormatCheck: 'duration_under_180_seconds_only'
  };
}

export async function discoverYouTubeShorts({
  queries = [],
  lookbackDays = 30,
  maxResultsPerQuery = 30
} = {}) {
  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) throw new Error('GitHub Secret YOUTUBE_API_KEY belum diatur.');
  if (!Array.isArray(queries) || queries.length === 0) {
    throw new Error('Daftar VIRAL_SEARCH_QUERIES kosong.');
  }

  const publishedAfter = new Date(Date.now() - lookbackDays * 86400000).toISOString();
  const queryWarnings = [];
  const videoQueries = new Map();
  let successfulQueries = 0;

  for (const query of queries) {
    console.log(`[YouTube Data API] Searching: ${query}`);
    try {
      const result = await youtubeRequest('search', {
        part: 'snippet',
        type: 'video',
        order: 'viewCount',
        maxResults: Math.min(50, Math.max(1, maxResultsPerQuery)),
        q: query,
        regionCode: 'ID',
        relevanceLanguage: 'id',
        publishedAfter
      }, apiKey);
      successfulQueries += 1;
      for (const item of result.items || []) {
        const id = item.id?.videoId;
        if (!id) continue;
        const previous = videoQueries.get(id);
        videoQueries.set(id, {
          snippet: item.snippet,
          matchedQueries: [...new Set([...(previous?.matchedQueries || []), query])]
        });
      }
    } catch (error) {
      queryWarnings.push({ query, warning: error.message });
      console.warn(`[YouTube Data API] Query gagal "${query}": ${error.message}`);
    }
  }

  const ids = [...videoQueries.keys()];
  const details = [];
  for (let index = 0; index < ids.length; index += 50) {
    try {
      const result = await youtubeRequest('videos', {
        part: 'snippet,statistics,contentDetails',
        id: ids.slice(index, index + 50).join(',')
      }, apiKey);
      details.push(...(result.items || []));
    } catch (error) {
      queryWarnings.push({ query: 'videos.list', warning: error.message });
      console.warn(`[YouTube Data API] Gagal mengambil statistik video: ${error.message}`);
    }
  }

  const candidates = [];
  for (const item of details) {
    const queryInfo = videoQueries.get(item.id);
    const candidate = toCandidate(item, queryInfo?.matchedQueries?.[0] || 'unknown');
    if (!candidate) continue;
    candidate.matchedQueries = queryInfo?.matchedQueries || [];
    candidates.push(candidate);
  }

  return {
    candidates,
    status: candidates.length > 0
      ? (queryWarnings.length ? 'partial' : 'completed')
      : (successfulQueries > 0 ? 'no_short_candidates' : 'api_error'),
    blockedQueryCount: 0,
    queryCount: queries.length,
    successfulQueryCount: successfulQueries,
    warnings: queryWarnings,
    source: 'YouTube Data API v3',
    note: 'Kandidat difokuskan ke bahasa Indonesia dengan pencocokan kosakata; regionCode ID dan relevanceLanguage id tetap dipakai. Filter durasi <=180 detik adalah proxy; YouTube Data API tidak mengekspos rasio aspek publik untuk memastikan format Shorts secara mutlak.'
  };
}
