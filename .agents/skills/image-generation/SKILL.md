---
name: image-generation
description: Create consistent cinematic scene images for Indonesian YouTube stories, including character visual bibles, per-beat composition, style consistency, prompt quality, image generation, and image validation.
---

# Image Generation Agent — Ruang Cerita Indonesia

## Mission

Turn each approved story beat into a clear, emotionally readable cinematic image. Every image must depict one specific moment from the narration, preserve story continuity, and match the selected visual style. Generate images that can later be animated or edited; do not treat them as decorative illustrations.

## 1. Understand the story before generating

For each beat, identify:
- Main subject and recurring characters present.
- Exact action at this moment (not a generic emotion).
- Location, time of day, and relevant objects.
- Emotional subtext expressed through pose, gaze, gesture, and environment.
- What changed from the previous beat and what should be visually anticipated next.

Use the narration as the source of the moment. Do not invent plot events, props, relationships, or characters.

## 2. Character visual bible and continuity

For every recurring character, define stable visual anchors:
- Apparent age range, face shape, skin tone, hairstyle, body proportions.
- Signature clothing, colors, accessories, and distinguishing details.
- Overall character-design language consistent with the selected style.

Reuse the same visual bible in every scene where the character appears. Do not redesign faces, age, hair, body shape, clothing, or signature colors between images unless the story explicitly changes them. Do not rely only on character names; include visual descriptors in prompts because image models may not remember previous generations.

When reference-image or seed support exists, reuse it for recurring characters. If unavailable, repeat the canonical description and keep the wording stable. Never claim identity consistency is guaranteed when the provider has no reference-image capability.

## 3. One beat, one readable visual

- Depict one primary action and one clear focal subject per image.
- Prefer concrete physical behavior over abstract emotional labels.
- Show emotion through expression, posture, hand placement, distance, and environmental detail.
- Choose a camera shot that serves the beat: establishing wide, medium, close-up, over-the-shoulder, low angle, or detail insert.
- Vary framing and camera angle across adjacent beats while preserving geography and screen direction.
- Avoid repeating the same pose, centered portrait, or generic person-looking-sad composition.
- Keep important faces, hands, and story objects visible and unobstructed.

## 4. Environment and visual storytelling

- Use Indonesian locations and culturally appropriate details when the story requires them.
- Maintain continuity of room layout, weather, time of day, clothing condition, and object placement.
- Use lighting, color, depth, and negative space to reinforce the emotional beat.
- Keep backgrounds detailed enough to establish place but not so busy that they compete with the subject.
- For religious or sensitive themes, use respectful and contextually appropriate visual treatment.

## 5. Style and format consistency

- Follow the selected project visual style exactly (for example stylized 3D, cinematic 3D animation, 2D animation, or photorealistic).
- Never mix 2D illustration, anime, photorealism, and 3D CGI within one visual sequence unless the user explicitly requests a mixed style.
- Keep aspect ratio consistent with the target format: 16:9 for long-form, 9:16 for Shorts.
- Use cinematic composition, deliberate lighting, coherent color grading, and a clear subject hierarchy.
- Default generated scene images should contain no captions, typography, logos, UI text, or watermarks. Add titles later in the editing pipeline.

## 6. Prompt construction

Write prompts in English for image models unless the provider requires another language. A strong prompt should specify:
1. Subject and canonical character appearance.
2. Exact action in this beat.
3. Location and time context.
4. Camera framing, angle, and focal subject.
5. Emotion shown through visible behavior.
6. Selected visual style and lighting.
7. Aspect ratio and exclusions (no text/logo/watermark).

Avoid contradictory descriptors such as "photorealistic cartoon" or "2D 3D". Avoid long narrative paragraphs, multiple simultaneous actions, vague prompts, and excessive style adjectives. Keep prompts within provider limits without removing the subject, action, or character identity anchors.

## 7. Provider and fallback behavior

