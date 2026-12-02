import React from "react";
import { AbsoluteFill, Audio, Img, Sequence, staticFile, useCurrentFrame, useVideoConfig, interpolate } from "remotion";
import { generatedShorts } from "./generatedShorts.js";

const Caption = ({ captions }) => {
  const frame = useCurrentFrame();
  const seconds = frame / 30;
  const active = captions?.find(c => seconds >= c.start && seconds <= c.end);
  if (!active) return null;
  return <div style={{
    position: "absolute", top: "50%", left: 72, right: 72,
    transform: "translateY(-50%)",
    textAlign: "center", color: "#fff", fontSize: 54, fontWeight: 700,
    fontFamily: "Arial, Helvetica, sans-serif",
    lineHeight: 1.22, letterSpacing: 0.1,
    textShadow: "0 2px 5px rgba(0,0,0,.95), 0 0 12px rgba(0,0,0,.55)",
    background: "transparent", padding: 0, borderRadius: 0,
    overflowWrap: "break-word", wordBreak: "normal"
  }}>{active.text}</div>;
};

const ShortScene = ({ scene }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const progress = interpolate(frame, [0, Math.max(1, durationInFrames - 1)], [0, 1], { extrapolateRight: "clamp" });
  const scale = interpolate(progress, [0, 1], [1.02, 1.10]);
  const source = staticFile("assets/" + scene.fileName);
  return <AbsoluteFill style={{ backgroundColor: "#050505", overflow: "hidden" }}>
    <Img src={source} style={{
      width: "100%", height: "100%", objectFit: "cover",
      transform: "scale(1.12)", filter: "blur(28px) brightness(.28)"
    }} />
    <Img src={source} style={{
      position: "absolute", inset: 0, width: "100%", height: "100%",
      objectFit: "contain", transform: `scale(${scale})`,
      filter: "brightness(.88) drop-shadow(0 8px 24px rgba(0,0,0,.7))"
    }} />
    <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(0,0,0,.24), transparent 28%, transparent 62%, rgba(0,0,0,.62))" }} />
  </AbsoluteFill>;
};

export const ShortVideo = ({ shortIndex = 0 }) => {
  const short = generatedShorts[shortIndex];
  if (!short) return <AbsoluteFill style={{ backgroundColor: "#000", color: "#fff", justifyContent: "center", alignItems: "center" }}>Shorts belum dibuat</AbsoluteFill>;
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const showEndCard = frame >= durationInFrames - 75;
  return <AbsoluteFill style={{ backgroundColor: "#000" }}>
    {short.scenes.map((scene, index) => <Sequence key={`${scene.fileName}-${index}`} from={scene.startFrame} durationInFrames={scene.durationInFrames}>
      <ShortScene scene={scene} />
    </Sequence>)}
    <Audio src={staticFile("audio/" + short.audioFile)} />
    <AbsoluteFill style={{ top: 76, left: 54, right: 54, bottom: "auto", height: 110 }}>
      <div style={{ color: "white", fontSize: 35, fontWeight: 900, letterSpacing: 2, textShadow: "0 3px 12px #000" }}>RUANG CERITA INDONESIA</div>
    </AbsoluteFill>
    <Caption captions={short.captions} />
    {showEndCard && <AbsoluteFill style={{
      background: "rgba(0,0,0,.88)", justifyContent: "center", alignItems: "center",
      padding: 70, textAlign: "center"
    }}>
      <div style={{ color: "#fff", fontSize: 66, fontWeight: 900, lineHeight: 1.15 }}>TONTON CERITA LENGKAPNYA</div>
      <div style={{ color: "#ddd", fontSize: 38, marginTop: 28 }}>Ruang Cerita Indonesia</div>
    </AbsoluteFill>}
  </AbsoluteFill>;
};
