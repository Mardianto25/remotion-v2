import React from "react";
import { AbsoluteFill, Audio, Img, Sequence, staticFile, useCurrentFrame, useVideoConfig, interpolate, spring } from "remotion";
import { generatedLongStory } from "./generatedLongStory.js";
const Caption = () => {
  const frame = useCurrentFrame();
  const fps = generatedLongStory.fps || 30;
  const seconds = frame / fps;
  const active = generatedLongStory.captions?.find(item => seconds >= item.start && seconds <= item.end);
  if (!active) return null;
  const captionText = String(active.text || "").trim();
  const entrance = spring({ frame: Math.max(0, frame - Math.round(active.start * fps)), fps, config: { damping: 20, stiffness: 120 } });
  return <div style={{ position: "absolute", left: 110, right: 110, bottom: 88, opacity: entrance, transform: "translateY(" + interpolate(entrance, [0, 1], [10, 0]) + "px)", display: "flex", justifyContent: "center", alignItems: "center", textAlign: "center", fontSize: 44, fontWeight: 850, lineHeight: 1.2, color: "#fff", letterSpacing: 0.2, WebkitTextStroke: "0.6px rgba(0,0,0,.45)", textShadow: "0 2px 5px rgba(0,0,0,.95), 0 0 12px rgba(0,0,0,.75)" }}>
    <span>{captionText}</span>
  </div>;
};
const Scene = ({ scene }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const progress = interpolate(frame, [0, Math.max(1, durationInFrames - 1)], [0, 1], { extrapolateRight: "clamp" });
  const fadeIn = interpolate(frame, [0, 10], [0, 1], { extrapolateRight: "clamp" });
  const scale = interpolate(progress, [0, 1], [1.02, 1.09]);
  const direction = Number(scene.id || 0) % 2 === 0 ? 1 : -1;
  const x = interpolate(progress, [0, 1], [0, direction * 24]);
  return <AbsoluteFill style={{ backgroundColor: "#080808", overflow: "hidden", opacity: fadeIn }}>
    <Img src={staticFile(generatedLongStory.assetPrefix + "/assets/" + scene.fileName)} style={{ width: "100%", height: "100%", objectFit: "cover", transform: "scale(" + scale + ") translateX(" + x + "px)" }} />
    <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(0,0,0,.42), transparent 42%, transparent 70%, rgba(0,0,0,.38))" }} />
  </AbsoluteFill>;
};
export const LongVideo = () => {
  const frame = useCurrentFrame();
  const fps = generatedLongStory.fps || 30;
  const seconds = frame / fps;
  const speaking = generatedLongStory.captions?.some(cue => seconds >= cue.start && seconds <= cue.end) ?? true;
  const musicBase = generatedLongStory.musicBed?.volume ?? 0.16;
  const musicVolume = speaking ? musicBase * 0.42 : musicBase;
  return <AbsoluteFill style={{ backgroundColor: "#000" }}>
  {generatedLongStory.scenes.map(scene => <Sequence key={scene.fileName} from={scene.startFrame} durationInFrames={scene.durationInFrames}><Scene scene={scene} /></Sequence>)}
  {generatedLongStory.soundBeds?.map((bed,index) => <Sequence key={"bed-"+index} from={bed.startFrame} durationInFrames={bed.durationInFrames}><Audio src={staticFile(generatedLongStory.sfxPrefix+"/"+bed.asset)} loop volume={bed.volume ?? 0.06}/></Sequence>)}
  {generatedLongStory.soundEffects?.map((effect,index) => <Sequence key={"sfx-"+index} from={effect.startFrame}><Audio src={staticFile(generatedLongStory.sfxPrefix+"/"+effect.asset)} volume={effect.volume ?? 0.12}/></Sequence>)}
  {generatedLongStory.musicBed?.asset && <Audio src={staticFile(generatedLongStory.musicBed.asset)} volume={musicVolume}/>}
  <Audio src={staticFile(generatedLongStory.assetPrefix + "/audio/narration.mp3")} volume={1} />
  <Caption />
  <AbsoluteFill style={{ top: 34, left: 64, right: 64, bottom: "auto", height: 40, alignItems: "flex-end" }}>
    <div style={{ color: "rgba(255,255,255,.6)", fontSize: 18, fontWeight: 700, letterSpacing: 3, textTransform: "uppercase" }}>RUANG CERITA INDONESIA</div>
  </AbsoluteFill>
</AbsoluteFill>;
};
