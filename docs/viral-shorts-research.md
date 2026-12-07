# Viral Shorts Research

Viral Shorts Research is a free discovery stage for the existing Remotion v2 Auto-Shorts pipeline. It uses the open-source `yt-dlp` tool to search public YouTube results and read available video metadata. It does not use YouTube Data API v3, a Google Cloud project, or a paid API key.

## Current scope

- Search public YouTube results using configured keywords.
- Read metadata exposed by YouTube/yt-dlp without downloading video or audio.
- Keep candidates up to 180 seconds and within the configured lookback window.
- Score candidates using views/day, available engagement, recency, and query relevance.
- Skip previously selected URLs and normalized title topics.
- Select up to the configured daily limit and append them to the production queue.
- Keep Instagram behind a provider adapter until a reliable free/public discovery method is available.

## Cost and setup

- No YouTube Data API key is required.
- No Google Cloud project or billing setup is required.
- GitHub Actions uses its included hosted runner allowance; usage remains subject to the account's GitHub Actions limits.
- `yt-dlp` is open source and installed during the workflow run.

Optional GitHub Actions variables:

- `VIRAL_SEARCH_QUERIES`: comma-separated search queries. Defaults are Indonesian inspiration, motivation, Islamic story, and life-story keywords.
- `VIRAL_LOOKBACK_DAYS`: defaults to `30`.
- `VIRAL_SCAN_LIMIT`: defaults to `100`.
- `VIRAL_SELECTION_LIMIT`: defaults to `3`.

## Important limitations

- This workflow reads public search metadata only. It does not download videos or audio.
- Search result availability and metadata depend on YouTube and yt-dlp; YouTube may change its website or apply anti-automation restrictions, so discovery is not guaranteed on every run.
- Search results up to 180 seconds are candidates, not proof that every item is classified or distributed as a YouTube Short.
- A single metadata snapshot cannot calculate historical view growth. Growth remains null; the score uses available signals only.
- Instagram's general public-Reels discovery is not available through a stable universal free endpoint. The adapter remains `not_configured`; do not scrape behind login or bypass access controls.
- Discovery only queues source URLs. It does not reuse source audio or media. Check rights and create original production assets before publishing.
- Candidate JSON files are committed by GitHub Actions for later pipeline stages and the dashboard.

## Output files

- `data/viral-candidates.json`
- `data/production-queue.json`
- `data/viral-history.json`
- `data/viral-discovery-report.json`
