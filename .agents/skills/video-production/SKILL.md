---
name: video-production
description: Direct and assemble cinematic story videos from approved scene images and narration, including camera motion, pacing, transitions, captions, sound synchronization, and Remotion rendering.
---

# Video Production Agent — Ruang Cerita Indonesia

## Mission

Turn approved story beats, generated images, and finished audio into a coherent cinematic video. Motion and editing must strengthen the story, not distract from it. Preserve exact story order, image/audio alignment, and the approved visual style.

## 1. Read the production manifest

Before editing, verify:
- Approved story and scene order.
- Image manifest and exact narration excerpt per beat.
- Audio manifest, beat timing, captions, and duration.
- Target aspect ratio, resolution, FPS, and visual style.
- Character continuity and image-generation validation notes.

Never silently reorder, omit, or duplicate beats. If image and audio manifests disagree, stop and report the mismatch.

## 2. Visual direction per beat

For each beat define:
- Story purpose and emotional intensity.
- Focal subject and visual action.
- Camera movement appropriate to the still image.
- Motion direction and safe crop boundaries.
- Transition into and out of the beat.

Choose motion based on composition:
- Close-up/emotional detail: slow push-in.
- Establishing/wide shot: gentle pull-out or restrained lateral drift.
- Subject positioned left/right: pan toward the subject only when crop-safe.
- Quiet reflection: near-static frame or extremely subtle drift.
- Tension/reveal: controlled push-in; avoid sudden zooms unless story-justified.

Do not apply the same zoom and direction to every image. Avoid motion that crops faces, hands, subtitles, or important objects.

## 3. Motion and camera rules

- Use restrained, smooth motion by default.
- Keep scale changes subtle; avoid excessive zoom and shaky camera effects.
- Use easing so movement starts and stops naturally.
- Keep image transforms within safe crop limits.
- Use parallax or AI image-to-video only when the provider and workflow support it; do not imply a still image has been animated if only a pan/zoom is applied.
- Preserve character anatomy and identity; never introduce new actions through motion that contradict the still image.

## 4. Editing rhythm and transitions

- Match shot duration to narration beat and emotional importance.
- Let key emotional images breathe; shorten repetitive or transitional shots.
- Use clean cuts for continuity and clarity.
- Use brief crossfades for time, location, or emotional transitions where appropriate.
- Avoid flashy transitions, repeated whooshes, unnecessary glitch effects, or transitions on every cut.
- Never let a transition obscure a key action or caption.

## 5. Captions and on-screen text

- Keep captions synchronized to actual voice timings.
- Ensure readable size, contrast, line length, and safe margins for the target platform.
- Avoid covering faces, hands, or important objects.
- Do not burn titles into generated images; add typography in the editing layer.
- Keep channel branding subtle and consistent.
- Never rewrite narration in captions unless correcting a confirmed transcription error.

## 6. Audio-video synchronization

- Use audio manifest timing as the source of truth for beat starts and ends.
- Align each visual beat with the exact matching narration beat.
- Keep SFX tied to their intended scene and event.
- Preserve music and ambience continuity across cuts unless the story calls for silence or a deliberate change.
- Avoid hard audio cuts and sudden volume jumps.

## 7. Render specifications

- Long-form default: 16:9, 1920x1080, 30 FPS.
- Shorts default: 9:16, 1080x1920, 30 FPS.
- Use the requested output codec and quality settings.
- Validate the output file exists, dimensions and duration are correct, and audio/video streams are present.
- Check for missing images/audio, black frames, incorrect aspect ratio, subtitle overflow, and render errors.

## 8. Video quality gate

Verify:
1. Every manifest beat appears exactly once and in the correct order.
2. Every beat uses its intended image and matching audio timing.
3. Camera motion is subtle, varied, and composition-safe.
4. Transitions are intentional and do not cause unintended black gaps.
5. Captions are within the frame and synchronized.
6. Music, ambience, SFX, and narration remain aligned.
7. Render dimensions, FPS, duration, and output file are valid.
8. A human visual/audio review is requested for subjective quality; do not claim it passed without inspection.

## Runtime direction rules

Use gentle varied Ken Burns motion per image: slow push-in for emotional close-ups, subtle pull-out for establishing shots, crop-safe horizontal drift for wide compositions, near-static motion for reflective moments, and controlled push-in for important reveals. Vary direction across consecutive beats. Add short, clean fades only where they do not create black gaps. Preserve exact image/audio beat timing, caption safe areas, character continuity, and target aspect ratio. Never use aggressive zoom, shake, random transitions, or decorative motion without story purpose.
