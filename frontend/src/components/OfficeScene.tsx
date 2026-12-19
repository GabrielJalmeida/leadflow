import { memo } from 'react'
import type { CSSProperties } from 'react'

export const roles = [
  {id:'director', name:'Direção', color:'#ffc162', x:480,y:227},
  {id:'search', name:'Pesquisa', color:'#64d9ff', x:244,y:316},
  {id:'analysis', name:'Análise', color:'#63e6bd', x:716,y:316},
  {id:'sales', name:'Comercial', color:'#ffc179', x:379,y:416},
  {id:'studio', name:'Produção', color:'#ff94cb', x:581,y:416},
] as const
export type Role = typeof roles[number]['id']
export type AgentState = {busy:boolean; label:string; detail:string; attention?:boolean}
const repeat = (n:number) => Array.from({length:n},(_,i)=>i)

function Plant({x,y,size=1}:{x:number;y:number;size?:number}) {
  return <g transform={`translate(${x} ${y}) scale(${size})`}>
    <ellipse cy="2" rx="25" ry="9" fill="#121832" opacity=".55"/>
    <path d="M-17 -25H17L13 0Q0 9 -13 0Z" fill="url(#pot)"/>
    <ellipse cy="-25" rx="17" ry="7" fill="#252540" stroke="#b7bede" strokeWidth="3"/>
    {[-58,46,-27,16,65,-73,0].map((a,i)=><path key={i} transform={`translate(0 -24) rotate(${a}) scale(${i%2?.85:1})`} d="M0 0Q-18 -16 -3 -46Q14 -39 0 0" fill={['#2e917c','#368f8d','#5de1a8','#4bc390','#61d6ad','#44ab88','#85e4ab'][i]}/>)}
  </g>
}

function WindowPane({offset}:{offset:number}) {
  return <g transform={`translate(${offset} -95)`}>
    <rect width="165" height="75" rx="3" fill="url(#sky)" stroke="#202840" strokeWidth="8"/>
    <circle cx="119" cy="18" r="10" fill="#fff1cf"/>
    {repeat(14).map(i=><g key={i} transform={`translate(${i*11.7} ${24+(i*19)%32})`}>
      <rect width="12" height={51-(i*19)%32} fill={['#414b87','#333965','#5963ab'][i%3]}/>
      {repeat(3).map(n=><path key={n} d={`M2 ${5+n*6}h3m2 0h3`} stroke={n===i%3?'#ffd894':'#818dd1'} strokeWidth="2"/>)}
    </g>)}
    <path d="M54 0v75M111 0v75M0 0h165v75H0Z" fill="none" stroke="#242b49" strokeWidth="5"/>
    <path d="M-5 78h175" stroke="#8993ce" strokeWidth="5"/>
  </g>
}

