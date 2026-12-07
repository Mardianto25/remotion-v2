function clamp(value, min = 0, max = 100) {
  return Math.max(min, Math.min(max, value));
}

function logNormalize(value, maxValue) {
  if (!maxValue || maxValue <= 0) return 0;
  return clamp((Math.log1p(Math.max(0, value)) / Math.log1p(maxValue)) * 100);
}

export function scoreCandidates(candidates = [], now = Date.now()) {
  const enriched = candidates.map(candidate => {
    const publishedAt = Date.parse(candidate.publishedAt || '');
    const ageHours = Number.isFinite(publishedAt)
      ? Math.max(1, (now - publishedAt) / 3600000)
      : 720;
    const ageDays = Math.max(1 / 24, ageHours / 24);
    const views = Math.max(0, Number(candidate.views || 0));
    const viewsPerDay = views / ageDays;
    const engagementRate = candidate.likes == null
      ? null
      : (Math.max(0, Number(candidate.likes || 0)) +
         Math.max(0, Number(candidate.comments || 0))) / Math.max(1, views);

    return { ...candidate, ageHours, viewsPerDay, engagementRate };
  });

  const maxVelocity = Math.max(0, ...enriched.map(item => item.viewsPerDay));
  const maxEngagement = Math.max(0, ...enriched.map(item => item.engagementRate ?? 0));

  return enriched.map(candidate => {
    const velocityScore = logNormalize(candidate.viewsPerDay, maxVelocity);
    const engagementScore = candidate.engagementRate == null
      ? null
      : logNormalize(candidate.engagementRate, maxEngagement);
    const recencyScore = clamp(100 * Math.exp(-candidate.ageHours / (24 * 18)));
    const relevanceScore = candidate.matchedQueries?.length ? 75 : 50;

    // Reweight available signals instead of treating hidden engagement data
    // as zero. Historical growth is not available from a single API snapshot.
    const components = [
      { score: velocityScore, weight: 0.45 },
      { score: engagementScore, weight: 0.30 },
      { score: recencyScore, weight: 0.15 },
      { score: relevanceScore, weight: 0.10 }
    ].filter(item => item.score != null);

    const totalWeight = components.reduce((sum, item) => sum + item.weight, 0);
    const viralScore = components.reduce(
      (sum, item) => sum + item.score * item.weight, 0
    ) / (totalWeight || 1);

    return {
      ...candidate,
      viralScore: Number(viralScore.toFixed(2)),
      scoreBreakdown: {
        velocity: Number(velocityScore.toFixed(2)),
        engagement: engagementScore == null ? null : Number(engagementScore.toFixed(2)),
        recency: Number(recencyScore.toFixed(2)),
        relevance: relevanceScore,
        growth: null
      }
    };
  }).sort((a, b) => b.viralScore - a.viralScore);
}

export function normalizeTopic(value = '') {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
