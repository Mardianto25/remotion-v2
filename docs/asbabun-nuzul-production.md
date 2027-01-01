# Asbabun Nuzul — One-off Short Production

This branch builds exactly one finished video for channel 3N04. It is not an episode series and does not create an Episode 002.

## Deliverable
- One 72-second YouTube Short
- 1080x1920, 30fps, H.264 MP4
- Eight cinematic historical scenes generated with Cloudflare FLUX
- Indonesian adult male narration generated with Gemini TTS (voice Charon by default)
- Scene-aligned subtitle overlays
- Thumbnail and YouTube metadata JSON
- Render package uploaded as a GitHub Actions artifact

## One-click workflow
Run **GitHub Actions → Asbabun Nuzul — Produce Final Short → Run workflow** on branch `feature/asbabun-nuzul-shorts`.

Required GitHub Actions secrets:
- `GEMINI_API_KEY`
- `CF_ACCOUNT_ID`
- `CF_API_TOKEN`

Optional repository variable:
- `GEMINI_TTS_MODEL` (default `gemini-2.5-flash-preview-tts`)

The workflow generates the eight scene images and voice clips, normalizes each scene to nine seconds, concatenates narration, renders the Remotion composition, checks the MP4 dimensions, and uploads the video, thumbnail, subtitles, and manifest as an artifact.

## Files
- `src/asbabun-nuzul/episode-001.js`: single fixed story and eight scene definitions
- `src/asbabun-nuzul/AsbabunNuzulShort.jsx`: cinematic Remotion composition
- `scripts/generate-asbabun-nuzul.js`: FLUX image generation, male TTS, audio assembly, thumbnail and metadata generation
- `.github/workflows/asbabun-nuzul-render.yml`: end-to-end production workflow

## Editorial and publication safeguard
The pilot covers Surah 'Abasa 80:1–10. The source record includes Al-Muwatta' Imam Malik, Book 15, Hadith 9, a route reported from 'Urwah ibn al-Zubayr that is mursal. A qualified reviewer must verify the wording, corroborating connected narrations, and scholarly grading before public upload. The workflow therefore renders and packages a preview only; it does not automatically publish religious-historical content to YouTube.

## Output
- `out/asbabun-nuzul-3n04.mp4`
- `public/asbabun-nuzul/ep001/thumbnail.jpg`
- `public/asbabun-nuzul/ep001/youtube-metadata.json`
- `public/asbabun-nuzul/ep001/subtitles.json`
- `public/asbabun-nuzul/ep001/production-manifest.json`
