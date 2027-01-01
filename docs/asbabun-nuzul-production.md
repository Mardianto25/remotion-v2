# Asbabun Nuzul Shorts — Production Design

## Product decision
- Repository: Mardianto25/remotion-v2
- Channel: 3N04
- Format: YouTube Shorts, 1080x1920, 30fps
- Target duration: 60–90 seconds, story-dependent
- Visual direction: cinematic historical illustration; warm restrained palette; no depiction of Allah or prophets
- Narrator: adult male Indonesian voice, calm, clear, reflective

## Pipeline
1. Research record: store ayat, sabab narration, exact source edition/number, source grade/status, and reviewer notes.
2. Editorial draft: generate a concise Indonesian script from approved research only. No invented dialogue, thoughts, or unsupported details.
3. Human review gate: reviewer confirms source and script before audio/image generation or publication.
4. Scene planning: produce 6–10 timed scenes with one visual prompt and subtitle per scene. Keep sacred figures off-screen / represented only through neutral environmental shots.
5. Visual generation: generate cinematic 9:16 stills using the configured image provider; validate file presence and dimensions.
6. Narration: male Indonesian TTS. Save narration track and derive subtitle timings from final audio, not estimated script timing.
7. Remotion render: render AsbabunNuzulShort at 30fps, 1080x1920.
8. Quality checks: verify audio duration, subtitle bounds, image availability, no blank frames, source card, and final MP4.
9. YouTube packaging: create title, description with citations, tags, thumbnail, and upload to existing 3N04 OAuth target only after approval.

## Episode data contract
Each episode stores id, title, surah, ayat, narrationText, references[], sourceReview.status, and scenes[] with start, end, text, visual, and optional image.

## Pilot
Episode 001: Ketika Seorang Buta Datang Mencari Ilmu — Surah 'Abasa 80:1–10. The source record links Qur'an 80:1–10 and Al-Muwatta' Imam Malik, Book 15, Hadith 9 on Sunnah.com. This Muwatta route reports from 'Urwah ibn al-Zubayr and is mursal; supporting connected narrations and scholarly grading must be checked. The episode remains needs-human-review and is not approved for upload.

## Implementation phases
- Phase 1 (this branch): episode data and standalone Remotion composition scaffold.
- Phase 2: research/editorial generator with citation metadata and human approval status.
- Phase 3: scene image generation and male TTS integration; align subtitles to final audio.
- Phase 4: manual render workflow and artifact review.
- Phase 5: gated upload workflow to 3N04; never auto-publish an unreviewed religious-historical claim.

## Environment / secrets (future pipeline)
Reuse existing GEMINI_API_KEY, configured image-provider credentials, and existing 3N04 YouTube OAuth secrets YOUTUBE_CLIENT_ID_3N, YOUTUBE_CLIENT_SECRET_3N, YOUTUBE_REFRESH_TOKEN_3N. Never commit secrets.
