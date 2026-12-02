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

Optional repository variables:
- `GEMINI_MODEL`
- `GEMINI_MODELS`
- `GEMINI_TTS_MODEL`
- `GEMINI_TTS_VOICE`

## Pipeline

1. Download source audio into a job-scoped directory with yt-dlp.
2. Analyze the original sermon with Gemini; preserve transcript and source timestamps.
3. Write separate original hook, commentary, and closing copy.
4. Generate the three TTS narration clips.
5. Mix hook + selected original sermon segments + commentary + closing.
6. Generate a cinematic 3D storyboard and Cloudflare FLUX scene images.
7. Create subtitles and job-scoped Remotion composition.
8. Render a vertical 1080x1920 MP4.
9. Generate a thumbnail from a generated scene and title overlay.
10. Upload the MP4 and thumbnail automatically.

## Publishing behavior

No manual approval step is used after the workflow starts. The uploader retains the existing channel policy: `private` with the next WIB slot in `publishAt`; it does not immediately publish publicly.

## Run

Use GitHub Actions → **Hybrid Audio Production** → Run workflow. Supply the Instagram URL and the matching pre-authorized job ID. The default test job is `ig-DgKNjJUzCIC`.

The current implementation has not been verified against the supplied Reel or live API credentials. The first workflow run is the integration test; Instagram extraction may require valid cookies if the Reel is login-gated. Religious-reference confidence is retained in the analysis and editorial text avoids inventing citations.
