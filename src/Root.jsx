import React from 'react';
import { Composition } from 'remotion';
import { ShortsVideo } from './ShortsVideo.jsx';
import { LongVideo } from './LongVideo.jsx';
import { AnimatedShort } from './animated/AnimatedShort.jsx';
import { defaultAnimatedSegments } from './animated/story.js';
import { Storytelling2D } from './animated/Storytelling2D.jsx';
import { storytelling2DSegments } from './animated/storytelling2d.js';
import { AsbabunNuzulShort } from './asbabun-nuzul/AsbabunNuzulShort.jsx';
import { episode001 } from './asbabun-nuzul/episode-001.js';
import subtitles from '../public/subtitles.json';

export const RemotionRoot = () => {
  const fps = 30;
  const lastEnd = subtitles.length > 0 ? Number(subtitles[subtitles.length - 1].end) : 10;
  const durationInFrames = Math.max(Math.ceil((lastEnd + 1) * fps), 60);
  const longDurationInFrames = Math.max(Math.ceil(lastEnd * fps), 60);
  const animatedDurationInFrames = Math.ceil(defaultAnimatedSegments[defaultAnimatedSegments.length - 1].end * fps);
  const asbabunNuzulDurationInFrames = Math.ceil(episode001.durationSeconds * fps);
  return (
    <>
      <Composition id="ShortsVideo" component={ShortsVideo} durationInFrames={durationInFrames} fps={fps} width={1080} height={1920} defaultProps={{ subtitles }} />
      <Composition id="LongVideo" component={LongVideo} durationInFrames={longDurationInFrames} fps={fps} width={1920} height={1080} defaultProps={{ subtitles }} />
      <Composition id="Storytelling2D" component={Storytelling2D} durationInFrames={Math.ceil(storytelling2DSegments[storytelling2DSegments.length - 1].end * fps)} fps={fps} width={1080} height={1920} />
      <Composition id="AnimatedStoryShort" component={AnimatedShort} durationInFrames={animatedDurationInFrames} fps={fps} width={1080} height={1920} defaultProps={{ segments: defaultAnimatedSegments, audioSrc: null }} />
      <Composition id="AsbabunNuzulShort" component={AsbabunNuzulShort} durationInFrames={asbabunNuzulDurationInFrames} fps={fps} width={1080} height={1920} defaultProps={{ episode: episode001, audioSrc: 'asbabun-nuzul/ep001/narration.mp3' }} />
    </>
  );
};
