import { useEffect, useRef, useState } from 'react';
import mascot from '../assets/img/ai-hero.webp';
import './VoiceAgent.css';

const agentId = import.meta.env.VITE_LIVEKIT_AGENT_ID;
// The "Talk with PAX" section is hidden for now; the voice button in the corner stays.
const SHOW_INTRO = false;
const PAX_BUTTON = '/brand/pax-button.webp'; // 192px crop of src/assets/img/pax-face.png

const POPUP_CSS = `
button[aria-expanded] > div > img{width:calc(100% - 4px);height:calc(100% - 4px);border-radius:50%;object-fit:cover}
[data-slot=message]{margin:2px 0}
[data-slot=message] [data-slot=bubble]{max-width:84%}
[data-slot=message][data-align=end] [data-slot=bubble]{margin-left:auto}
[data-slot=message] [data-slot=bubble-content]{padding:7px 11px 8px;border-radius:16px;font-size:14px;line-height:1.45;color:#fff;box-shadow:0 1px 1px rgba(0,0,0,.25)}
[data-slot=message][data-align=start] [data-slot=bubble-content]{background:#2a2633;border-top-left-radius:4px}
[data-slot=message][data-align=end] [data-slot=bubble-content]{background:#7c3aed;border-top-right-radius:4px}
[data-slot=message] [data-slot=bubble-content]::before{display:block;margin-bottom:2px;font-size:11px;font-weight:600;letter-spacing:.02em}
[data-slot=message][data-align=start] [data-slot=bubble-content]::before{content:"PAX";color:#c4b5fd}
[data-slot=message][data-align=end] [data-slot=bubble-content]::before{content:"You";color:rgba(255,255,255,.8)}
[data-slot=message] [data-slot=bubble-content] *{color:inherit}
`;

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
    // LiveKit's popup lives in an open shadow root, so its look is changed by adding a
    // style there: the PAX face fills the corner button (LiveKit draws it at 24px), and the
    // transcript reads like a chat, PAX on the left and the visitor on the right.
    // The transcript only exists when chat is turned on for the agent in LiveKit Cloud.
    useEffect(() => {
        if (!agentId) return;
        const opened = new WeakSet();
        let inner;
        const tweak = (root) => {
            if (!root.getElementById('pax-style')) {
                const el = document.createElement('style');
                el.id = 'pax-style';
                el.textContent = POPUP_CSS;
                root.appendChild(el);
            }
            // Show the transcript as soon as a call starts, once per call.
            const t = root.querySelector('button[aria-label="Toggle transcript"]');
            if (t && !opened.has(t)) { opened.add(t); if (t.getAttribute('aria-pressed') !== 'true' && t.dataset.state !== 'on') t.click(); }
        };
        const attach = () => {
            const root = document.getElementById('lk-embed-wrapper')?.shadowRoot;
            if (!root) return false;
            tweak(root);
            inner = new MutationObserver(() => tweak(root));
            inner.observe(root, { childList: true, subtree: true });
            return true;
        };
        if (attach()) return () => inner?.disconnect();
        const outer = new MutationObserver(() => { if (attach()) outer.disconnect(); });
        outer.observe(document.body, { childList: true });
        return () => { outer.disconnect(); inner?.disconnect(); };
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