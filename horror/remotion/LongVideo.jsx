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
  return <div style={{ position: "absolute", left: 150, right: 150, bottom: 92, display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "7px 11px", textAlign: "center", fontSize: 42, fontWeight: 850, lineHeight: 1.25, textShadow: "0 3px 14px #000", background: "rgba(0,0,0,.48)", padding: "16px 24px", borderRadius: 14 }}>
    {words.slice(0, activeIndex + 1).map((word, index) => <span key={index} style={{ color: index === activeIndex ? "#ffd45c" : "#fff", transform: index === activeIndex ? "scale(1.08)" : "scale(1)", display: "inline-block" }}>{word}</span>)}
  </div>;
};
const CommentOutro = () => {
  const frame = useCurrentFrame();
  const fps = generatedLongStory.fps || 30;
  const outroFrames = 7 * fps;
  const start = Math.max(0, generatedLongStory.durationInFrames - outroFrames);
  const localFrame = frame - start;
  if (localFrame < 0) return null;
  const enter = spring({ frame: localFrame, fps, config: { damping: 18, stiffness: 110 } });
  const opacity = interpolate(enter, [0, 1], [0, 1]);
  const y = interpolate(enter, [0, 1], [28, 0]);
  return <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", background: "rgba(0,0,0,.62)", opacity, padding: 80 }}>
    <div style={{ transform: "translateY(" + y + "px)", textAlign: "center", maxWidth: 1450, padding: "42px 56px", borderRadius: 28, border: "2px solid rgba(255,212,92,.8)", background: "rgba(8,12,18,.92)", boxShadow: "0 18px 70px rgba(0,0,0,.55)" }}>
      <div style={{ color: "#ffd45c", fontSize: 28, fontWeight: 900, letterSpacing: 5, marginBottom: 20 }}>SEKARANG GILIRAN KALIAN</div>
      <div style={{ color: "#fff", fontSize: 54, fontWeight: 900, lineHeight: 1.18 }}>Menurut kalian, pilih mana?</div>
      <div style={{ color: "#fff", fontSize: 40, fontWeight: 750, marginTop: 20 }}>Tulis jawaban kalian di komentar!</div>
    </div>
  </AbsoluteFill>;
};
const Scene = ({ scene }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const progress = interpolate(frame, [0, Math.max(1, durationInFrames - 1)], [0, 1], { extrapolateRight: "clamp" });
  const scale = interpolate(progress, [0, 1], [1.02, 1.09]);
  const direction = Number(scene.id || 0) % 2 === 0 ? 1 : -1;
  const x = interpolate(progress, [0, 1], [0, direction * 24]);
  const titleProgress = spring({ frame, fps: useVideoConfig().fps, config: { damping: 18, stiffness: 120, mass: 0.7 } });
  const titleY = interpolate(titleProgress, [0, 1], [24, 0]);
  const titleOpacity = interpolate(titleProgress, [0, 1], [0, 1]);
  const heading = String(scene.heading || "").trim();
  return <AbsoluteFill style={{ backgroundColor: "#080808", overflow: "hidden" }}>
    <Img src={staticFile(generatedLongStory.assetPrefix + "/assets/" + scene.fileName)} style={{ width: "100%", height: "100%", objectFit: "cover", transform: "scale(" + scale + ") translateX(" + x + "px)" }} />
    <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(0,0,0,.42), transparent 42%, transparent 70%, rgba(0,0,0,.38))" }} />
    {heading ? <div style={{ position: "absolute", top: 72, left: 72, maxWidth: "78%", opacity: titleOpacity, transform: "translateY(" + titleY + "px)", padding: "16px 24px", borderLeft: "6px solid #f5b942", background: "rgba(8,12,18,.66)", color: "#fff", fontSize: 34, fontWeight: 850, letterSpacing: 0.4, lineHeight: 1.18, textShadow: "0 3px 12px rgba(0,0,0,.7)" }}>{heading}</div> : null}
    <div style={{ position: "absolute", top: 0, left: 0, height: 6, width: (progress * 100) + "%", background: "#f5b942", opacity: 0.9 }} />
  </AbsoluteFill>;
};
export const LongVideo = () => <AbsoluteFill style={{ backgroundColor: "#000" }}>
  {generatedLongStory.scenes.map(scene => <Sequence key={scene.fileName} from={scene.startFrame} durationInFrames={scene.durationInFrames}><Scene scene={scene} /></Sequence>)}
  {generatedLongStory.scenes.filter(scene => scene.sfxType && scene.sfxType !== "none").map(scene => <Sequence key={"sfx-" + scene.fileName} from={scene.startFrame} durationInFrames={18}><Audio src={staticFile(generatedLongStory.sfxPrefix + "/" + scene.sfxType + ".wav")} volume={scene.sfxType === "impact" ? 0.22 : 0.12} /></Sequence>)}
  <Audio src={staticFile(generatedLongStory.assetPrefix + "/audio/narration.mp3")} volume={1} />
  <Caption />
  <CommentOutro />
  <AbsoluteFill style={{ top: 34, left: 64, right: 64, bottom: "auto", height: 40, alignItems: "flex-end" }}>
    <div style={{ color: "rgba(255,255,255,.6)", fontSize: 18, fontWeight: 700, letterSpacing: 3, textTransform: "uppercase" }}>RUANG CERITA INDONESIA</div>
  </AbsoluteFill>
</AbsoluteFill>;
