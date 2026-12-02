
import React from 'react';

import {
  AbsoluteFill,
  Audio,
  Img,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
  interpolate,
  spring
} from 'remotion';

export const ShortsVideo = ({ subtitles = [] }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const currentTime = frame / fps;
  const fadeDuration = 0.45;

  // Satu indeks scene menjadi sumber gambar DAN teks.
  // Saat jeda antar-ucapan, gambar scene terakhir tetap tampil,
  // tetapi subtitle disembunyikan sampai rentang waktunya aktif.
  let sceneIndex = -1;
  for (let i = 0; i < subtitles.length; i++) {
    if (currentTime >= subtitles[i].start) sceneIndex = i;
    else break;
  }

  const activeSegment = sceneIndex >= 0 ? subtitles[sceneIndex] : subtitles[0];
  const hasActiveSubtitle = Boolean(
    activeSegment &&
    currentTime >= activeSegment.start &&
    currentTime < activeSegment.end
  );

  if (!activeSegment) {
    return (
      <AbsoluteFill style={{ backgroundColor: '#111' }}>
        <Audio src={staticFile('audio.mp3')} />
      </AbsoluteFill>
    );
  }

  // Durasi scene
  const frameInSegment = Math.max(
    0,
    frame - activeSegment.start * fps
  );

  const segmentDurationFrames = Math.max(
    1,
    (activeSegment.end - activeSegment.start) * fps
  );

  // Ken Burns
  const scale = sceneIndex % 2 === 0
    ? interpolate(
        frameInSegment,
        [0, segmentDurationFrames],
        [1, 1.15],
        { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
      )
    : interpolate(
        frameInSegment,
        [0, segmentDurationFrames],
        [1.15, 1],
        { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
      );

  // Image source
  const getImageSrc = (segment) => {
    if (!segment?.image) return null;

    return segment.image.startsWith('http')
      ? segment.image
      : staticFile(segment.image);
  };

  // Scene sebelumnya dan sekarang
  const previousSegment = sceneIndex > 0
    ? subtitles[sceneIndex - 1]
    : null;

  const currentImage = getImageSrc(activeSegment);
  const previousImage = getImageSrc(previousSegment);

  // Transisi hanya di awal scene baru
  const transitionProgress = interpolate(
    frameInSegment,
    [0, Math.max(1, fadeDuration * fps)],
    [0, 1],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  const textFrame = hasActiveSubtitle
    ? Math.max(0, frame - activeSegment.start * fps)
    : 0;

  const textSpring = spring({
    frame: textFrame,
    fps,
    config: {
      damping: 14,
      mass: 0.6,
      stiffness: 120
    }
  });

  const textTranslateY = interpolate(
    textSpring,
    [0, 1],
    [12, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  return (
    <AbsoluteFill style={{ backgroundColor: '#111' }}>

      {/* GAMBAR SEBELUMNYA */}
      {previousImage && frameInSegment < fadeDuration * fps && (
        <AbsoluteFill style={{ overflow: 'hidden' }}>
          <Img
            src={previousImage}
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              opacity: 1 - transitionProgress
            }}
          />
        </AbsoluteFill>
      )}

      {/* GAMBAR SEKARANG */}
      {currentImage && (
        <AbsoluteFill style={{ overflow: 'hidden' }}>
          <Img
            src={currentImage}
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              transform: `scale(${scale})`,
              opacity: previousImage ? transitionProgress : 1
            }}
          />
        </AbsoluteFill>
      )}

      {/* GRADIENT BAWAH: menjaga keterbacaan tanpa membuat kotak hitam */}
      <AbsoluteFill
        style={{
          background:
            'linear-gradient(to bottom, transparent 55%, rgba(0,0,0,0.42) 100%)'
        }}
      />

      {/* SUBTITLE: teks tajam, tanpa panel/background, pemenggalan natural */}
      {hasActiveSubtitle && (
        <AbsoluteFill
          style={{
            justifyContent: 'flex-end',
            alignItems: 'center',
            padding: '0 72px 270px',
            textAlign: 'center',
            pointerEvents: 'none'
          }}
        >
          <div
            style={{
              color: '#fff',
              fontSize: 42,
              fontWeight: 600,
              fontFamily: 'Arial, Helvetica, sans-serif',
              lineHeight: 1.24,
              letterSpacing: '0.1px',
              opacity: textSpring,
              transform: `translateY(${textTranslateY}px)`,
              textShadow: '0 2px 4px rgba(0,0,0,0.95), 0 0 12px rgba(0,0,0,0.55)',
              maxWidth: '900px',
              width: '100%',
              background: 'transparent',
              border: 'none',
              borderRadius: 0,
              padding: 0,
              overflowWrap: 'break-word',
              wordBreak: 'normal',
              textWrap: 'balance'
            }}
          >
            {activeSegment.text}
          </div>
        </AbsoluteFill>
      )}

      <Audio src={staticFile('audio.mp3')} />

    </AbsoluteFill>
  );
};
