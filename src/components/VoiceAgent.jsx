import { useEffect, useRef, useState } from 'react';
import mascot from '../assets/img/ai-hero.webp';
import './VoiceAgent.css';

const agentId = import.meta.env.VITE_LIVEKIT_AGENT_ID;
// The "Talk with PAX" section is hidden for now; the voice button in the corner stays.
const SHOW_INTRO = false;
const PAX_BUTTON = '/brand/pax-button.webp'; // 192px crop of src/assets/img/pax-face.png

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
        script.dataset.lkLogo = new URL(PAX_BUTTON, window.location.origin).href;
        script.onerror = () => setScriptFailed(true);
        document.body.appendChild(script);
    }, []);
    // LiveKit draws the logo at 24px inside its 48px button. Its button lives in an open
    // shadow root, so add a style there that makes the PAX face fill the circle.
    useEffect(() => {
        if (!agentId) return;
        const style = () => {
            const root = document.getElementById('lk-embed-wrapper')?.shadowRoot;
            if (!root) return false;
            if (!root.getElementById('pax-button-style')) {
                const el = document.createElement('style');
                el.id = 'pax-button-style';
                el.textContent = 'button[aria-expanded] > div > img{width:calc(100% - 4px);height:calc(100% - 4px);border-radius:50%;object-fit:cover}';
                root.appendChild(el);
            }
            return true;
        };
        if (style()) return;
        const obs = new MutationObserver(() => { if (style()) obs.disconnect(); });
        obs.observe(document.body, { childList: true });
        return () => obs.disconnect();
    }, []);
    if (!agentId || !SHOW_INTRO) return null;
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