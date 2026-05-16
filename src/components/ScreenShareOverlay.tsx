import { useEffect, useRef, useState, useCallback } from 'react';
import type { Socket } from 'socket.io-client';
import type { ScreenShareInfo } from '../hooks/useSocket';

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

interface ScreenShareOverlayProps {
  open: boolean;
  screenIndex: number;
  screenShares: ScreenShareInfo[];
  socketRef: React.MutableRefObject<Socket | null>;
  mySocketId: string | undefined;
  onClose: () => void;
  onScreenShareStart: (screenIndex: number) => void;
  onScreenShareStop: (screenIndex: number) => void;
  onScreenShareViewRequest: (screenIndex: number) => void;
  onScreenShareViewLeave: (screenIndex: number, sharerSocketId: string) => void;
  sendOffer: (to: string, offer: RTCSessionDescriptionInit, screenIndex: number) => void;
  sendAnswer: (to: string, answer: RTCSessionDescriptionInit, screenIndex: number) => void;
  sendIce: (to: string, candidate: RTCIceCandidateInit, screenIndex: number) => void;
}

// ─────────────────────────────────────────────────────────────────────────────
// Pixel styles (injected once)
// ─────────────────────────────────────────────────────────────────────────────

const SCREEN_STYLES = `
@import url('https://fonts.googleapis.com/css2?family=Press+Start+2P&display=swap');
@keyframes screen-flicker {
  0%, 97%, 100% { opacity: 1; }
  98% { opacity: 0.93; }
}
@keyframes scan-sweep {
  0% { transform: translateY(-100%); }
  100% { transform: translateY(100%); }
}
@keyframes spin {
  to { transform: rotate(360deg); }
}
.screen-panel { animation: screen-flicker 6s infinite; }
`;

function injectScreenStyles() {
  if (document.getElementById('screen-share-styles')) return;
  const s = document.createElement('style');
  s.id = 'screen-share-styles';
  s.textContent = SCREEN_STYLES;
  document.head.appendChild(s);
}

// ─────────────────────────────────────────────────────────────────────────────
// Broadcaster view — captures screen and sends via WebRTC to each viewer
// ─────────────────────────────────────────────────────────────────────────────