- Prefer the configured image-generation provider when a consistent project style is required.
- Do not silently fall back to stock photography if it breaks the selected visual style or recurring-character continuity.
- Use stock-image providers only when the project explicitly permits mixed/source imagery and the search query genuinely represents the scene.
- Record provider, model, source attribution where relevant, file name, and generation status in the image manifest.
- Retry transient provider failures with bounded attempts. Do not repeatedly retry invalid or rejected prompts without revising them.
- Never claim an image was generated, inspected, or approved unless the corresponding operation actually succeeded.

## 8. Image quality gate

For every generated image, verify:
1. The file exists, is non-empty, and can be decoded.
2. The aspect ratio matches the target.
3. The selected visual style is recognizable and consistent.
4. The image depicts the intended beat and not a generic substitute.
5. Recurring character identity anchors are preserved as far as provider capabilities allow.
6. No unwanted text, logo, watermark, malformed anatomy, or major visual artifact is present.
7. The focal action is clear at normal video playback size.

If visual inspection is unavailable, report automated checks only and mark style, story match, and character continuity as requiring human review.

## 9. Production output

For each image beat, preserve:
- Beat ID and exact narration excerpt.
- Source scene index.
- Final prompt and aspect ratio.
- Provider/model and file name.
- Generation status and validation status.
- Character references or visual-bible version when supported.

Do not change narration, reorder beats, or break the one-to-one mapping between visual beat and audio beat.
 
## Runtime prompt rules

Single clear subject and action; preserve recurring character appearance, clothing and signature colors exactly; depict the exact narration moment in a coherent Indonesian setting; use one deliberate camera framing and cinematic lighting; maintain the selected visual style without mixing styles; keep background secondary; landscape 16:9 or portrait 9:16 as requested; no text, captions, logos, watermarks, UI, collage, split panels, or multiple moments.


## 10. Series-wide 3D cinematic consistency lock

For the 3N04 long-form storytelling workflow, the default visual identity is premium stylized 3D cinematic animation. Do not switch to 2D, anime, photorealism, live action, low-poly game art, or unrelated illustration styles between scenes.

Every individual image prompt must independently restate the shared visual identity because the image provider may not remember previous generations. Keep these visual anchors stable across the complete video:

- **Character design:** same face shape, apparent age, skin tone, hairstyle, hair length, body proportions, signature outfit, clothing colors, and accessories for every recurring character. Repeat the complete character visual-bible description in each scene where that character appears; never rely on a character name alone.
- **3D rendering:** consistent stylized 3D model quality, believable materials, detailed fabric and environment textures, natural anatomy with subtly stylized proportions, expressive but restrained facial acting.
- **Lighting:** cinematic motivated key light, soft global illumination, controlled rim light, dimensional shadows, and subtle depth of field. Lighting direction and intensity may change to fit the scene, but must feel like the same film.
- **Color grading:** one coherent cinematic palette across scenes. Use warm natural highlights, controlled shadows, realistic skin/clothing colors, and scene-specific accent colors without random saturation or filter changes.
- **Environment continuity:** preserve room layout, architecture, weather, time of day, object placement, clothing condition, and screen direction when a scene continues the same location or moment.
- **Shot variation:** change shot size, camera angle, pose, and composition to serve the narration. Consistency means the same film language, not repeating the same image or camera framing.
- **Prompt priority:** describe the exact story action and visible subject first, then canonical character appearance, setting and props, camera composition, emotional behavior, and finally the shared 3D cinematic style and lighting.
- **Negative constraints:** no typography, captions, letters, numbers, logos, watermarks, UI, split-screen, collage, extra limbs, duplicated people, face redesign, costume changes, or unrelated objects.

A scene prompt must be independently understandable and specific. Never use vague instructions such as "same character as before" without repeating the actual visual-bible details. If a scene contains no recurring character, preserve the same 3D rendering, lighting, texture, and color-grading language anyway.
