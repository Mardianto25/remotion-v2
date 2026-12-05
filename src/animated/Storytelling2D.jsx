import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { storytelling2DSegments } from './storytelling2d.js';

const C = {
  ink: '#20242b', sky: '#a9cbe5', sky2: '#d9e9f4', building: '#9aaec0',
  building2: '#c1d0dc', road: '#666b73', sidewalk: '#d9d1c4',
  skin: '#fffaf0', suit: '#4b4d58', shirt: '#fffdf7', tie: '#303642',
  hair: '#20232b', warm: '#f4c66e', green: '#91aa7b', home: '#f1dfc5'
};

const Figure = ({ x=270, y=650, scale=1, female=false, child=false, pose='stand', frame=0, color=C.suit }) => {
  const step = pose === 'walk' ? Math.sin(frame / 5) * 12 : 0;
  const lean = pose === 'work' ? 5 : pose === 'think' ? -4 : 0;
  const arm = pose === 'pray' ? -38 : pose === 'work' ? 24 : pose === 'family' ? -22 : 0;
  const headR = child ? 24 : 31;
  return <g transform={`translate(${x} ${y}) scale(${scale})`}>
    <g transform={`rotate(${lean})`}>
      <path d="M-20 0 L-25 112 Q0 128 25 112 L20 0Z" fill={female ? '#687b91' : color} stroke={C.ink} strokeWidth="5" strokeLinejoin="round"/>
      <path d="M-10 4 L0 36 L10 4" fill={C.shirt} stroke={C.ink} strokeWidth="3"/>
      {!female && <path d="M-4 12 L0 35 L5 12" fill={C.tie} stroke={C.ink} strokeWidth="2"/>}
      {female && <path d="M-30 -5 Q-42 38 -31 94 L-20 110 L-16 5Z" fill={C.hair} stroke={C.ink} strokeWidth="4"/>}
      <g transform={`translate(-17 14) rotate(${arm})`}>
        <path d="M0 0 Q-13 40 -10 75" fill="none" stroke={C.ink} strokeWidth="13" strokeLinecap="round"/>
        <path d="M0 0 Q-13 40 -10 75" fill="none" stroke={C.skin} strokeWidth="7" strokeLinecap="round"/>
      </g>
      <g transform={`translate(17 14) rotate(${-arm})`}>
        <path d="M0 0 Q13 40 10 75" fill="none" stroke={C.ink} strokeWidth="13" strokeLinecap="round"/>
        <path d="M0 0 Q13 40 10 75" fill="none" stroke={C.skin} strokeWidth="7" strokeLinecap="round"/>
      </g>
      <path d={`M-12 112 L-17 ${170+step} M12 112 L17 ${170-step}`} fill="none" stroke={C.ink} strokeWidth="14" strokeLinecap="round"/>
      <path d={`M-12 112 L-17 ${170+step} M12 112 L17 ${170-step}`} fill="none" stroke={female ? '#65758a' : '#343943'} strokeWidth="8" strokeLinecap="round"/>
      <path d={`M-17 ${170+step} l-14 5 M17 ${170-step} l14 5`} stroke={C.ink} strokeWidth="12" strokeLinecap="round"/>
      <circle cx="0" cy="-31" r={headR} fill={C.skin} stroke={C.ink} strokeWidth="5"/>
      <path d={female ? 'M-30 -38 Q-34 -80 2 -68 Q36 -68 31 -30 L27 18 Q42 45 29 72 L20 15' : 'M-29 -42 Q-22 -77 12 -65 Q36 -58 29 -32'} fill={C.hair} stroke={C.ink} strokeWidth="5" strokeLinejoin="round"/>
      <ellipse cx="-10" cy="-31" rx="3.5" ry="6" fill={C.ink}/><ellipse cx="11" cy="-31" rx="3.5" ry="6" fill={C.ink}/>
      <path d="M-9 -13 Q0 -5 10 -13" fill="none" stroke={C.ink} strokeWidth="3" strokeLinecap="round"/>
      {!female && !child && <g transform="translate(25 85)"><rect x="-4" y="0" width="44" height="34" rx="5" fill="#7b5540" stroke={C.ink} strokeWidth="4"/><path d="M7 0 Q8 -15 18 -15 Q28 -15 29 0" fill="none" stroke={C.ink} strokeWidth="4"/></g>}
    </g>
  </g>;
};

const City = ({ frame }) => <g>
  <rect width="540" height="960" fill={C.sky}/>
  <circle cx="445" cy="175" r="58" fill="#f6df9c"/>
  {[[-20,260,110,390],[95,190,115,460],[225,235,110,420],[355,150,130,505],[485,245,100,410]].map(([x,y,w,h],i)=><g key={i}><rect x={x} y={y} width={w} height={h} fill={i%2?C.building2:C.building} stroke="#71879a" strokeWidth="3"/>{Array.from({length:5},(_,n)=><rect key={n} x={x+18} y={y+25+n*58} width={w-36} height="15" fill="#e4edf3" opacity=".8"/>)}</g>)}
  <rect y="700" width="540" height="95" fill={C.sidewalk}/><rect y="795" width="540" height="165" fill={C.road}/>
  <path d="M0 855 H540" stroke="#eee" strokeWidth="5" strokeDasharray="55 45"/>
  <g transform={`translate(${(frame*2)%680-140} 665)`}><rect x="0" y="0" width="280" height="62" rx="8" fill="#f4f4ef" stroke={C.ink} strokeWidth="4"/><path d="M0 52 H280" stroke="#b84d4d" strokeWidth="6"/>{[20,75,130,185,240].map(x=><rect key={x} x={x} y="12" width="28" height="25" rx="3" fill="#536578"/>)}</g>