function BroadcasterView({
  screenIndex,
  socketRef,
  onStop,
  sendOffer,
  sendIce,
}: {
  screenIndex: number;
  socketRef: React.MutableRefObject<Socket | null>;
  onStop: () => void;
  sendOffer: (to: string, offer: RTCSessionDescriptionInit, idx: number) => void;
  sendIce: (to: string, candidate: RTCIceCandidateInit, idx: number) => void;
}) {
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const startedRef = useRef(false);
  const [error, setError] = useState('');
  const [viewers, setViewers] = useState(0);

  // Start capture (guarded against double-invocation from React strict mode)
  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    let active = true;
    (async () => {
      try {
        const stream = await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: 15 },
          audio: false,
        });
        if (!active) { stream.getTracks().forEach(t => t.stop()); return; }
        streamRef.current = stream;
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
        }
        stream.getVideoTracks()[0]?.addEventListener('ended', () => { onStop(); });
      } catch (err: any) {
        setError(err?.message || 'Screen capture failed');
      }
    })();

    return () => {
      active = false;
      streamRef.current?.getTracks().forEach(t => t.stop());
      peersRef.current.forEach(pc => pc.close());
      peersRef.current.clear();
    };
  }, []);

  // Socket event: viewer wants to connect
  useEffect(() => {
    const socket = socketRef.current;
    if (!socket) return;

    const handleViewerJoined = async ({ viewerSocketId, screenIndex: si }: { viewerSocketId: string; screenIndex: number }) => {
      if (si !== screenIndex) return;
      if (!streamRef.current) return;
      const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
      peersRef.current.set(viewerSocketId, pc);
      setViewers(peersRef.current.size);
      streamRef.current.getTracks().forEach(track => { pc.addTrack(track, streamRef.current!); });
      pc.onicecandidate = (e) => { if (e.candidate) sendIce(viewerSocketId, e.candidate.toJSON(), screenIndex); };
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      sendOffer(viewerSocketId, offer, screenIndex);
    };

    const handleViewerLeft = ({ viewerSocketId, screenIndex: si }: { viewerSocketId: string; screenIndex: number }) => {
      if (si !== screenIndex) return;
      peersRef.current.get(viewerSocketId)?.close();
      peersRef.current.delete(viewerSocketId);
      setViewers(peersRef.current.size);
    };

    const handleAnswer = async ({ from, answer, screenIndex: si }: { from: string; answer: RTCSessionDescriptionInit; screenIndex: number }) => {
      if (si !== screenIndex) return;
      const pc = peersRef.current.get(from);
      if (pc) await pc.setRemoteDescription(answer);
    };

    const handleIce = async ({ from, candidate, screenIndex: si }: { from: string; candidate: RTCIceCandidateInit; screenIndex: number }) => {
      if (si !== screenIndex) return;
      const pc = peersRef.current.get(from);
      if (pc) await pc.addIceCandidate(candidate);
    };

    socket.on('screenshare-viewer-joined', handleViewerJoined);
    socket.on('screenshare-viewer-left', handleViewerLeft);
    socket.on('screenshare-answer', handleAnswer);
    socket.on('screenshare-ice', handleIce);

    return () => {
      socket.off('screenshare-viewer-joined', handleViewerJoined);
      socket.off('screenshare-viewer-left', handleViewerLeft);
      socket.off('screenshare-answer', handleAnswer);
      socket.off('screenshare-ice', handleIce);
    };
  }, [socketRef, screenIndex, sendOffer, sendIce]);

  if (error) {
    return (
      <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px', alignItems: 'center' }}>
        <p style={{ color: '#ef4444', fontSize: '8px', textAlign: 'center', lineHeight: '1.8' }}>⚠ {error}</p>
        <button onClick={onStop} style={btnStyle('#ef4444', '#b91c1c')}>CLOSE</button>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', padding: '20px' }}>
      <div style={{ background: '#0a0f0a', border: '3px solid #22c55e', position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '180px', overflow: 'hidden' }}>
        <video ref={localVideoRef} autoPlay muted playsInline style={{ width: '100%', maxHeight: '320px', display: 'block', objectFit: 'contain' }} />
        <div style={{ position: 'absolute', top: '6px', left: '8px', background: '#ef4444', color: '#fff', fontFamily: "'Press Start 2P', monospace", fontSize: '6px', padding: '3px 7px', letterSpacing: '1px' }}>● LIVE</div>
        {viewers > 0 && (
          <div style={{ position: 'absolute', top: '6px', right: '8px', background: '#1a1a1a', color: '#22c55e', fontFamily: "'Press Start 2P', monospace", fontSize: '6px', padding: '3px 7px', border: '1px solid #22c55e' }}>
            👁 {viewers} WATCHING
          </div>
        )}
      </div>
      <p style={{ color: '#6b7280', fontSize: '6px', lineHeight: '1.8', textAlign: 'center' }}>YOUR SCREEN IS BEING SHARED ON MONITOR {screenIndex + 1}</p>
      <button onClick={onStop} style={{ ...btnStyle('#ef4444', '#b91c1c'), alignSelf: 'center' }}>■ STOP SHARING</button>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Viewer — receives stream via WebRTC, supports expand/collapse
// ─────────────────────────────────────────────────────────────────────────────

function ViewerView({
  screenIndex,
  sharerSocketId,
  sharerName,
  socketRef,
  expanded,
  onToggleExpand,
  onLeave,
  onScreenShareViewRequest,
  onScreenShareViewLeave,
  sendAnswer,
  sendIce,
}: {
  screenIndex: number;
  sharerSocketId: string;
  sharerName: string;
  socketRef: React.MutableRefObject<Socket | null>;
  expanded: boolean;
  onToggleExpand: () => void;
  onLeave: () => void;
  onScreenShareViewRequest: (idx: number) => void;
  onScreenShareViewLeave: (idx: number, sharer: string) => void;
  sendAnswer: (to: string, answer: RTCSessionDescriptionInit, idx: number) => void;
  sendIce: (to: string, candidate: RTCIceCandidateInit, idx: number) => void;
}) {
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const [status, setStatus] = useState<'connecting' | 'connected' | 'ended'>('connecting');

  useEffect(() => {
    onScreenShareViewRequest(screenIndex);

    const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
    pcRef.current = pc;

    pc.ontrack = (e) => {
      if (remoteVideoRef.current && e.streams[0]) {
        remoteVideoRef.current.srcObject = e.streams[0];
        setStatus('connected');
      }
    };

    pc.onicecandidate = (e) => {
      if (e.candidate) sendIce(sharerSocketId, e.candidate.toJSON(), screenIndex);
    };

    const socket = socketRef.current;
    if (!socket) return;

    const handleOffer = async ({ from, offer, screenIndex: si }: { from: string; offer: RTCSessionDescriptionInit; screenIndex: number }) => {
      if (si !== screenIndex || from !== sharerSocketId) return;
      await pc.setRemoteDescription(offer);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      sendAnswer(sharerSocketId, answer, screenIndex);
    };

    const handleIce = async ({ from, candidate, screenIndex: si }: { from: string; candidate: RTCIceCandidateInit; screenIndex: number }) => {
      if (si !== screenIndex || from !== sharerSocketId) return;
      await pc.addIceCandidate(candidate);
    };

    const handleEnded = ({ screenIndex: si }: { screenIndex: number }) => {
      if (si !== screenIndex) return;
      setStatus('ended');
    };

    socket.on('screenshare-offer', handleOffer);
    socket.on('screenshare-ice', handleIce);
    socket.on('screenshare-ended', handleEnded);

    return () => {
      socket.off('screenshare-offer', handleOffer);
      socket.off('screenshare-ice', handleIce);
      socket.off('screenshare-ended', handleEnded);
      pc.close();
      onScreenShareViewLeave(screenIndex, sharerSocketId);
    };
  }, []);

  if (status === 'ended') {
    return (
      <div style={{ textAlign: 'center', padding: '40px 24px', display: 'flex', flexDirection: 'column', gap: '12px', alignItems: 'center' }}>
        <p style={{ color: '#6b7280', fontSize: '8px', lineHeight: '2' }}>SCREEN SHARE ENDED</p>
        <button onClick={onLeave} style={btnStyle('#374151', '#1f2937')}>CLOSE</button>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 0, flex: 1, minHeight: 0 }}>
      {/* Video area — fills available height in expanded mode */}
      <div
        style={{
          background: '#000',
          border: 'none',
          position: 'relative',
          flex: expanded ? '1' : 'none',
          minHeight: expanded ? 0 : '280px',
          height: expanded ? undefined : '380px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
        }}
      >
        {status === 'connecting' && (
          <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: '10px', zIndex: 2 }}>
            <div style={{ width: '16px', height: '16px', border: '3px solid #374151', borderTop: '3px solid #3b82f6', animation: 'spin 0.6s steps(8) infinite' }} />
            <p style={{ color: '#6b7280', fontSize: '7px' }}>CONNECTING...</p>
          </div>
        )}
        <video
          ref={remoteVideoRef}
          autoPlay
          playsInline
          style={{
            width: '100%',
            height: expanded ? '100%' : undefined,
            maxHeight: expanded ? undefined : '380px',
            display: 'block',
            objectFit: expanded ? 'contain' : 'contain',
          }}
        />
        {/* Expand/collapse button — floats over the video */}
        <button
          onClick={onToggleExpand}
          title={expanded ? 'Collapse (F)' : 'Expand fullscreen (F)'}
          style={{
            position: 'absolute',
            bottom: '10px',
            right: '10px',
            background: 'rgba(0,0,0,0.65)',
            border: '2px solid #374151',
            color: '#e5e7eb',
            fontFamily: "'Press Start 2P', monospace",
            fontSize: '8px',
            padding: '6px 10px',
            cursor: 'pointer',
            letterSpacing: '0.5px',
            zIndex: 3,
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
          }}
        >
          {expanded ? '⊡ SHRINK' : '⛶ EXPAND'}
        </button>
      </div>

      {/* Footer bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '10px 16px',
          background: '#0f172a',
          borderTop: '2px solid #1f2937',
          flexShrink: 0,
        }}
      >
        <p style={{ color: '#6b7280', fontSize: '6px', lineHeight: '1.8' }}>
          👁 VIEWING {sharerName.toUpperCase()} — MONITOR {screenIndex + 1}
          {status === 'connecting' && ' — CONNECTING...'}
        </p>
        <button onClick={onLeave} style={btnStyle('#374151', '#1f2937')}>STOP WATCHING</button>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function btnStyle(bg: string, border: string): React.CSSProperties {
  return {
    background: bg,
    border: `2px solid ${border}`,
    color: '#f9fafb',
    fontFamily: "'Press Start 2P', monospace",
    fontSize: '8px',
    padding: '8px 16px',
    cursor: 'pointer',
    letterSpacing: '0.5px',
    whiteSpace: 'nowrap',
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Main overlay
// ─────────────────────────────────────────────────────────────────────────────

export function ScreenShareOverlay({
  open,
  screenIndex,
  screenShares,
  socketRef,
  mySocketId,
  onClose,
  onScreenShareStart,
  onScreenShareStop,
  onScreenShareViewRequest,
  onScreenShareViewLeave,
  sendOffer,
  sendAnswer,
  sendIce,
}: ScreenShareOverlayProps) {
  const [mode, setMode] = useState<'idle' | 'sharing' | 'viewing'>('idle');
  const [expanded, setExpanded] = useState(false);

  const activeShare = screenShares.find(s => s.screenIndex === screenIndex) ?? null;
  const iAmSharing = activeShare?.sharerSocketId === mySocketId;

  // Reset state when overlay closes / share state changes
  useEffect(() => {
    if (!open) { setMode('idle'); setExpanded(false); return; }
    if (!activeShare && mode === 'viewing') setMode('idle');
    if (iAmSharing && mode !== 'sharing') setMode('sharing');
  }, [open, activeShare, iAmSharing]);

  useEffect(() => { injectScreenStyles(); }, []);

  // ESC: collapse first if expanded, then close
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (expanded) { setExpanded(false); }
        else { onClose(); }
      }
      // F key toggles expand when viewing
      if ((e.key === 'f' || e.key === 'F') && mode === 'viewing') {
        setExpanded(x => !x);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, onClose, expanded, mode]);

  const handleStartShare = useCallback(() => {
    onScreenShareStart(screenIndex);
    setMode('sharing');
  }, [screenIndex, onScreenShareStart]);

  const handleStopShare = useCallback(() => {
    onScreenShareStop(screenIndex);
    setMode('idle');
    onClose();
  }, [screenIndex, onScreenShareStop, onClose]);

  const handleStartWatch = useCallback(() => {
    setMode('viewing');
  }, []);

  const handleStopWatch = useCallback(() => {
    setMode('idle');
    setExpanded(false);
    onClose();
  }, [onClose]);

  const handleToggleExpand = useCallback(() => {
    setExpanded(x => !x);
  }, []);

  if (!open) return null;

  // Panel dimensions — normal vs expanded viewer
  const isViewing = mode === 'viewing' && !!activeShare;
  const panelStyle: React.CSSProperties = expanded && isViewing
    ? {
        // Near-fullscreen: 96vw × 94vh, flex column so video fills the space
        width: '96vw',
        height: '94vh',
        display: 'flex',
        flexDirection: 'column',
      }
    : {
        width: isViewing ? 'min(900px, 96vw)' : 'min(520px, 96vw)',
        maxHeight: isViewing ? '88vh' : undefined,
        display: 'flex',
        flexDirection: 'column',
      };

  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 60,
        background: 'rgba(0,0,0,0.85)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}
      onClick={(e) => { if (e.target === e.currentTarget && !expanded) onClose(); }}
    >
      <div
        className="screen-panel"
        style={{
          ...panelStyle,
          background: '#111827',
          border: `4px solid ${expanded ? '#1d4ed8' : '#374151'}`,
          boxShadow: expanded
            ? '0 0 60px rgba(59,130,246,0.4), 0 0 0 2px #1e40af'
            : '0 0 32px rgba(59,130,246,0.3), 6px 6px 0 #030712',
          fontFamily: "'Press Start 2P', monospace",
          overflow: 'hidden',
          transition: 'width 0.2s ease, height 0.2s ease, border-color 0.2s ease',
        }}
      >
        {/* Header */}
        <div
          style={{
            background: '#1f2937',
            borderBottom: '3px solid #374151',
            padding: '10px 16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span style={{ fontSize: '14px' }}>🖥</span>
            <div>
              <div style={{ color: '#e5e7eb', fontSize: '10px', letterSpacing: '1px' }}>
                MONITOR {screenIndex + 1}
                {expanded && <span style={{ color: '#3b82f6', marginLeft: '8px', fontSize: '7px' }}>● FULLSCREEN</span>}
              </div>
              <div style={{ color: '#6b7280', fontSize: '7px', marginTop: '3px' }}>
                {activeShare
                  ? (iAmSharing ? 'YOU ARE SHARING' : `${activeShare.sharerName.toUpperCase()} IS SHARING`)
                  : 'NO ACTIVE SHARE'}
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {/* Expand toggle in header — only shown when viewing */}
            {isViewing && (
              <button
                onClick={handleToggleExpand}
                title={expanded ? 'Collapse (F / ESC)' : 'Expand to fullscreen (F)'}
                style={{
                  background: expanded ? '#1d4ed8' : '#1f2937',
                  border: `2px solid ${expanded ? '#1e40af' : '#4b5563'}`,
                  color: expanded ? '#bfdbfe' : '#9ca3af',
                  fontFamily: 'inherit',
                  fontSize: '8px',
                  padding: '5px 10px',
                  cursor: 'pointer',
                  letterSpacing: '0.5px',
                }}
              >
                {expanded ? '⊡ SHRINK' : '⛶ EXPAND'}
              </button>
            )}
            <button
              onClick={() => { setExpanded(false); onClose(); }}
              style={{
                background: '#374151', border: '2px solid #4b5563',
                color: '#9ca3af', fontFamily: 'inherit',
                fontSize: '8px', padding: '5px 10px', cursor: 'pointer',
              }}
            >
              [ESC]
            </button>
          </div>
        </div>

        {/* Content */}
        {mode === 'sharing' ? (
          <BroadcasterView
            screenIndex={screenIndex}
            socketRef={socketRef}
            onStop={handleStopShare}
            sendOffer={sendOffer}
            sendIce={sendIce}
          />
        ) : isViewing ? (
          <ViewerView
            screenIndex={screenIndex}
            sharerSocketId={activeShare!.sharerSocketId}
            sharerName={activeShare!.sharerName}
            socketRef={socketRef}
            expanded={expanded}
            onToggleExpand={handleToggleExpand}
            onLeave={handleStopWatch}
            onScreenShareViewRequest={onScreenShareViewRequest}
            onScreenShareViewLeave={onScreenShareViewLeave}
            sendAnswer={sendAnswer}
            sendIce={sendIce}
          />
        ) : (
          /* Idle */
          <div style={{ padding: '28px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
            {activeShare && !iAmSharing ? (
              <>
                <div style={{ background: '#1f2937', border: '2px solid #3b82f6', padding: '16px', display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <span style={{ fontSize: '20px' }}>📡</span>
                  <div>
                    <p style={{ color: '#e5e7eb', fontSize: '8px', lineHeight: '1.8' }}>{activeShare.sharerName.toUpperCase()} IS SHARING THEIR SCREEN</p>
                    <p style={{ color: '#6b7280', fontSize: '6px', marginTop: '4px' }}>PRESS WATCH TO JOIN THE LIVE VIEW</p>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '10px' }}>
                  <button onClick={handleStartWatch} style={btnStyle('#1d4ed8', '#1e40af')}>👁 WATCH LIVE</button>
                  <button onClick={onClose} style={btnStyle('#374151', '#1f2937')}>CANCEL</button>
                </div>
              </>
            ) : (
              <>
                <div style={{ background: '#1f2937', border: '2px solid #374151', padding: '16px', display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <span style={{ fontSize: '20px' }}>🖥</span>
                  <div>
                    <p style={{ color: '#e5e7eb', fontSize: '8px', lineHeight: '1.8' }}>MONITOR {screenIndex + 1} IS AVAILABLE</p>
                    <p style={{ color: '#6b7280', fontSize: '6px', marginTop: '4px' }}>SHARE YOUR SCREEN FOR EVERYONE IN THE ROOM</p>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '10px' }}>
                  <button onClick={handleStartShare} style={btnStyle('#065f46', '#047857')}>▶ START SHARING</button>
                  <button onClick={onClose} style={btnStyle('#374151', '#1f2937')}>CANCEL</button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
