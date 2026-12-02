import React from 'react';
import {AbsoluteFill,Audio,Img,interpolate,staticFile,useCurrentFrame,useVideoConfig} from 'remotion';

export const HybridShortsVideo = ({subtitles=[],audioSrc}) => {
  const frame=useCurrentFrame();
  const {fps}=useVideoConfig();
  const time=frame/fps;
  const index=Math.max(0,subtitles.findIndex((s,i)=>time>=s.start&&(time<s.end||i===subtitles.length-1)));
  const scene=subtitles[index]||subtitles[0];
  const previous=index>0?subtitles[index-1]:null;
  if(!scene) return <AbsoluteFill style={{backgroundColor:'#10131a'}}><Audio src={staticFile(audioSrc)}/></AbsoluteFill>;
  const local=Math.max(0,frame-scene.start*fps);
  const length=Math.max(1,(scene.end-scene.start)*fps);
  const zoom=interpolate(local,[0,length],[1,1.12],{extrapolateLeft:'clamp',extrapolateRight:'clamp'});
  const fade=interpolate(local,[0,14],[0,1],{extrapolateLeft:'clamp',extrapolateRight:'clamp'});
  const active=time>=scene.start&&time<scene.end;
  const src=scene.image.startsWith('http')?scene.image:staticFile(scene.image);
  const prevSrc=previous?(previous.image.startsWith('http')?previous.image:staticFile(previous.image)):null;
  return <AbsoluteFill style={{backgroundColor:'#090b10'}}>
    {prevSrc&&local<14?<AbsoluteFill><Img src={prevSrc} style={{width:'100%',height:'100%',objectFit:'cover',opacity:1-fade}}/></AbsoluteFill>:null}
    <AbsoluteFill style={{overflow:'hidden'}}><Img src={src} style={{width:'100%',height:'100%',objectFit:'cover',transform:`scale(${zoom})`,opacity:prevSrc?fade:1}}/></AbsoluteFill>
    <AbsoluteFill style={{background:'linear-gradient(180deg,rgba(0,0,0,.05) 30%,rgba(0,0,0,.2) 58%,rgba(0,0,0,.82) 100%)'}}/>
    {active?<AbsoluteFill style={{justifyContent:'flex-end',alignItems:'center',padding:'0 78px 245px',textAlign:'center'}}>
      <div style={{fontFamily:'Arial,sans-serif',fontWeight:700,fontSize:48,lineHeight:1.28,color:'#fff',textShadow:'0 3px 14px rgba(0,0,0,.95)',maxWidth:930}}>{scene.text}</div>
    </AbsoluteFill>:null}
    <Audio src={staticFile(audioSrc)}/>
  </AbsoluteFill>;
};
