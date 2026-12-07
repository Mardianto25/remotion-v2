import React from "react";
import {AbsoluteFill, Audio, Img, Sequence, interpolate, staticFile, useCurrentFrame, useVideoConfig} from "remotion";

const safeStatic = (path) => {
  if (!path || typeof path !== "string" || path.startsWith("http")) return null;
  return staticFile(path.replace(/^\//, ""));
};

const Scene = ({scene, index}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const local = frame;
  const entrance = interpolate(local, [0, Math.min(18, fps * 0.6)], [0, 1], {extrapolateRight:"clamp"});
  const isShake = scene.motion === "shake";
  const isPop = scene.motion === "pop";
  const scale = isPop ? interpolate(entrance,[0,1],[0.78,1]) : interpolate(entrance,[0,1],[1.04,1]);
  const x = isShake ? Math.sin(frame * 1.7) * 7 : 0;
  const bg = safeStatic(scene.background);
  const character = safeStatic(scene.character);
  return <AbsoluteFill style={{backgroundColor:"#10131b",overflow:"hidden"}}>
    {bg && <Img src={bg} style={{width:"100%",height:"100%",objectFit:"cover",position:"absolute"}}/>}
    <AbsoluteFill style={{background:"linear-gradient(180deg,rgba(0,0,0,.04) 35%,rgba(0,0,0,.72) 100%)"}}/>
    {character && <Img src={character} style={{position:"absolute",height:"76%",width:"78%",objectFit:"contain",bottom:"5%",left:scene.position==="left"?"-3%":scene.position==="right"?"25%":"11%",transform:`translateX(${x}px) scale(${scale})`,transformOrigin:"bottom center"}}/>}
    <div style={{position:"absolute",left:64,right:64,bottom:150,color:"white",fontSize:58,fontWeight:900,lineHeight:1.16,textAlign:"center",textShadow:"0 4px 16px #000",fontFamily:"Arial, sans-serif"}}>{scene.caption || ""}</div>
  </AbsoluteFill>;
};

export const TwoDShorts = ({shortData}) => {
  const {fps,durationInFrames} = useVideoConfig();
  const audio = safeStatic(shortData.audio);
  const music = safeStatic(shortData.music);
  return <AbsoluteFill style={{background:"#10131b"}}>
    {shortData.scenes.map((scene,index)=><Sequence key={index} from={Math.max(0,Math.round(scene.start*fps))} durationInFrames={Math.max(1,Math.round(scene.duration*fps))}>
      <Scene scene={scene} index={index}/>
    </Sequence>)}
    {audio && <Audio src={audio}/>}
    {music && <Audio src={music} volume={0.18}/>}
  </AbsoluteFill>;
};
