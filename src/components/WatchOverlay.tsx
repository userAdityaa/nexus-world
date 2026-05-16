import { useState, useEffect, useRef, useCallback } from 'react';
import type { Socket } from 'socket.io-client';

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

export interface TvState {
  videoId: string;
  playing: boolean;
  startedAt: number;
  seekTime: number;
  hostSocketId: string;
}

interface WatchOverlayProps {
  active: boolean;
  onClose: () => void;
  onInputFocus: () => void;
  onInputBlur: () => void;
  tvState: TvState;
  mySocketId: string | undefined;
  onTvUpdate: (partial: Partial<TvState>) => void;
  onHostClaim: () => void;
  socketRef: React.MutableRefObject<Socket | null>;
}

interface SearchResult {
  videoId: string;
  title: string;
  channel: string;
  thumbnail: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function extractYouTubeId(input: string): string | null {
  const s = input.trim();
  // Direct 11-char video ID
  if (/^[a-zA-Z0-9_-]{11}$/.test(s)) return s;
  // youtu.be/ID
  const short = s.match(/youtu\.be\/([a-zA-Z0-9_-]{11})/);
  if (short?.[1]) return short[1];
  // youtube.com/watch?v=ID
  const watch = s.match(/[?&]v=([a-zA-Z0-9_-]{11})/);
  if (watch?.[1]) return watch[1];
  // youtube.com/embed/ID or /v/ID or /shorts/ID
  const embed = s.match(/\/(?:embed|v|shorts)\/([a-zA-Z0-9_-]{11})/);
  if (embed?.[1]) return embed[1];
  return null;
}

async function searchYouTube(query: string): Promise<SearchResult[]> {
  const res = await fetch(`/music-search?q=${encodeURIComponent(query)}`, {
    signal: AbortSignal.timeout(28000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  if (!Array.isArray(data)) return [];
  return data as SearchResult[];
}

// ─────────────────────────────────────────────────────────────────────────────
// Injected CSS
// ─────────────────────────────────────────────────────────────────────────────

const WATCH_CSS = `
@import url('https://fonts.googleapis.com/css2?family=Press+Start+2P&display=swap');

.watch-overlay-anim {
  animation: watch-slide-in 0.15s steps(4) forwards;
}
@keyframes watch-slide-in {
  from { transform: scale(0.96) translateY(-8px); opacity: 0; }
  to   { transform: scale(1)    translateY(0);    opacity: 1; }
}

.watch-crt::before {
  content: '';
  position: absolute;
  inset: 0;
  background: repeating-linear-gradient(
    0deg,
    transparent, transparent 2px,
    rgba(0,0,0,0.06) 2px, rgba(0,0,0,0.06) 4px
  );
  pointer-events: none;
  z-index: 1;
  border-radius: inherit;
}

.watch-crt::after {
  content: '';
  position: absolute;
  inset: 0;
  background: radial-gradient(ellipse at center, transparent 55%, rgba(0,0,0,0.45) 100%);
  pointer-events: none;
  z-index: 2;
  border-radius: inherit;
}

.w-pixel-btn {
  font-family: 'Press Start 2P', monospace;
  cursor: pointer;
  border: 2px solid;
  letter-spacing: 0.5px;
  transition: none;
  image-rendering: pixelated;
  position: relative;
}
.w-pixel-btn:active { transform: translate(1px,1px); }

.w-btn-teal {
  background: #06b6d4;
  color: #020f14;
  border-color: #67e8f9 #0e7490 #0e7490 #67e8f9;
  box-shadow: 3px 3px 0 #083344;
  font-size: 8px;
  padding: 5px 10px;
}
.w-btn-teal:hover { background: #22d3ee; }
.w-btn-teal:active { box-shadow: 0 0 0; }

.w-btn-red {
  background: #ef4444;
  color: #fff;
  border-color: #fca5a5 #7f1d1d #7f1d1d #fca5a5;
  box-shadow: 3px 3px 0 #450a0a;
  font-size: 8px;
  padding: 5px 9px;
}
.w-btn-red:hover { background: #f87171; }

.w-btn-ghost {
  background: #0a1a25;
  color: #06b6d4;
  border-color: #06b6d444 #0e4a5e #0e4a5e #06b6d444;
  box-shadow: 2px 2px 0 #030c14;
  font-size: 8px;
  padding: 5px 9px;
}
.w-btn-ghost:hover { background: #0f2635; color: #67e8f9; }

.w-btn-netflix {
  background: #e50914;
  color: #fff;
  border-color: #ff6b6b #8b0000 #8b0000 #ff6b6b;
  box-shadow: 3px 3px 0 #4a0000;
  font-size: 8px;
  padding: 7px 16px;
  letter-spacing: 1px;
}
.w-btn-netflix:hover { background: #ff1a27; }

.w-pixel-input {
  font-family: 'Press Start 2P', monospace;
  font-size: 8px;
  background: #030c14;
  color: #67e8f9;
  border: 2px solid #0e7490;
  padding: 7px 8px;
  outline: none;
  caret-color: #06b6d4;
  box-shadow: inset 0 0 8px rgba(6,182,212,0.07), 3px 3px 0 #020810;
  letter-spacing: 0.3px;
}
.w-pixel-input:focus {
  border-color: #06b6d4;
  box-shadow: inset 0 0 10px rgba(6,182,212,0.12), 0 0 12px rgba(6,182,212,0.25), 3px 3px 0 #020810;
}
.w-pixel-input::placeholder { color: #0e4a5e; opacity: 1; }

.w-result-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 8px 10px;
  border-bottom: 1px solid #0c2635;
  cursor: pointer;
  transition: none;
}
.w-result-row:hover { background: rgba(6,182,212,0.08); }
.w-result-row.active { background: rgba(6,182,212,0.15); border-left: 2px solid #06b6d4; }

.w-scrollbar::-webkit-scrollbar { width: 6px; }
.w-scrollbar::-webkit-scrollbar-track { background: #030c14; }
.w-scrollbar::-webkit-scrollbar-thumb { background: #0e7490; }

@keyframes w-spin {
  to { transform: rotate(360deg); }
}
.w-spinner {
  width: 12px; height: 12px;
  border: 2px solid #0e4a5e;
  border-top-color: #06b6d4;
  animation: w-spin 0.6s linear infinite;
}

@keyframes tv-signal {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.85; }
}
.tv-signal { animation: tv-signal 3s ease-in-out infinite; }

@keyframes w-glow-pulse {
  0%, 100% { box-shadow: 0 0 16px rgba(6,182,212,0.4), 0 0 32px rgba(6,182,212,0.15), 6px 6px 0 #083344; }
  50% { box-shadow: 0 0 24px rgba(6,182,212,0.6), 0 0 48px rgba(6,182,212,0.25), 6px 6px 0 #083344; }
}
.watch-panel { animation: w-glow-pulse 4s ease-in-out infinite; }

@keyframes scanline-move {
  from { transform: translateY(-100%); }
  to   { transform: translateY(100%); }
}
.w-scanline {
  position: absolute;
  left: 0; right: 0; height: 60px;
  background: linear-gradient(transparent, rgba(6,182,212,0.04), transparent);
  animation: scanline-move 4s linear infinite;
  pointer-events: none;
  z-index: 5;
}
`;

let watchStylesInjected = false;
function injectWatchStyles() {
  if (watchStylesInjected) return;
  watchStylesInjected = true;
  const el = document.createElement('style');
  el.id = 'watch-overlay-styles';
  el.textContent = WATCH_CSS;
  document.head.appendChild(el);
}

// ─────────────────────────────────────────────────────────────────────────────
// Component
// ─────────────────────────────────────────────────────────────────────────────

export function WatchOverlay({
  active,
  onClose,
  onInputFocus,
  onInputBlur,
  tvState,
  mySocketId,
  onTvUpdate,
  onHostClaim,
  socketRef,
}: WatchOverlayProps) {
  const [tab, setTab] = useState<'youtube' | 'screenshare'>('youtube');
  const [urlInput, setUrlInput] = useState('');
  const [urlError, setUrlError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [expanded, setExpanded] = useState(false);
  const searchDebounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── TV Screen Share state ──────────────────────────────────────────────────
  type ShareMode = 'idle' | 'sharing' | 'viewing';
  const [shareMode, setShareMode] = useState<ShareMode>('idle');
  const [tvSharerSocketId, setTvSharerSocketId] = useState<string | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  // Map of viewerSocketId → RTCPeerConnection (broadcaster side)
  const peerConnsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  // Single peer connection (viewer side)
  const viewerPcRef = useRef<RTCPeerConnection | null>(null);

  // canControl: true if I am host, OR if there's no host yet (first mover claims it)
  const noHost = !tvState.hostSocketId;
  const isHost = Boolean(mySocketId && tvState.hostSocketId === mySocketId);
  const canControl = isHost || noHost;
  const hasVideo = Boolean(tvState.videoId);

  useEffect(() => { injectWatchStyles(); }, []);

  // ── TV Screen Share: socket event listeners ─────────────────────────────────
  // Keep a ref mirror of shareMode so socket handlers can read current value
  // without re-registering listeners on every state change
  const shareModeRef = useRef(shareMode);
  shareModeRef.current = shareMode;

  useEffect(() => {
    const socket = socketRef.current;
    if (!socket) return;

    // Someone in room started sharing (ignore our own broadcast)
    const onStart = ({ from }: { from: string }) => {
      // If we are the sharer, ignore our own event echoed back
      if (from === socket.id) return;
      setTvSharerSocketId(from);
      setShareMode('idle'); // show "Watch Live" button
    };
    // Sharer stopped
    const onStop = ({ from }: { from: string }) => {
      // If we were the sharer, our stopSharing() already cleaned up
      if (from === socket.id) return;
      setTvSharerSocketId(null);
      setShareMode('idle');
      // clean up viewer pc
      if (viewerPcRef.current) {
        viewerPcRef.current.close();
        viewerPcRef.current = null;
      }
      if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    };
    // Broadcaster receives: viewer wants to watch
    const onViewerJoined = async ({ from }: { from: string }) => {
      const stream = localStreamRef.current;
      if (!stream) return;
      const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
      peerConnsRef.current.set(from, pc);
      stream.getTracks().forEach(t => pc.addTrack(t, stream));
      pc.onicecandidate = e => {
        if (e.candidate) socket.emit('tv-screenshare-ice', { to: from, candidate: e.candidate });
      };
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      socket.emit('tv-screenshare-offer', { to: from, offer });
    };
    // Viewer receives: broadcaster sent offer
    const onOffer = async ({ from, offer }: { from: string; offer: RTCSessionDescriptionInit }) => {
      const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
      viewerPcRef.current = pc;
      pc.ontrack = e => {
        if (remoteVideoRef.current) remoteVideoRef.current.srcObject = e.streams[0];
      };
      pc.onicecandidate = e => {
        if (e.candidate) socket.emit('tv-screenshare-ice', { to: from, candidate: e.candidate });
      };
      await pc.setRemoteDescription(offer);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      socket.emit('tv-screenshare-answer', { to: from, answer });
      setShareMode('viewing');
    };
    // Broadcaster receives viewer's answer
    const onAnswer = ({ from, answer }: { from: string; answer: RTCSessionDescriptionInit }) => {
      const pc = peerConnsRef.current.get(from);
      if (pc) pc.setRemoteDescription(answer);
    };
    // ICE candidate (both directions)
    const onIce = ({ from, candidate }: { from: string; candidate: RTCIceCandidateInit }) => {
      // Could be for broadcaster or viewer — try both
      const bpc = peerConnsRef.current.get(from);
      if (bpc) bpc.addIceCandidate(candidate).catch(() => {});
      if (viewerPcRef.current) viewerPcRef.current.addIceCandidate(candidate).catch(() => {});
    };
    const onViewerLeft = ({ from }: { from: string }) => {
      const pc = peerConnsRef.current.get(from);
      if (pc) { pc.close(); peerConnsRef.current.delete(from); }
    };

    // Sync response: server tells us who (if anyone) is currently sharing on TV
    const onSyncState = ({ sharerSocketId }: { sharerSocketId: string | null }) => {
      if (sharerSocketId && sharerSocketId !== socket.id) {
        setTvSharerSocketId(sharerSocketId);
      } else if (!sharerSocketId) {
        setTvSharerSocketId(null);
      }
    };

    socket.on('tv-screenshare-start', onStart);
    socket.on('tv-screenshare-stop', onStop);
    socket.on('tv-screenshare-viewer-joined', onViewerJoined);
    socket.on('tv-screenshare-offer', onOffer);
    socket.on('tv-screenshare-answer', onAnswer);
    socket.on('tv-screenshare-ice', onIce);
    socket.on('tv-screenshare-viewer-left', onViewerLeft);
    socket.on('tv-screenshare-state', onSyncState);

    // Request current TV share state so we know if someone is already sharing
    socket.emit('tv-screenshare-sync');

    return () => {
      socket.off('tv-screenshare-start', onStart);
      socket.off('tv-screenshare-stop', onStop);
      socket.off('tv-screenshare-viewer-joined', onViewerJoined);
      socket.off('tv-screenshare-offer', onOffer);
      socket.off('tv-screenshare-answer', onAnswer);
      socket.off('tv-screenshare-ice', onIce);
      socket.off('tv-screenshare-viewer-left', onViewerLeft);
      socket.off('tv-screenshare-state', onSyncState);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [socketRef.current]);

  // ── TV Screen Share: actions ────────────────────────────────────────────────
  const tvShareStartingRef = useRef(false);
  const startSharing = useCallback(async () => {
    const socket = socketRef.current;
    if (!socket || tvShareStartingRef.current) return;
    tvShareStartingRef.current = true;
    try {
      const stream = await (navigator.mediaDevices as any).getDisplayMedia({ video: true, audio: true });
      localStreamRef.current = stream;
      if (localVideoRef.current) localVideoRef.current.srcObject = stream;
      setShareMode('sharing');
      socket.emit('tv-screenshare-start');
      // Stop sharing when user clicks browser "Stop sharing" button
      stream.getVideoTracks()[0].onended = () => stopSharing();
    } catch {
      // user cancelled or permission denied — silently ignore
    } finally {
      tvShareStartingRef.current = false;
    }
  }, [socketRef]);

  const stopSharing = useCallback(() => {
    const socket = socketRef.current;
    if (!socket) return;
    localStreamRef.current?.getTracks().forEach(t => t.stop());
    localStreamRef.current = null;
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    peerConnsRef.current.forEach(pc => pc.close());
    peerConnsRef.current.clear();
    setShareMode('idle');
    socket.emit('tv-screenshare-stop');
  }, [socketRef]);

  const startViewing = useCallback(() => {
    const socket = socketRef.current;
    if (!socket || !tvSharerSocketId) return;
    socket.emit('tv-screenshare-viewer-joined', { to: tvSharerSocketId });
  }, [socketRef, tvSharerSocketId]);

  const stopViewing = useCallback(() => {
    const socket = socketRef.current;
    if (!socket || !tvSharerSocketId) return;
    socket.emit('tv-screenshare-viewer-left', { to: tvSharerSocketId });
    if (viewerPcRef.current) { viewerPcRef.current.close(); viewerPcRef.current = null; }
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    setShareMode('idle');
  }, [socketRef, tvSharerSocketId]);

  // Claim host immediately on open if nobody is host
  useEffect(() => {
    if (active && noHost) onHostClaim();
  }, [active, noHost]);

  // ESC to close
  useEffect(() => {
    if (!active) return;
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') { setExpanded(false); onClose(); } };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [active, onClose]);

  // ── Load video by ID ──
  const loadVideo = useCallback((videoId: string) => {
    // claim host first if needed, then immediately send update
    if (noHost) onHostClaim();
    onTvUpdate({ videoId, playing: true, startedAt: Date.now(), seekTime: 0 });
    setSearchQuery('');
    setSearchResults([]);
    setUrlInput('');
    setUrlError('');
  }, [noHost, onHostClaim, onTvUpdate]);

  // ── URL / ID paste submit ──
  const handleUrlSubmit = useCallback(() => {
    const id = extractYouTubeId(urlInput.trim());
    if (!id) {
      setUrlError('Could not find a YouTube video ID in that URL. Try: youtu.be/xxx or youtube.com/watch?v=xxx');
      return;
    }
    setUrlError('');
    loadVideo(id);
  }, [urlInput, loadVideo]);

  // ── Search ──
  const runSearch = useCallback(async (q: string) => {
    if (!q.trim()) return;
    setSearching(true);
    setSearchError('');
    try {
      const results = await searchYouTube(q.trim());
      setSearchResults(results);
      if (results.length === 0) setSearchError('No results found. Try a different query.');
    } catch {
      setSearchError('Search failed — server may be busy. Try pasting a URL instead.');
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  }, []);

  // debounce search as user types
  const handleSearchChange = (val: string) => {
    setSearchQuery(val);
    if (searchDebounce.current) clearTimeout(searchDebounce.current);
    if (!val.trim()) { setSearchResults([]); setSearchError(''); return; }
    searchDebounce.current = setTimeout(() => runSearch(val), 700);
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') { if (searchDebounce.current) clearTimeout(searchDebounce.current); runSearch(searchQuery); }
  };

  // ── Toggle play ──
  const togglePlay = () => {
    if (!canControl || !hasVideo) return;
    onTvUpdate({ playing: !tvState.playing });
  };

  // ── Stop ──
  const stopVideo = () => {
    if (!canControl) return;
    onTvUpdate({ videoId: '', playing: false, seekTime: 0, startedAt: 0 });
  };

  if (!active) return null;

  const embedSrc = tvState.videoId
    ? `https://www.youtube-nocookie.com/embed/${tvState.videoId}?autoplay=${tvState.playing ? 1 : 0}&rel=0&modestbranding=1&enablejsapi=1`
    : null;

  // Layout: expanded = fullscreen, normal = side-by-side panel
  const panelW = expanded ? '98vw' : 'min(940px, 96vw)';
  const panelH = expanded ? '96vh' : 'min(600px, 92vh)';

  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 50,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: 'rgba(0,0,0,0.88)',
        backdropFilter: 'blur(3px)',
      }}
    >
      <div
        className="watch-overlay-anim watch-crt watch-panel"
        style={{
          width: panelW,
          height: panelH,
          background: 'linear-gradient(135deg, #060f18 0%, #040c14 100%)',
          border: '3px solid #06b6d4',
          boxShadow: '0 0 32px rgba(6,182,212,0.45), 0 0 80px rgba(6,182,212,0.12), 6px 6px 0 #083344',
          display: 'flex',
          flexDirection: 'column',
          position: 'relative',
          overflow: 'hidden',
          fontFamily: '"Press Start 2P", monospace',
          imageRendering: 'pixelated',
          transition: 'width 0.12s steps(4), height 0.12s steps(4)',
        }}
      >
        {/* Scanline sweep */}
        <div className="w-scanline" />

        {/* ── HEADER ── */}
        <div style={{
          background: 'linear-gradient(90deg, #083344, #041d2a, #083344)',
          borderBottom: '3px solid #06b6d4',
          padding: '10px 14px',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          flexShrink: 0, position: 'relative', zIndex: 20,
        }}>
          {/* Left: logo + title */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ fontSize: 20, lineHeight: 1, filter: 'drop-shadow(0 0 6px #06b6d4)' }}>📺</div>
            <div>
              <div style={{ color: '#67e8f9', fontSize: 10, letterSpacing: 2, textShadow: '0 0 8px #06b6d4' }}>
                WATCH ROOM
              </div>
              <div style={{ color: '#0e7490', fontSize: 7, marginTop: 2, letterSpacing: 1 }}>
                CHILLING ROOM
              </div>
            </div>
            {tvState.hostSocketId && (
              <div style={{
                fontSize: 7, color: isHost ? '#22d3ee' : '#64748b',
                border: `1px solid ${isHost ? '#22d3ee' : '#334155'}`,
                padding: '2px 5px', letterSpacing: 0.5,
              }}>
                {isHost ? '★ HOST' : 'VIEWER'}
              </div>
            )}
          </div>

          {/* Center: tabs */}
          <div style={{ display: 'flex', gap: 2 }}>
            <button
              className="w-pixel-btn"
              style={{
                fontSize: 7, padding: '5px 10px',
                background: '#06b6d4',
                color: '#020f14',
                border: `2px solid #06b6d4`,
                boxShadow: '0 0 8px rgba(6,182,212,0.5)',
                letterSpacing: 1,
              }}
            >
              ▶ YOUTUBE
            </button>
          </div>

          {/* Right: expand + close */}
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <button
              className="w-pixel-btn w-btn-ghost"
              onClick={() => setExpanded(e => !e)}
              title={expanded ? 'Shrink' : 'Expand'}
              style={{ fontSize: 10, padding: '4px 8px' }}
            >
              {expanded ? '⊡' : '⊞'}
            </button>
            <button
              className="w-pixel-btn w-btn-red"
              onClick={onClose}
              style={{ fontSize: 8, padding: '5px 9px' }}
            >
              ✕ ESC
            </button>
          </div>
        </div>

        {/* ── BODY ── */}
        <div style={{ flex: 1, display: 'flex', overflow: 'hidden', minHeight: 0, position: 'relative', zIndex: 10 }}>

          {/* ══════════ YOUTUBE TAB ══════════ */}
          {tab === 'youtube' && (
            <>
              {/* Left: video player */}
              <div style={{
                display: 'flex', flexDirection: 'column',
                width: expanded ? '70%' : '56%',
                borderRight: '2px solid #083344',
                background: '#020b12',
                flexShrink: 0,
                transition: 'width 0.12s steps(4)',
              }}>
                {/* Video area */}
                <div style={{ flex: 1, position: 'relative', minHeight: 0 }}>
                  {embedSrc ? (
                    <>
                      <iframe
                        key={tvState.videoId}
                        src={embedSrc}
                        style={{ width: '100%', height: '100%', border: 'none', display: 'block' }}
                        allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
                        allowFullScreen
                      />
                      {/* CRT scanlines over video */}
                      <div style={{
                        position: 'absolute', inset: 0, pointerEvents: 'none',
                        background: 'repeating-linear-gradient(0deg, transparent, transparent 2px, rgba(0,0,0,0.05) 2px, rgba(0,0,0,0.05) 4px)',
                      }} />
                    </>
                  ) : (
                    <div style={{
                      flex: 1, height: '100%', display: 'flex', flexDirection: 'column',
                      alignItems: 'center', justifyContent: 'center', gap: 12,
                    }}>
                      <div style={{ fontSize: 48, opacity: 0.2, filter: 'grayscale(1)' }} className="tv-signal">📺</div>
                      <div style={{ color: '#0e7490', fontSize: 8, letterSpacing: 2 }}>NO SIGNAL</div>
                      <div style={{ color: '#083344', fontSize: 7 }}>Search or paste a URL →</div>
                    </div>
                  )}
                </div>

                {/* Player controls */}
                <div style={{
                  borderTop: '2px solid #083344', background: '#030d18',
                  padding: '7px 12px', display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0,
                }}>
                  {hasVideo && canControl && (
                    <>
                      <button className="w-pixel-btn w-btn-teal" onClick={togglePlay} style={{ fontSize: 8, minWidth: 64 }}>
                        {tvState.playing ? '⏸ PAUSE' : '▶ PLAY'}
                      </button>
                      <button className="w-pixel-btn w-btn-red" onClick={stopVideo}>■ STOP</button>
                    </>
                  )}
                  {hasVideo && !canControl && (
                    <span style={{ color: '#334155', fontSize: 7 }}>Host controls playback</span>
                  )}
                  {!hasVideo && (
                    <span style={{ color: '#083344', fontSize: 7 }}>No video loaded</span>
                  )}
                  {hasVideo && (
                    <div style={{ marginLeft: 'auto', color: '#0e4a5e', fontSize: 6 }}>
                      ID: {tvState.videoId}
                    </div>
                  )}
                </div>
              </div>

              {/* Right: URL paste + search */}
              <div style={{
                flex: 1, display: 'flex', flexDirection: 'column',
                background: '#040e18', overflow: 'hidden', minWidth: 0,
              }}>
                {/* ── URL paste ── */}
                <div style={{
                  padding: '10px 12px 8px',
                  borderBottom: '1px solid #082030',
                  flexShrink: 0,
                }}>
                  <div style={{ color: '#0e7490', fontSize: 7, marginBottom: 6, letterSpacing: 1 }}>
                    PASTE YOUTUBE URL OR VIDEO ID
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input
                      type="text"
                      value={urlInput}
                      onChange={e => { setUrlInput(e.target.value); setUrlError(''); }}
                      onFocus={onInputFocus}
                      onBlur={onInputBlur}
                      onKeyDown={e => e.key === 'Enter' && handleUrlSubmit()}
                      placeholder="youtube.com/watch?v=... or youtu.be/..."
                      disabled={!canControl}
                      className="w-pixel-input"
                      style={{
                        flex: 1, opacity: canControl ? 1 : 0.4,
                        fontSize: 7,
                      }}
                    />
                    <button
                      className="w-pixel-btn w-btn-teal"
                      onClick={handleUrlSubmit}
                      disabled={!canControl || !urlInput.trim()}
                      style={{ opacity: canControl && urlInput.trim() ? 1 : 0.4, flexShrink: 0 }}
                    >
                      LOAD
                    </button>
                  </div>
                  {urlError && (
                    <div style={{ color: '#f87171', fontSize: 7, marginTop: 5, lineHeight: 1.6 }}>
                      ⚠ {urlError}
                    </div>
                  )}
                  {!canControl && tvState.hostSocketId && (
                    <div style={{ color: '#334155', fontSize: 7, marginTop: 4 }}>
                      Only the host can load videos
                    </div>
                  )}
                </div>

                {/* ── Search ── */}
                <div style={{
                  padding: '8px 12px',
                  borderBottom: '1px solid #082030',
                  flexShrink: 0,
                }}>
                  <div style={{ color: '#0e7490', fontSize: 7, marginBottom: 6, letterSpacing: 1 }}>
                    SEARCH YOUTUBE
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={e => handleSearchChange(e.target.value)}
                      onFocus={onInputFocus}
                      onBlur={onInputBlur}
                      onKeyDown={handleSearchKeyDown}
                      placeholder="Search videos..."
                      className="w-pixel-input"
                      style={{ flex: 1, fontSize: 7 }}
                    />
                    <button
                      className="w-pixel-btn w-btn-teal"
                      onClick={() => { if (searchDebounce.current) clearTimeout(searchDebounce.current); runSearch(searchQuery); }}
                      disabled={searching || !searchQuery.trim()}
                      style={{ opacity: searchQuery.trim() ? 1 : 0.4, flexShrink: 0 }}
                    >
                      {searching ? (
                        <div className="w-spinner" style={{ display: 'inline-block' }} />
                      ) : '🔍'}
                    </button>
                  </div>
                  {searchError && !searching && (
                    <div style={{ color: '#f87171', fontSize: 7, marginTop: 5, lineHeight: 1.6 }}>
                      ⚠ {searchError}
                    </div>
                  )}
                  {searching && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6, color: '#0e7490', fontSize: 7 }}>
                      <div className="w-spinner" />
                      SEARCHING...
                    </div>
                  )}
                </div>

                {/* ── Results list ── */}
                <div className="w-scrollbar" style={{ flex: 1, overflowY: 'auto', minHeight: 0 }}>
                  {searchResults.length === 0 && !searching && !searchError && (
                    <div style={{
                      display: 'flex', flexDirection: 'column', alignItems: 'center',
                      justifyContent: 'center', height: 120, gap: 8,
                    }}>
                      <div style={{ fontSize: 24, opacity: 0.2 }}>🔍</div>
                      <div style={{ color: '#083344', fontSize: 7 }}>Type above to search</div>
                    </div>
                  )}
                  {searchResults.map(r => (
                    <button
                      key={r.videoId}
                      className={`w-result-row${tvState.videoId === r.videoId ? ' active' : ''}`}
                      onClick={() => canControl && loadVideo(r.videoId)}
                      disabled={!canControl}
                      style={{
                        width: '100%', background: 'none', border: 'none',
                        textAlign: 'left', cursor: canControl ? 'pointer' : 'default',
                        opacity: canControl ? 1 : 0.6,
                      }}
                    >
                      <img
                        src={r.thumbnail}
                        alt=""
                        style={{
                          width: 60, height: 44, objectFit: 'cover', flexShrink: 0,
                          border: `1px solid ${tvState.videoId === r.videoId ? '#06b6d4' : '#0e2a35'}`,
                        }}
                        onError={e => { (e.target as HTMLImageElement).style.display = 'none'; }}
                      />
                      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <div style={{
                          color: tvState.videoId === r.videoId ? '#67e8f9' : '#b0e0ea',
                          fontSize: 7, lineHeight: 1.4,
                          overflow: 'hidden', display: '-webkit-box',
                          WebkitLineClamp: 2, WebkitBoxOrient: 'vertical',
                        }}>
                          {r.title}
                        </div>
                        <div style={{ color: '#0e7490', fontSize: 6 }}>{r.channel}</div>
                      </div>
                      {tvState.videoId === r.videoId && (
                        <div style={{ color: '#22d3ee', fontSize: 10, flexShrink: 0 }}>▶</div>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* ══════════ SCREEN SHARE TAB (removed) ══════════ */}
          {false && (
            <div style={{
              flex: 1, display: 'flex', flexDirection: 'column',
              alignItems: 'center', justifyContent: 'center',
              padding: 24, gap: 20, overflowY: 'auto',
            }}>

              {/* ── SHARING MODE: broadcaster preview ── */}
              {shareMode === 'sharing' && (
                <div style={{ width: '100%', maxWidth: 520, display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div style={{ color: '#06b6d4', fontSize: 8, letterSpacing: 1, textAlign: 'center' }}>
                    🟢 BROADCASTING — others can click "WATCH LIVE"
                  </div>
                  <video
                    ref={localVideoRef}
                    autoPlay
                    muted
                    playsInline
                    style={{
                      width: '100%', borderRadius: 2,
                      border: '2px solid #06b6d4',
                      background: '#000',
                      boxShadow: '0 0 16px rgba(6,182,212,0.4)',
                    }}
                  />
                  <button
                    onClick={stopSharing}
                    className="w-pixel-btn"
                    style={{
                      background: '#7f1d1d', color: '#fca5a5',
                      border: '2px solid #ef4444', fontSize: 8,
                      padding: '8px 20px', alignSelf: 'center', letterSpacing: 1,
                    }}
                  >
                    ⏹ STOP SHARING
                  </button>
                </div>
              )}

              {/* ── VIEWING MODE: remote stream ── */}
              {shareMode === 'viewing' && (
                <div style={{ width: '100%', maxWidth: 520, display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div style={{ color: '#06b6d4', fontSize: 8, letterSpacing: 1, textAlign: 'center' }}>
                    👁 WATCHING LIVE STREAM
                  </div>
                  <video
                    ref={remoteVideoRef}
                    autoPlay
                    playsInline
                    style={{
                      width: '100%', borderRadius: 2,
                      border: '2px solid #06b6d4',
                      background: '#000',
                      boxShadow: '0 0 16px rgba(6,182,212,0.3)',
                    }}
                  />
                  <button
                    onClick={stopViewing}
                    className="w-pixel-btn"
                    style={{
                      background: '#041420', color: '#06b6d4',
                      border: '2px solid #06b6d4', fontSize: 8,
                      padding: '8px 20px', alignSelf: 'center', letterSpacing: 1,
                    }}
                  >
                    ✕ STOP WATCHING
                  </button>
                </div>
              )}

              {/* ── IDLE MODE ── */}
              {shareMode === 'idle' && (
                <>
                  <div style={{ fontSize: 44, lineHeight: 1, filter: 'drop-shadow(0 0 12px rgba(6,182,212,0.5))' }}>🖥</div>

                  {/* Someone is sharing — show Watch Live */}
                  {tvSharerSocketId && tvSharerSocketId !== mySocketId && (
                    <div style={{
                      border: '2px solid #083344', background: '#020c14',
                      padding: 16, maxWidth: 460, width: '100%',
                      display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12,
                    }}>
                      <div style={{ color: '#06b6d4', fontSize: 8, letterSpacing: 1 }}>📡 LIVE STREAM ACTIVE</div>
                      <div style={{ color: '#64748b', fontSize: 7, textAlign: 'center' }}>
                        Someone is sharing their screen. Click below to watch.
                      </div>
                      <button
                        onClick={startViewing}
                        className="w-pixel-btn w-btn-teal"
                        style={{ fontSize: 8, padding: '8px 24px', letterSpacing: 1 }}
                      >
                        ▶ WATCH LIVE
                      </button>
                    </div>
                  )}

                  {/* No one sharing — show Start Sharing */}
                  {!tvSharerSocketId && (
                    <div style={{
                      border: '2px solid #083344', background: '#020c14',
                      padding: 16, maxWidth: 460, width: '100%',
                      display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12,
                    }}>
                      <div style={{ color: '#06b6d4', fontSize: 8, letterSpacing: 1 }}>SHARE YOUR SCREEN</div>
                      <div style={{ color: '#64748b', fontSize: 7, lineHeight: 1.9, textAlign: 'center' }}>
                        Stream Netflix, Disney+, Twitch, or anything else to everyone in the room via WebRTC.
                      </div>
                      <button
                        onClick={startSharing}
                        className="w-pixel-btn w-btn-teal"
                        style={{ fontSize: 8, padding: '8px 24px', letterSpacing: 1 }}
                      >
                        🖥 START SHARING
                      </button>
                    </div>
                  )}

                  {/* How it works */}
                  <div style={{
                    border: '2px solid #083344', background: '#020c14',
                    padding: 14, maxWidth: 460, width: '100%',
                  }}>
                    <div style={{ color: '#0e7490', fontSize: 7, marginBottom: 10, letterSpacing: 1 }}>
                      HOW IT WORKS
                    </div>
                    <div style={{ color: '#475569', fontSize: 7, lineHeight: 1.9 }}>
                      1. Sharer clicks "START SHARING" and picks a tab/window<br />
                      2. Others see a "WATCH LIVE" button and click to connect<br />
                      3. Live peer-to-peer stream via WebRTC — works with any site<br />
                      4. Click "STOP SHARING" to end the broadcast
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* ── FOOTER ── */}
        <div style={{
          borderTop: '2px solid #082030', background: '#020810',
          padding: '6px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          flexShrink: 0, position: 'relative', zIndex: 20,
        }}>
          <div style={{ color: '#083344', fontSize: 6, letterSpacing: 1 }}>
            {canControl
              ? '★ YOU ARE HOST — you control playback for everyone'
              : tvState.hostSocketId
                ? `VIEWER — ${tvState.hostSocketId.slice(0, 8)}... is host`
                : 'CLAIMING HOST...'}
          </div>
          <div style={{ color: '#083344', fontSize: 6, letterSpacing: 1 }}>
            [ESC] CLOSE · [⊞] EXPAND
          </div>
        </div>
      </div>
    </div>
  );
}
