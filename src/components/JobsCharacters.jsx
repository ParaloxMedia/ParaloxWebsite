import { useEffect, useRef, useState } from 'react';
import '../styles/jobs2027-characters.css';

function CharacterFallback() {
  return <svg viewBox="0 0 600 370" aria-hidden="true" className="j27-character-fallback">
    <ellipse cx="300" cy="310" rx="235" ry="37" fill="#d9cbe9" />
    <g transform="translate(132 75)"><rect x="10" y="100" width="97" height="110" rx="38" fill="#a282c9" /><rect x="22" y="190" width="28" height="55" rx="14" fill="#463850" /><rect x="69" y="190" width="28" height="55" rx="14" fill="#463850" /><circle cx="59" cy="66" r="44" fill="#b88158" /><path d="M17 57Q10 3 62 18Q110 4 103 60Q62 40 17 57" fill="#33283e" /><circle cx="45" cy="67" r="4" fill="#33283e" /><circle cx="75" cy="67" r="4" fill="#33283e" /><path d="M48 84Q60 95 73 84" fill="none" stroke="#78434d" strokeWidth="3" /><rect x="-10" y="113" width="23" height="74" rx="11" fill="#a282c9" transform="rotate(25 0 120)" /></g>
    <g transform="translate(374 65)"><rect x="16" y="24" width="92" height="127" rx="44" fill="#33283e" /><rect x="10" y="110" width="100" height="112" rx="38" fill="#88b7a1" /><rect x="25" y="200" width="27" height="55" rx="12" fill="#463850" /><rect x="71" y="200" width="27" height="55" rx="12" fill="#463850" /><circle cx="61" cy="75" r="39" fill="#d09a72" /><path d="M25 65Q30 14 67 30Q105 33 99 62" fill="#33283e" /><circle cx="49" cy="76" r="4" fill="#33283e" /><circle cx="77" cy="76" r="4" fill="#33283e" /><path d="M50 91Q62 101 76 91" fill="none" stroke="#78434d" strokeWidth="3" /></g>
    <rect x="291" y="229" width="20" height="84" rx="8" fill="#806493" /><ellipse cx="300" cy="229" rx="113" ry="29" fill="#bba0d8" /><rect x="250" y="170" width="93" height="61" rx="7" fill="#493552" /><rect x="257" y="177" width="79" height="45" rx="3" fill="#d3f0e2" /><path d="M270 190h43m-43 12h29" stroke="#9c7abd" strokeWidth="5" strokeLinecap="round" />
    <g transform="translate(265 35)"><rect width="75" height="63" rx="27" fill="#b99ed9" /><rect x="10" y="20" width="55" height="26" rx="12" fill="#3a2a50" /><circle cx="27" cy="32" r="5" fill="#c9f0dc" /><circle cx="49" cy="32" r="5" fill="#c9f0dc" /><path d="M38 0v-13" stroke="#9c7abd" strokeWidth="5" /><circle cx="38" cy="-15" r="6" fill="#e8bf8b" /></g>
  </svg>;
}

export default function JobsCharacters({ variant='work', compact=false, label='Original 3D characters collaborating with a friendly AI assistant' }) {
  const host=useRef(null),canvas=useRef(null),controller=useRef(null),stopMotion=useRef(false);
  const [ready,setReady]=useState(false),[failed,setFailed]=useState(false),[paused,setPaused]=useState(false),[reduced,setReduced]=useState(false);
  useEffect(()=>{const media=window.matchMedia('(prefers-reduced-motion: reduce)');const update=()=>setReduced(media.matches);update();media.addEventListener('change',update);return()=>media.removeEventListener('change',update);},[]);
  useEffect(()=>{stopMotion.current=paused||reduced;controller.current?.setPaused(stopMotion.current);},[paused,reduced]);
  useEffect(()=>{
    let cancelled=false,started=false;
    const fail=()=>{if(cancelled)return;controller.current?.dispose();controller.current=null;setFailed(true);setReady(false);};
    const observer=new IntersectionObserver(async entries=>{
      if(started||!entries.some(e=>e.isIntersecting))return;
      started=true;observer.disconnect();
      try{
        const {mountCareerWorld}=await import('../three/jobsCharacters');
        if(cancelled)return;
        controller.current=mountCareerWorld({canvas:canvas.current,host:host.current,variant,onFailure:fail});
        controller.current.setPaused(stopMotion.current);setReady(true);
      }catch{fail();}
    },{rootMargin:'150px'});
    observer.observe(host.current);
    return()=>{cancelled=true;observer.disconnect();controller.current?.dispose();controller.current=null;};
  },[variant]);
  return <div className={`j27-characters ${compact?'is-compact':''} ${ready?'is-ready':''}`}>
    <div className="j27-character-stage" ref={host} role="img" aria-label={label}>
      <CharacterFallback /><canvas ref={canvas} aria-hidden="true" />
    </div>
    <div className="j27-character-controls"><span>{failed?'Illustrated scene':reduced?'Still scene':'YOUR HUMAN + AI TEAM'}</span>{ready&&!reduced&&<button type="button" onClick={()=>setPaused(p=>!p)} aria-pressed={paused}>{paused?'Play animation':'Pause animation'}</button>}</div>
  </div>;
}
