import React from 'react';
import {
  AbsoluteFill, Audio, Img, staticFile, useCurrentFrame, useVideoConfig,
  interpolate, spring
} from 'remotion';

export const LongVideo = ({ subtitles = [] }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const time = frame / fps;
  const fadeFrames = Math.max(1, Math.round(0.6 * fps));

  let sceneIndex = -1;
  for (let i = 0; i < subtitles.length; i++) {
    if (time >= Number(subtitles[i].start)) sceneIndex = i;
    else break;
  }
  const scene = sceneIndex >= 0 ? subtitles[sceneIndex] : subtitles[0];
  if (!scene) return <AbsoluteFill style={{ backgroundColor: '#10131a' }}><Audio src={staticFile('audio.mp3')} /></AbsoluteFill>;

  const activeSubtitle = time >= Number(scene.start) && time < Number(scene.end);
  const frameInScene = Math.max(0, frame - Number(scene.start) * fps);
  const sceneFrames = Math.max(1, (Number(scene.end) - Number(scene.start)) * fps);
  const zoom = sceneIndex % 2 === 0
    ? interpolate(frameInScene, [0, sceneFrames], [1, 1.09], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
    : interpolate(frameInScene, [0, sceneFrames], [1.09, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

  const imageSrc = item => !item?.image ? null : item.image.startsWith('http') ? item.image : staticFile(item.image);
  const currentImage = imageSrc(scene);
  const previous = sceneIndex > 0 ? subtitles[sceneIndex - 1] : null;
  const previousImage = imageSrc(previous);
  const fade = interpolate(frameInScene, [0, fadeFrames], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const textFrame = activeSubtitle ? Math.max(0, frame - Number(scene.start) * fps) : 0;
  const textOpacity = spring({ frame: textFrame, fps, config: { damping: 16, stiffness: 115, mass: 0.65 } });

  return (
    <AbsoluteFill style={{ backgroundColor: '#10131a' }}>
      {previousImage && frameInScene < fadeFrames && (
        <AbsoluteFill>
          <Img src={previousImage} style={{ width: '100%', height: '100%', objectFit: 'cover', opacity: 1 - fade }} />
        </AbsoluteFill>
      )}
      {currentImage && (
        <AbsoluteFill style={{ overflow: 'hidden' }}>
          <Img src={currentImage} style={{ width: '100%', height: '100%', objectFit: 'cover', transform: `scale(${zoom})`, opacity: previousImage ? fade : 1 }} />
        </AbsoluteFill>
      )}
      <AbsoluteFill style={{ background: 'linear-gradient(180deg, rgba(0,0,0,.12) 0%, rgba(0,0,0,.08) 42%, rgba(0,0,0,.68) 100%)' }} />
      {activeSubtitle && (
        <AbsoluteFill style={{ justifyContent: 'flex-end', alignItems: 'center', padding: '0 150px 105px', textAlign: 'center' }}>
          <div style={{
            maxWidth: '88%', color: '#fff', fontSize: 43, fontWeight: 700,
            fontFamily: 'Arial, sans-serif', lineHeight: 1.28, opacity: textOpacity,
            textShadow: '0 3px 12px rgba(0,0,0,.95)', background: 'rgba(0,0,0,.24)',
            padding: '18px 28px', borderRadius: 12
          }}>{scene.text}</div>
        </AbsoluteFill>
      )}
      <Audio src={staticFile('audio.mp3')} />
    </AbsoluteFill>
  );
};
