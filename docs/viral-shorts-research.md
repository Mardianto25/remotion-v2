# Viral Shorts Research

Viral Shorts Research is an isolated discovery stage for the existing Remotion v2 Auto-Shorts pipeline.

## Current scope

- Search YouTube videos published within the configured lookback window.
- Request video statistics and duration from YouTube Data API v3.
- Keep candidates with duration up to 180 seconds and publish them as Shorts URLs.
- Score candidates using views/day, available engagement, recency, and query relevance.
- Skip previously selected URLs and exact normalized title topics.
- Select up to the configured daily limit and append them to the production queue.
- Keep Instagram behind a provider adapter until an approved discovery API is configured.

## GitHub Actions secrets

Required:
- `YOUTUBE_API_KEY`: YouTube Data API v3 key with YouTube Data API enabled.

Optional workflow variables:
- `VIRAL_SEARCH_QUERIES`: comma-separated Indonesian or other-language search queries.
- `VIRAL_REGION_CODE`: defaults to `ID`.
- `VIRAL_LOOKBACK_DAYS`: defaults to `30`.
- `VIRAL_SCAN_LIMIT`: defaults to `100`.
- `VIRAL_SELECTION_LIMIT`: defaults to `3`.

## Important limitations

- YouTube's `videoDuration=short` search filter is broader than Shorts. The code additionally filters to videos of 180 seconds or less and emits a `/shorts/{id}` URL. This does not guarantee that every returned video is distributed as a Short by YouTube.
- A single snapshot cannot calculate historical view growth. The current score uses view velocity, available engagement, recency, and query relevance. Growth is deliberately left null.
- Instagram's general public-Reels discovery is not available through a universal official search endpoint. The adapter currently reports `not_configured`; do not scrape or download media to bypass access controls. Connect an approved provider before enabling Instagram discovery.
- This stage only discovers and queues source URLs. It does not download audio, extract source media, render, or publish. Audio rights must be checked before any source audio is used in a new video.
- Candidate JSON files are committed by the workflow so the local Auto-Shorts dashboard and later pipeline stages can read them.

## Output files

- `data/viral-candidates.json`
- `data/production-queue.json`
- `data/viral-history.json`
- `data/viral-discovery-report.json`
