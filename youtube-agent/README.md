# YouTube Agent — Hybrid integration

This module is deliberately separate from the Instagram audio/video pipeline.

## Guarantees
- The Instagram URL flow, `server.js`, and `whatsapp/instagram-handler.js` are not changed by this integration.
- The downloaded audio remains the source of truth. This module does not create TTS or replace the source audio.
- Metadata and thumbnail are generated as review drafts. Nothing is uploaded or published automatically.
- The generated thumbnail is written to `public/youtube-thumbnail.jpg`; it does not overwrite the existing `public/thumbnail.jpg` used by the current uploader.

## YouTube Agent skill mapping
This is a hybrid adaptation of the public `Jakeschincariol/youtube-agent-skill` workflow:
- `yt-package`: title candidates, selected title, thumbnail headline and visual brief.
- `yt-seo`: description, target search queries, and tags.
- `yt-audit`: post-publish performance review.
- `yt-retention`: retention findings only when retention data is supplied.

The upstream `SKILL.md` files are agent instructions, not executable Node modules. This repository implements the applicable rules as explicit Gemini prompts and validation. It does not claim to execute Claude skill files directly.

## Commands

```bash
npm run youtube:package
npm run youtube:evaluate
```

Run `youtube:package` after the Instagram pipeline has produced `public/transcript.txt` and `public/subtitles.json`. It writes:
- `out/youtube-agent/metadata.json`
- `out/youtube-agent/thumbnail-brief.json`
- `out/youtube-agent/review.md`
- `public/youtube-thumbnail.jpg` when Cloudflare FLUX credentials are available.

Required environment:
- `GEMINI_API_KEY`
- `CF_ACCOUNT_ID` and `CF_API_TOKEN` for image generation (optional; brief still generated without them).

For evaluation, create `out/youtube-agent/performance.json` using metrics exported or copied from YouTube Studio, then run `npm run youtube:evaluate`. Missing analytics are called out rather than fabricated. Retention analysis requires audience-retention data from YouTube Studio.

## Approval boundary
Review title, description, tags, subtitle accuracy, and thumbnail before upload. This module does not modify the existing YouTube upload flow.
