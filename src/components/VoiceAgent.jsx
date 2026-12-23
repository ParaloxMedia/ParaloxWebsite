import { useEffect, useRef, useState } from 'react';
import mascot from '../assets/img/ai-hero.webp';
import paxFace from '../assets/img/pax-face.png';
import './VoiceAgent.css';

const agentId = import.meta.env.VITE_LIVEKIT_AGENT_ID;

export default function VoiceAgent() {
    const [scriptFailed, setScriptFailed] = useState(false);
    const canvasRef = useRef(null);
    const [avatarReady, setAvatarReady] = useState(false);
    useEffect(() => {
    const canvas = canvasRef.current;
    if (!agentId || !canvas) return;
    let cancelled = false;
    let dispose;
    import('../three/bots.js').then(({ mountBots }) => {
    if (cancelled) return null;
    return mountBots({ over: canvas, solo: true, still: window.matchMedia('(prefers-reduced-motion: reduce)').matches });
    }).then((stop) => {
    if (!stop) return;
    if (cancelled) stop();
    else { dispose = stop; setAvatarReady(true); }
    }).catch(() => {});
    return () => { cancelled = true; dispose?.(); };
    }, []);
    useEffect(() => {
        if (!agentId || document.getElementById('paralox-voice-widget')) return;
        const script = document.createElement('script');
        script.id = 'paralox-voice-widget';
        script.src = 'https://cloud.livekit.io/embed-popup.js';
        script.dataset.lkAgent = agentId;
        script.dataset.lkColor = '#7c3aed';
        if (window.location.protocol === 'https:') script.dataset.lkLogo = new URL(paxFace, window.location.origin).href;
        script.onerror = () => setScriptFailed(true);
        document.body.appendChild(script);
    }, []);
    if (!agentId) return null;
    return (
        <section className="voice-intro" aria-labelledby="voice-intro-title">
        <div className="voice-intro-copy">
        <p className="voice-intro-kicker">VOICE AGENT</p>
        <h2 id="voice-intro-title">Talk with PAX</h2>
        <p>Ask our voice agent about your goals and the services that can help.</p>
        <p>{scriptFailed ? 'The voice agent is not available today.' : 'Use the voice icon in the corner to start a conversation.'}</p>
        <p>Audio is sent to LiveKit. Conversation details may be saved for follow-up. If voice is unavailable, you can contact our team instead.</p>
        <a href="/contact">Request a team consultation</a>
        </div>
        <div className={avatarReady ? 'voice-intro-portrait has-avatar' : 'voice-intro-portrait'} aria-hidden="true"><img src={mascot} alt="" style={{ visibility: avatarReady ? 'hidden' : 'visible' }} /><canvas ref={canvasRef} /></div>
        </section>
    );
}