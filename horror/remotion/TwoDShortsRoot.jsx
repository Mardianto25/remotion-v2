import React from "react";
import {Composition} from "remotion";
import shortData from "../2d-shorts/data/short.json";
import {TwoDShorts} from "./TwoDShorts.jsx";

const fps = shortData.fps || 30;
const durationInFrames = Math.max(1, Math.round((shortData.durationInSeconds || 30) * fps));

export const TwoDShortsRoot = () => <Composition id="TwoDCartoonShort" component={TwoDShorts} durationInFrames={durationInFrames} fps={fps} width={shortData.width || 1080} height={shortData.height || 1920} defaultProps={{shortData}} />;
