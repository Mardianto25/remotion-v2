# Hybrid Audio Production

Isolated end-to-end workflow. Legacy `executePipeline()`, `ShortsVideo`, and the existing render/upload workflow are unchanged.

## Configuration

The job must already have a `production.json` with explicit `source.permissionStatus: "user_confirmed"`. The workflow refuses unknown jobs and mismatched Instagram shortcodes. Only run it for audio the channel owner has permission to reuse, including monetization.

Required GitHub secrets:
- `GEMINI_API_KEY`
- `CF_ACCOUNT_ID`
- `CF_API_TOKEN`
- `YOUTUBE_CLIENT_ID_3N`
- `YOUTUBE_CLIENT_SECRET_3N`
- `YOUTUBE_REFRESH_TOKEN_3N`

Optional GitHub secrets/variables:
- `GEMINI_MODEL`
- `GEMINI_MODELS`
- `GEMINI_TTS_MODEL`
- `GEMINI_TTS_VOICE`
- `CF_TEXT_MODEL` (default: `@cf/google/gemma-4-26b-a4b-it`)
- `CF_TEXT_TIMEOUT_MS` (default: `90000`)

## AI fallback behavior

Gemini remains the primary provider. Text-only editorial, storyboard, and thumbnail-title generation fall back to Cloudflare Workers AI when Gemini returns a quota/rate-limit or temporary service error. The existing `CF_ACCOUNT_ID` and `CF_API_TOKEN` credentials are reused; no new provider account is required.

Audio analysis remains Gemini-only because it sends the original audio as multimodal input. TTS also remains on the existing Gemini implementation. FLUX image generation is unchanged and continues to call the existing `/ai/run/@cf/black-forest-labs/flux-1-schnell` endpoint.

Workers AI uses the OpenAI-compatible endpoint:
`https://api.cloudflare.com/client/v4/accounts/{CF_ACCOUNT_ID}/ai/v1/chat/completions`.

## Pipeline

1. Download source audio into a job-scoped directory with yt-dlp.
2. Analyze the original sermon with Gemini; preserve transcript and source timestamps.
3. Write separate original hook, commentary, and closing copy (Gemini primary, Cloudflare text fallback).
4. Generate the three TTS narration clips with the existing Gemini TTS implementation.
5. Mix hook + selected original sermon segments + commentary + closing.
6. Generate a cinematic 3D storyboard (Gemini primary, Cloudflare text fallback) and Cloudflare FLUX scene images.
7. Create subtitles and job-scoped Remotion composition.
8. Render a vertical 1080x1920 MP4.
9. Generate a thumbnail title (Gemini primary, Cloudflare text fallback) and overlay it on a generated scene.
10. Upload the MP4 and thumbnail automatically.

## Publishing behavior

No manual approval step is used after the workflow starts. The uploader retains the existing channel policy: `private` with the next WIB slot in `publishAt`; it does not immediately publish publicly.

## Run

Use GitHub Actions → **Hybrid Audio Production** → Run workflow. Supply the Instagram URL and the matching pre-authorized job ID. The default test job is `ig-DgKNjJUzCIC`.

The first workflow run is the integration test; Instagram extraction may require valid cookies if the Reel is login-gated. Religious-reference confidence is retained in the analysis and editorial text avoids inventing citations.
