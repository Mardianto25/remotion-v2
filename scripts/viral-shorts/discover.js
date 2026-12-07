import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { discoverYouTubeShorts } from './youtube-discovery.js';
import { discoverInstagramReels } from './instagram-discovery.js';
import { normalizeTopic, scoreCandidates } from './scoring.js';
import { resolveChannel } from './channel-config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');
const dataDir = path.join(repoRoot, 'data', 'viral-shorts', String(process.env.TARGET_CHANNEL || '3N').toUpperCase());
const AUTO_SELECTION_SCORE_MIN = 50;
const AUTO_SELECTION_MAX = 5;

function readJson(filename, fallback) {
  const file = path.join(dataDir, filename);
  const legacyFile = path.join(repoRoot, 'data', filename);
  const sourceFile = fs.existsSync(file) ? file : (String(process.env.TARGET_CHANNEL || '3N').toUpperCase() === '3N' && fs.existsSync(legacyFile) ? legacyFile : file);
  if (!fs.existsSync(sourceFile)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(sourceFile, 'utf8'));
  } catch (error) {
    throw new Error(`Gagal membaca data/${filename}: ${error.message}`);
  }
}

function writeJson(filename, value) {
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(path.join(dataDir, filename), JSON.stringify(value, null, 2) + '\n');
}

function parseQueries(profile) {
  const raw = process.env.VIRAL_SEARCH_QUERIES;
  return [...new Set((raw ? raw.split(',') : profile.searchQueries).map(value => value.trim()).filter(Boolean))];
}

function topicFromTitle(title = '') {
  return normalizeTopic(title)
    .split(' ')
    .filter(word => word.length > 2 && !['shorts', 'viral', 'official', 'video'].includes(word))
    .slice(0, 8)
    .join(' ');
}

function isDuplicate(candidate, knownUrls, knownTopics) {
  const url = (candidate.sourceUrl || '').replace(/\/$/, '').toLowerCase();
  const topic = topicFromTitle(candidate.title);
  return knownUrls.has(url) || (topic.length > 12 && knownTopics.has(topic));
}

async function main() {
  const profile = resolveChannel(process.env.TARGET_CHANNEL || '3N');
  const lookbackDays = Math.max(1, Number(process.env.VIRAL_LOOKBACK_DAYS || 30));
  const scanLimit = Math.max(1, Number(process.env.VIRAL_SCAN_LIMIT || 100));
  const queries = parseQueries(profile);

  const [youtubeResult, instagramResult] = await Promise.all([
    discoverYouTubeShorts({ queries, lookbackDays }),
    discoverInstagramReels()
  ]);
  const youtubeCandidates = youtubeResult.candidates;

  const history = readJson('viral-history.json', []);
  const previousCandidates = readJson('viral-candidates.json', []);
  const previousQueue = readJson('production-queue.json', []);

  const knownUrls = new Set([
    ...history, ...previousCandidates, ...previousQueue
  ].map(item => (item.sourceUrl || '').replace(/\/$/, '').toLowerCase()).filter(Boolean));

  const knownTopics = new Set(
    [...history, ...previousCandidates, ...previousQueue]
      .map(item => topicFromTitle(item.title || item.topic || ''))
      .filter(topic => topic.length > 12)
  );

  const scored = scoreCandidates(youtubeCandidates)
    .filter(candidate => !isDuplicate(candidate, knownUrls, knownTopics))
    .slice(0, scanLimit);

  // Sistem memilih kandidat otomatis: skor minimal 50, maksimal 5 kandidat terbaik.
  const selected = scored
    .filter(candidate => candidate.viralScore >= AUTO_SELECTION_SCORE_MIN)
    .slice(0, AUTO_SELECTION_MAX)
    .map((candidate, index) => ({
      ...candidate,
      selectionRank: index + 1,
      topic: topicFromTitle(candidate.title),
      selectedAt: new Date().toISOString(),
      analysisStatus: 'pending',
      audioStatus: 'rights_check_required',
      productionStatus: 'queued'
    }));

  const run = {
    generatedAt: new Date().toISOString(),
    targetChannel: profile.key,
    channelName: profile.channelName,
    editorialBrief: profile.editorialBrief,
    lookbackDays,
    queries,
    automaticSelection: {
      enabled: true,
      minimumViralScore: AUTO_SELECTION_SCORE_MIN,
      maximumCandidates: AUTO_SELECTION_MAX
    },
    providers: {
      youtube: {
        status: youtubeResult.status,
        candidateCount: youtubeCandidates.length,
        queryCount: youtubeResult.queryCount,
        successfulQueryCount: youtubeResult.successfulQueryCount,
        source: youtubeResult.source,
        note: youtubeResult.note,
        warnings: youtubeResult.warnings
      },
      instagram: instagramResult
    },
    scannedCount: youtubeCandidates.length,
    discoveryWarning: youtubeResult.status === 'api_error' || youtubeResult.status === 'no_short_candidates'
      ? 'YouTube Data API tidak menghasilkan kandidat. Periksa YOUTUBE_API_KEY, kuota API, query, dan rentang tanggal; jadwal fallback bukan hasil riset.'
      : null,
    uniqueCount: scored.length,
    selectedCount: selected.length
  };

  writeJson('viral-candidates.json', scored);
  writeJson('production-queue.json', [...previousQueue, ...selected]);
  writeJson('viral-history.json', [
    ...history,
    ...selected.map(({ id, sourceUrl, platform, title, topic, selectedAt }) => ({
      id, sourceUrl, platform, title, topic, selectedAt, status: 'selected'
    }))
  ]);
  writeJson('viral-discovery-report.json', { ...run, selected });

  console.log(JSON.stringify({
    ...run,
    instagramMessage: instagramResult.message,
    youtubeStatus: youtubeResult.status,
    youtubeWarnings: youtubeResult.warnings,
    selected: selected.map(({ sourceUrl, title, viralScore, views }) => ({
      sourceUrl, title, viralScore, views
    }))
  }, null, 2));
}

main().catch(error => {
  console.error('[Viral Shorts Discovery] Failed:', error);
  process.exitCode = 1;
});