const Room = memo(function Room(){
  return <>
    <defs>
      <linearGradient id="floor" x2="0" y2="1"><stop stopColor="#4e4e52"/><stop offset="1" stopColor="#292a2e"/></linearGradient>
      <linearGradient id="sky" x2="0" y2="1"><stop stopColor="#564238"/><stop offset=".6" stopColor="#e49e58"/><stop offset="1" stopColor="#ffe1ae"/></linearGradient>
      <linearGradient id="wall" x2="0" y2="1"><stop stopColor="#55545a"/><stop offset="1" stopColor="#27282c"/></linearGradient>
      <linearGradient id="pot"><stop stopColor="#f7e9d0"/><stop offset="1" stopColor="#888cbb"/></linearGradient>
      <linearGradient id="shell" x1="0" x2=".6" y2="1"><stop stopColor="#fff"/><stop offset="1" stopColor="#c6cde5"/></linearGradient>
      <radialGradient id="halo"><stop stopColor="#fdb845" stopOpacity=".18"/><stop offset="1" stopColor="#db9838" stopOpacity="0"/></radialGradient>
      <pattern id="tiles" width="86" height="40" patternUnits="userSpaceOnUse" y="118" x="480">
        <path d="M0 20 43 0 86 20 43 40Z" stroke="#9dadde" strokeOpacity=".23" fill="none"/>
      </pattern>
      <pattern id="dots" width="24" height="24" patternUnits="userSpaceOnUse">
        <circle cx="2" cy="2" r="1" fill="#a2abff" opacity=".17"/>
      </pattern>
    </defs>
    <rect x="-400" y="-200" width="1800" height="950" fill="url(#dots)"/>
    <ellipse cx="480" cy="331" rx="485" ry="258" fill="url(#halo)"/>
    <path d="M50 318v24l430 200 430-200v-24Z" fill="#1a213c" stroke="#455c76" strokeWidth="2"/>
    <path d="M51 327l429 200 429-200" fill="none" stroke="#66acff" strokeWidth="3"/>
    <path d="M480 118 910 318 480 518 50 318Z" fill="url(#floor)"/>
    <path d="M480 118 910 318 480 518 50 318Z" fill="url(#tiles)" stroke="#617485" strokeWidth="2"/>
    {[-1,1].map(sign=><g key={sign} transform={`matrix(${sign} .465116 0 1 480 118)`}>
      <path d="M0 0V-110H430V0Z" fill="url(#wall)" stroke="#7886b0" strokeWidth="2"/>
      <path d="M0 -111H430V0" fill="none" stroke="#788e9e" strokeWidth="7"/>
      <path d="M0 -5H426" stroke="#1e2747" strokeWidth="9"/>
      <path d="M0 -9H426" stroke="#96ddff" strokeWidth="2"/>
      <WindowPane offset={sign===1?58:205}/>
      {sign===1?<g transform="translate(267 -94)">
        <rect width="122" height="75" rx="4" fill="#1b2441" stroke="#8996c9" strokeWidth="3"/>
        <path d="M10 13h42m-42 6h24" stroke="#afbbe3" strokeWidth="3"/>
        {repeat(8).map(i=><rect key={i} x={11+13*i} y={59-i*4-(i%2)*8} width="8" height={9+i*4+(i%2)*8} fill={i>4?'#6eedce':'#7986fc'}/>)}
        <path d="m12 49 19-11 14 2 16-14 18 2 30-18" stroke="#f5ce8a" strokeWidth="2.6" fill="none"/>
      </g>:<g transform="translate(181 -85) scale(-1 1)">
        <rect width="146" height="58" rx="8" fill="#333d66" stroke="#6673ab" strokeWidth="2"/>
        <path d="M12 39 24 18H35L23 39Zm21 0 12-21h19l-4 8H51l-2 4h8l-4 7h-8l-2 3Z" fill="#c1caff"/>
        <text x="65" y="35" fontSize="16" fontWeight="750" fill="#eef0ff">LeadFlow</text>
      </g>}
    </g>)}
    <g transform="matrix(1 .465 0 1 779 245)">
      <rect width="94" height="48" fill="#232a48" stroke="#9a98be" strokeWidth="4"/>
      {repeat(11).map(i=><rect key={i} x={5+i*7.5} y={13+i%3*4} width="6" height={31-i%3*4} fill={['#ffc893','#b89fe7','#788ecd','#6cc8cd'][i%4]}/>)}
      <path d="M-3 0h100" stroke="#e0be9c" strokeWidth="7"/>
    </g>
    <g transform="matrix(1 -.465 0 1 89 286)">
      <rect y="-38" width="81" height="46" fill="#313959" stroke="#7880ad" strokeWidth="3"/>
      <path d="M0 -15H81M40 -38V8" stroke="#7880ad" strokeWidth="2"/>
      <path d="M-3 -39h88" stroke="#e1be9c" strokeWidth="7"/>
      <path d="M14 -27h10m31 0h10M14 -4h10m31 0h10" stroke="#bfc9ef" strokeWidth="3"/>
    </g>
    <Plant x={147} y={219} size={.65}/><Plant x={100} y={319}/><Plant x={851} y={323}/>
    <Plant x={576} y={197} size={.82}/><Plant x={386} y={196} size={.76}/>
    <path d="M480 268 567 308 480 349 393 308Z" fill="#242d51" stroke="#7581b9" strokeWidth="2"/>
    <path d="m452 317 16-21h15l-16 21zm24 0 16-21h27l-6 8h-13l-3 4h11l-5 7h-11l-2 2Z" fill="#7d88cc"/>
    <Plant x={480} y={493} size={.84}/>
  </>
})

