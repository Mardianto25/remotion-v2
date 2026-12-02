# Hybrid Audio Production

This directory contains the isolated hybrid workflow. The legacy `executePipeline()`,
`ShortsVideo`, and existing render workflow remain unchanged.

## Test case

- Job: `ig-DgKNjJUzCIC`
- Source: Instagram Reel shortcode `DgKNjJUzCIC`
- Original sermon audio: main audio layer
- Gemini TTS: hook, commentary, closing
- Visual style: cinematic 3D, 9:16
- Target runtime: 115–125 seconds
- Publishing: automatic upload after successful validation and render; no manual approval gate.

## Publishing behavior

Automatic upload means the workflow does not pause for a human approval step.
The current repository uploader schedules uploads as private using its existing WIB
publishing slots. This test case therefore keeps `private_scheduled` until the
publishing behavior is deliberately changed. Do not silently switch a channel to
immediate public publishing.

## Required pipeline stages

1. Ingest the source into a unique job workspace (never overwrite `public/audio.mp3`).
2. Analyze the audio and produce verbatim transcript plus timestamped candidate segments.
3. Generate original hook, commentary, and closing; keep them separate from quoted sermon audio.
4. Fact-check religious references; unresolved references must be flagged.
5. Build the final audio timeline from measured FFprobe durations.
6. Generate scene assets and subtitles.
7. Validate permission status, audio files, timeline, duration, assets, and subtitle bounds.
8. Render a job-scoped MP4 and thumbnail.
9. Automatically invoke YouTube upload after all validations pass.

The hybrid implementation must not call the legacy global-file pipeline until its
job isolation and regression tests are complete.
