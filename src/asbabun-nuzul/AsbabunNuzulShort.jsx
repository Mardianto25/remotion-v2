import React from 'react';
import { AbsoluteFill, Audio, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';

const palette = [['#111827','#7c5b43'],['#17202c','#a8794e'],['#182331','#806044'],['#111b29','#9a714c'],['#1c2430','#b38a58'],['#172333','#92704d'],['#20212a','#a77a4b'],['#172333','#d5a65e']];

const SceneBackdrop = ({ index, progress, visual }) => {
  const colors = palette[index % palette.length];
  const drift = interpolate(progress, [0,1], [-22,22]);
  return <AbsoluteFill style={{overflow:'hidden',background:'linear-gradient(155deg,'+colors[0]+' 0%,#26313c 58%,'+colors[1]+' 160%)'}}>
    <div style={{position:'absolute',width:760,height:760,borderRadius:'50%',right:-260+drift,top:100,background:'radial-gradient(circle,'+colors[1]+'88 0%,'+colors[1]+'22 42%,transparent 70%)',filter:'blur(8px)'}} />
    <div style={{position:'absolute',inset:0,opacity:.13,backgroundImage:'linear-gradient(90deg,transparent 49.8%,#fff 50%,transparent 50.2%),linear-gradient(0deg,transparent 49.8%,#fff 50%,transparent 50.2%)',backgroundSize:'120px 120px'}} />
    <div style={{position:'absolute',left:-100+drift,right:-100,bottom:0,height:'43%',background:'linear-gradient(180deg,transparent,rgba(5,8,12,.85))',clipPath:'polygon(0 38%,12% 20%,20% 40%,31% 9%,42% 35%,55% 15%,68% 39%,82% 7%,100% 34%,100% 100%,0 100%)'}} />
    <div style={{position:'absolute',left:80,right:80,bottom:310,color:'#f4dfbd',opacity:.22,fontSize:17,letterSpacing:2,textAlign:'center',fontFamily:'Georgia,serif'}}>{visual}</div>
  </AbsoluteFill>;
};

export const AsbabunNuzulShort = ({ episode, audioSrc = null }) => {
  const frame = useCurrentFrame();
  const {fps,durationInFrames} = useVideoConfig();
  const seconds = frame/fps;
  const scenes = episode.scenes || [];
  const found = scenes.findIndex((s,i)=>seconds>=s.start&&(seconds<s.end||i===scenes.length-1));
  const index = Math.max(0,found);
  const scene = scenes[index] || scenes[0];
  if (!scene) return <AbsoluteFill style={{backgroundColor:'#111827'}} />;
  const span = Math.max(.01,scene.end-scene.start);
  const progress = Math.max(0,Math.min(1,(seconds-scene.start)/span));
  const fade = interpolate(seconds-scene.start,[0,.45,Math.max(.46,span-.45),span],[0,1,1,.92],{extrapolateLeft:'clamp',extrapolateRight:'clamp'});
  const image = scene.image ? (scene.image.startsWith('http') ? scene.image : staticFile(scene.image)) : null;
  return <AbsoluteFill style={{backgroundColor:'#111827',fontFamily:'Arial,sans-serif'}}>
    <SceneBackdrop index={index} progress={progress} visual={scene.visual || ''} />
    {image && <AbsoluteFill style={{opacity:fade,transform:'scale('+(1.04+progress*.035)+')'}}><Img src={image} style={{width:'100%',height:'100%',objectFit:'cover'}} /></AbsoluteFill>}
    <AbsoluteFill style={{background:'linear-gradient(180deg,rgba(5,8,12,.24) 0%,rgba(5,8,12,.08) 38%,rgba(5,8,12,.82) 100%)'}} />
    <AbsoluteFill style={{padding:'92px 74px 150px',justifyContent:'space-between'}}>
      <div style={{color:'#f4d6a2',fontSize:27,letterSpacing:5,fontWeight:700}}>ASBABUN NUZUL</div>
      <div style={{marginBottom:30}}>
        <div style={{color:'#eac58d',fontSize:25,fontWeight:700,letterSpacing:2,marginBottom:22}}>{episode.surah} · AYAT {episode.ayat}</div>
        <div style={{color:'#fffaf1',fontSize:48,lineHeight:1.23,fontWeight:800,textShadow:'0 4px 18px rgba(0,0,0,.75)'}}>{scene.text}</div>
        <div style={{marginTop:30,width:170,height:5,borderRadius:5,background:'#eac58d'}} />
      </div>
      <div style={{color:'#e9dfd0',fontSize:20,letterSpacing:2,fontWeight:600}}>KISAH DI BALIK TURUNNYA AYAT</div>
    </AbsoluteFill>
    {audioSrc && <Audio src={audioSrc.startsWith('http') ? audioSrc : staticFile(audioSrc)} />}
    <AbsoluteFill style={{justifyContent:'flex-end',padding:'0 74px 42px',pointerEvents:'none'}}><div style={{color:'rgba(255,255,255,.55)',fontSize:15,textAlign:'right'}}>{Math.ceil(seconds)} / {Math.ceil(durationInFrames/fps)} detik</div></AbsoluteFill>
  </AbsoluteFill>;
};