function Station({role,busy,chosen,onPick}:{role:typeof roles[number];busy:boolean;chosen:boolean;onPick:()=>void}) {
  const flip=role.x>480?-1:1
  return <g transform={`translate(${role.x} ${role.y})`} onClick={onPick}
    className={`lf-station${busy?' working':''}${chosen?' selected':''}`} style={{'--station':role.color} as CSSProperties}>
    <g transform={`scale(${flip} 1)`}>
      <path d="M-97 0 -4 -44 99 4 6 48Z" fill="#222b49" opacity=".8" stroke={role.color} strokeWidth={chosen||busy?3:1}/>
      <path d="M-89 0 -4 -40 90 4 6 44Z" fill={role.color} opacity={chosen?.24:.09}/>
      <ellipse cx="-24" cy="-5" rx="35" ry="13" fill="#111730" opacity=".6"/>
      <path d="M-30 -27V-9m-20 5 20-6 18 8m-18-8 6 13" stroke="#10162b" strokeWidth="6" strokeLinecap="round"/>
      <rect x="-65" y="-56" width="52" height="43" rx="16" fill="#222840" stroke="#909dc5" strokeWidth="2"/>
      <rect x="-49" y="-49" width="40" height="35" rx="13" fill={role.color}/>
      <path d="M-36 -43v12l8 5 8-5v-12" fill="#323955"/>
      <g className="bot-head">
        <path d="M-35 -73v-15" stroke="#d8def6" strokeWidth="3"/>
        <circle cx="-35" cy="-88" r="4" fill={role.color}/>
        <rect x="-58" y="-81" width="57" height="42" rx="18" fill="url(#shell)" stroke="#222b46" strokeWidth="2"/>
        <rect x="-45" y="-74" width="44" height="28" rx="12" fill="#121b33"/>
        <rect x="-61" y="-69" width="11" height="18" rx="5" fill={role.color} stroke="#333957" strokeWidth="2"/>
        <path className="bot-eyes" d="M-31 -64v7m17-7v7" stroke={role.color} strokeLinecap="round" strokeWidth="5"/>
        <path d="M-41 -38h24" stroke="#8d99c2" strokeWidth="3"/>
      </g>
      <path d="M-34 0v24l10 5V3M55 -28V2l9 5v-33M28 28v25l10 5V27" fill="#1c223f" stroke="#8791b5" strokeWidth="2"/>
      <path d="M-44 -10v8l76 36 60-28v-8Z" fill="#686789"/>
      <path d="M-44 -10 16 -38 92 -2 32 26Z" fill="#d3c2b2" stroke="#f2deca" strokeWidth="2"/>
      <path d="m-28 -8 39-18 50 23-38 18Z" fill="#474d69"/>
      <path d="m-18 -10 22-10 28 13-22 10Z" fill="#1c2642" stroke="#a8b4d9"/>
      <path d="m-10 -10 18-7m-11 11 18-8M4 -3l18-8" stroke={role.color} strokeDasharray="3 1" strokeWidth="2"/>
      <g className="bot-hands">
        <path d="M-44 -31q-2 17 22 18M-15 -31q1 9 16 10" stroke="#eaeaf5" strokeWidth="10" strokeLinecap="round" fill="none"/>
        <path d="m-25 -13 9 3M-2 -21l6 3" stroke={role.color} strokeWidth="7" strokeLinecap="round"/>
      </g>
      <path d="M30 -12l17 8 14-7-16-8Z" fill="#242c4a"/>
      <path d="M45 -30v19" stroke="#171d34" strokeWidth="6"/>
      <g transform="matrix(1 .465 0 1 16 -72)">
        <rect width="58" height="40" rx="4" fill="#131931" stroke="#98a2ca" strokeWidth="2.5"/>
        <rect x="4" y="4" width="50" height="32" fill={role.color} opacity={busy?.3:.12}/>
        <path d="M8 10h16m-16 5h27" stroke="#cbd5fa" strokeWidth="2"/>
        {role.id==='studio'?<path d="M17 19l-6 5 6 5m19-10 6 5-6 5m-8-10-4 11" stroke={role.color} strokeWidth="2" fill="none"/>:
        <path className="bot-graph" d="m8 31 8-7 6 3 9-7 9 4 10-11" stroke={role.color} strokeWidth="2.5" fill="none"/>}
      </g>
      <path d="M44 7h13v10q-6 5-13 0Z" fill={role.color}/><ellipse cx="50.5" cy="7" rx="6.5" ry="3" fill="#332f45" stroke="#f0e7ec"/>
    </g>
  </g>
}

export const OfficeScene = memo(function OfficeScene({busy,attention,selected,pick}:{busy:string;attention:string;selected?:Role;pick:(id:Role)=>void}) {
  return <div className="lf-map">
    <svg viewBox="0 0 960 560" aria-hidden="true">
      <Room/>
      {roles.map(role=><Station key={role.id} role={role} busy={busy.includes(role.id)} chosen={selected===role.id} onPick={()=>pick(role.id)}/>)}
    </svg>
    {roles.map(r=><button key={r.id} type="button" className="station-tag" aria-pressed={selected===r.id} onClick={()=>pick(r.id)}
      style={{left:r.x/9.6+'%',top:(r.y-98)/5.6+'%','--station':r.color} as CSSProperties}>
      <i className={"led "+(busy.includes(r.id)?"live":attention.includes(r.id)?"wait":"")}/>{r.name}</button>)}
  </div>
})