</g>;

const SceneArt = ({ segment, frame }) => {
  const setting=segment.setting;
  if (setting==='city') return <><City frame={frame}/><Figure x={270} y={610} pose={segment.action==='walk'?'walk':'stand'} frame={frame}/></>;
  if (setting==='office') return <><rect width="540" height="960" fill="#d8e5ed"/><rect x="40" y="130" width="460" height="520" rx="8" fill="#f7f2e8" stroke={C.ink} strokeWidth="4"/><rect x="90" y="470" width="360" height="22" fill="#765d4d"/><rect x="170" y="492" width="18" height="160" fill="#765d4d"/><rect x="350" y="492" width="18" height="160" fill="#765d4d"/><rect x="205" y="420" width="130" height="70" rx="5" fill="#4e6174"/><Figure x={270} y={400} pose="work" frame={frame}/></>;
  if (setting==='home'||setting==='family') return <><rect width="540" height="960" fill={C.home}/><rect x="0" y="610" width="540" height="350" fill="#c9b79f"/><rect x="55" y="190" width="150" height="180" fill="#a9cbe5" stroke={C.ink} strokeWidth="5"/><path d="M130 190 V370 M55 280 H205" stroke="#fff" strokeWidth="6"/><rect x="275" y="540" width="210" height="95" rx="15" fill="#8b6f60"/><Figure x={setting==='family'?205:390} y={setting==='family'?540:500} female pose={setting==='family'?'family':'wait'} frame={frame}/>{setting==='family'?<><Figure x={320} y={570} scale=".7" child pose="family" frame={frame}/><Figure x={95} y={540} pose="family" frame={frame}/></>:<Figure x={120} y={540} pose="wait" frame={frame}/>}</>;
  if (setting==='clock') return <><rect width="540" height="960" fill="#d7e5ef"/><circle cx="270" cy="330" r="135" fill="#fffdf7" stroke={C.ink} strokeWidth="10"/><path d="M270 330 L270 235 M270 330 L340 365" stroke={C.ink} strokeWidth="10" strokeLinecap="round"/><Figure x={270} y={570} pose="think" frame={frame}/></>;
  if (setting==='empty') return <><rect width="540" height="960" fill="#d9dfe4"/><rect x="70" y="530" width="400" height="30" fill="#8c7969"/><rect x="100" y="560" width="22" height="150" fill="#8c7969"/><rect x="420" y="560" width="22" height="150" fill="#8c7969"/><rect x="190" y="360" width="160" height="150" fill="#a8b8c5"/><Figure x={270} y={520} pose="think" frame={frame}/></>;
  return <><rect width="540" height="960" fill="#f0c58e"/><circle cx="420" cy="200" r="85" fill="#f7e0a4"/><path d="M0 610 Q150 530 280 610 T540 600 V960 H0Z" fill="#8ba17b"/><Figure x={270} y={570} pose="pray" frame={frame}/></>;
};

export const Storytelling2D = () => {
  const frame=useCurrentFrame();
  const {fps}=useVideoConfig();
  const seconds=frame/fps;
  const index=Math.max(0,storytelling2DSegments.findIndex((s,i)=>seconds>=s.start&&(seconds<s.end||i===storytelling2DSegments.length-1)));
  const active=storytelling2DSegments[index];
  const local=seconds-active.start;
  const opacity=interpolate(local,[0,.35,.end??0], [0,1,1], {extrapolateLeft:'clamp',extrapolateRight:'clamp'});
  const fade=interpolate(local,[0,.3], [0,1], {extrapolateLeft:'clamp',extrapolateRight:'clamp'});
  return <AbsoluteFill style={{backgroundColor:'#a9cbe5'}}>
    <svg viewBox="0 0 540 960" width="100%" height="100%" preserveAspectRatio="xMidYMid slice">
      <SceneArt segment={active} frame={frame}/>
      <rect x="18" y="18" width="504" height="924" rx="22" fill="none" stroke="rgba(255,255,255,.55)" strokeWidth="4"/>
    </svg>
    <AbsoluteFill style={{justifyContent:'flex-end',alignItems:'center',padding:'0 65px 145px',opacity:fade}}>
      <div style={{background:'rgba(22,29,39,.78)',borderRadius:18,padding:'22px 28px',color:'#fff',fontFamily:'Arial,sans-serif',fontSize:43,fontWeight:700,lineHeight:1.25,textAlign:'center',textShadow:'0 3px 5px rgba(0,0,0,.7)'}}>{active.text}</div>
    </AbsoluteFill>
    <AbsoluteFill style={{justifyContent:'flex-start',alignItems:'center',paddingTop:85,opacity:interpolate(frame,[0,18],[0,1],{extrapolateRight:'clamp'})}}>
      <div style={{color:'#fff',fontSize:28,fontWeight:800,letterSpacing:3,textShadow:'0 2px 5px #263442'}}>ARTI KEHIDUPAN YANG KEKAL</div>
    </AbsoluteFill>
  </AbsoluteFill>;
};
