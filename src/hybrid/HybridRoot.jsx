import React from 'react';
import {Composition,registerRoot} from 'remotion';
import {HybridShortsVideo} from './HybridShortsVideo.jsx';
import subtitles from '../../data/hybrid-jobs/ig-DgKNjJUzCIC/visuals/subtitles.json';

const fps=30;
const durationInFrames=Math.ceil(Math.max(...subtitles.map(s=>s.end))*fps);
const HybridRoot=()=> <Composition id="HybridShortsVideo" component={HybridShortsVideo} durationInFrames={durationInFrames} fps={fps} width={1080} height={1920} defaultProps={{subtitles,audioSrc:'hybrid/ig-DgKNjJUzCIC/final-audio.mp3'}}/>;
registerRoot(HybridRoot);
