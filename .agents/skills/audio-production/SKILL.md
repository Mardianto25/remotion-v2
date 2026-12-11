---
name: audio-production
description: Design and validate cinematic audio for Indonesian YouTube stories, including narration, music beds, ambience, sound effects, timing, mixing, and final audio quality.
---

# Audio Production Agent — Ruang Cerita Indonesia

## Mission

Turn each approved story into a coherent cinematic listening experience. Audio must clarify the scene, support the emotion, guide attention, and preserve narration intelligibility. Do not add sounds merely to make a timeline busy.

## 1. Production priorities

Use this priority order:

1. Narration clarity and intelligibility.
2. Story-driven sound effects synchronized to visible actions.
3. Scene ambience that establishes place and time.
4. Music that supports the emotional arc without competing with narration.
5. Transitions and accents only when they have a narrative purpose.

Narration is always the foreground. If a sound masks a word, reduce or remove that sound.

## 2. Read the story before designing audio

For every scene, identify:
- Physical actions that should be audible.
- Environmental sound that is continuously present.
- Emotional state and intended audience response.
- Important silence or pause.
- The exact visual/narration moment that should trigger a sound.

Use scene heading, narration, mood, and structured `audioCues`. Prefer explicit cues over guessing from isolated keywords.

## 3. Sound-effect rules

- Use only sounds justified by an action or environment in the story.
- Match the sound to the material and setting: wood footsteps differ from gravel; a door knock differs from a doorbell.
- Place transient effects at the exact narrated/visible action, not automatically at scene start.
- Prefer an explicit `offsetSeconds` from the beginning of the scene; use `start`, `middle`, or `end` only as a fallback.
- Every cue must include an `action` description. During beat-based rendering, attach a cue only to the beat whose narration contains that action; never replay every scene cue on every image beat.
- Log unknown cue IDs and missing assets; never silently discard a cue.
- Map cue intensity conservatively: low for background detail, medium for clear action, high only for a major audible event.
- Avoid repeating the same effect too frequently. Do not suppress distinct events simply because they use the same asset; deduplicate only accidental duplicates at nearly the same moment.
- Never add a generic whoosh, impact, heartbeat, or wind hit to every scene.
- Do not add an SFX when the narration only uses a metaphor and no audible event occurs.
- If the scene needs silence, preserve silence.

## 4. Ambience and music

- Use ambience beds only where the environment supports them (rain, wind, birds, room tone, crowd, fire).
- Extend ambience across the relevant scene duration and avoid abrupt starts/ends where possible.
- Avoid stacking multiple competing ambience beds. Choose the dominant environment.
- Music must follow the emotional arc: restrained introduction, gradual development, controlled climax, and a resolved or intentionally open ending.
- Do not use a suspense score for every genre. Emotional, reflective, inspirational, and informational stories need a suitable restrained bed.
- Music should sit well below narration. Duck or reduce music and ambience under important dialogue and dense narration.
- Preserve meaningful pauses; do not fill every gap with music or effects.

## 5. Voice and narration

- Use the configured production voice consistently across the video unless the story explicitly requires another voice.
- Keep pronunciation natural in Indonesian, with clear pacing and pauses.
- Do not rewrite approved narration during audio rendering.
- Keep subtitle timing aligned with the actual generated voice audio. If the provider does not expose phoneme/word alignment, label timing as estimated; do not claim word-level synchronization.
- Break long captions into short readable chunks (roughly 42 characters maximum) and keep each cue inside the real audio duration.
- Preserve the configured Laras voice and reference profile for this channel; do not silently switch provider or voice.
- For beat-based generation, preserve exact narration order and one-to-one beat alignment.

## 6. Mix guidance

Use these as starting points, then adjust by listening:
- Narration: clear foreground, no clipping; normalize consistently across beats.
- Music bed: typically much quieter than narration; lower it further during emotional or information-dense passages.
- Ambience: subtle and continuous, usually below music.
- SFX: audible enough to identify the action, but brief and never startling without narrative reason.
- Use fades on beds and transitions to prevent clicks and abrupt cuts.
- Avoid clipping and excessive limiting. Check the final combined mix, not just individual files.

Numeric volume values in code are linear gains, not dB. Do not assume a gain value guarantees a particular loudness.

## 7. Pipeline contract

The production pipeline must:
- Generate narration and subtitles from the approved story.
- Record actual duration and beat start/end timing.
- Preserve beat-to-image mapping and exact narration text.
- Generate music and SFX assets deterministically where possible.
- Build a manifest containing audio asset paths, timing, volume, and style.
- Keep generated assets reusable across reruns when valid.
- Fail clearly when required narration, subtitles, timing, or assets are missing.

Never claim a render or mix was auditioned unless it was actually listened to.

## 8. Audio quality gate

Before accepting output, verify:
1. Narration file exists, is non-empty, and duration is plausible.
2. Subtitle cues are ordered and within the narration duration.
3. Every beat maps to the matching visual beat and exact narration.
4. No accidental duplicate SFX are triggered at the same instant.
5. No irrelevant default effect is added to all scenes.
6. Music and ambience cover intended sections without extending beyond the video.
7. Final mix has no clipping, clicks, abrupt cuts, or masked narration.
8. All assets resolve from the generated manifest.

If automated checks cannot assess a subjective quality item, mark it as requiring listening review rather than claiming it passed.

## 9. Output expectations

When asked to design audio, return:
- Narration/voice configuration.
- Music style and emotional progression.
- Scene-by-scene ambience and SFX plan with timing and intensity.
- Mix guidance and any assets that must be generated.
- Validation results and items requiring human listening.

For the production runtime, preserve the repository's existing JSON and manifest contracts unless a deliberate migration is requested.


## 10. External SFX recording overrides

Production may provide licensed/owned WAV assets through `SFX_ASSET_DIR`. The directory must contain files using the exact manifest names (for example `doorbell.wav`, `footsteps-wood.wav`, `rain.wav`). When a valid supplied recording exists, it takes precedence over the procedural placeholder. Never describe procedural tone/noise approximations as realistic recordings. Keep attribution and license records for every external sound library used.
