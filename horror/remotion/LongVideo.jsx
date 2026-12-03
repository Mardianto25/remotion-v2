import React from "react";
import { AbsoluteFill, Audio, Img, Sequence, staticFile, useCurrentFrame, useVideoConfig, interpolate, spring } from "remotion";
import { generatedLongStory } from "./generatedLongStory.js";
const Caption = () => {
  const frame = useCurrentFrame();
  const fps = generatedLongStory.fps || 30;
  const seconds = frame / fps;
  const active = generatedLongStory.captions?.find(item => seconds >= item.start && seconds <= item.end);
  if (!active) return null;
  const words = String(active.text || "").trim().split(/\\s+/).filter(Boolean);
  const elapsed = Math.max(0, seconds - active.start);
  const duration = Math.max(0.08, active.end - active.start);
  const activeIndex = Math.min(words.length - 1, Math.floor((elapsed / duration) * words.length));
  const entrance = spring({ frame: Math.max(0, frame - Math.round(active.start * fps)), fps, config: { damping: 20, stiffness: 120 } });
  return <div style={{ position: "absolute", left: 150, right: 150, bottom: 92, opacity: entrance, transform: "translateY(" + interpolate(entrance, [0, 1], [14, 0]) + "px)", display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "7px 11px", textAlign: "center", fontSize: 42, fontWeight: 850, lineHeight: 1.25, textShadow: "0 3px 14px #000", background: "rgba(0,0,0,.48)", padding: "16px 24px", borderRadius: 14 }}>
    {words.slice(0, activeIndex + 1).map((word, index) => <span key={index} style={{ color: index === activeIndex ? "#ffd45c" : "#fff", transform: index === activeIndex ? "scale(1.08)" : "scale(1)", display: "inline-block" }}>{word}</span>)}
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
export const LongVideo = () => <AbsoluteFill style={{ backgroundColor: "#000" }}>
  {generatedLongStory.scenes.map(scene => <Sequence key={scene.fileName} from={scene.startFrame} durationInFrames={scene.durationInFrames}><Scene scene={scene} /></Sequence>)}
  {generatedLongStory.scenes.filter(scene => scene.sfxType && scene.sfxType !== "none").map(scene => <Sequence key={"sfx-" + scene.fileName} from={scene.startFrame} durationInFrames={18}><Audio src={staticFile(generatedLongStory.sfxPrefix + "/" + scene.sfxType + ".wav")} volume={scene.sfxType === "impact" ? 0.22 : 0.12} /></Sequence>)}
  <Audio src={staticFile(generatedLongStory.assetPrefix + "/audio/narration.mp3")} volume={1} />
  <Caption />
  <AbsoluteFill style={{ top: 34, left: 64, right: 64, bottom: "auto", height: 40, alignItems: "flex-end" }}>
    <div style={{ color: "rgba(255,255,255,.6)", fontSize: 18, fontWeight: 700, letterSpacing: 3, textTransform: "uppercase" }}>RUANG CERITA INDONESIA</div>
  </AbsoluteFill>
</AbsoluteFill>;
