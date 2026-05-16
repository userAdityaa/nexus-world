import { useEffect, useRef, useState, useCallback } from 'react';
import {
  Video,
  VideoOff,
  Mic,
  MicOff,
  PhoneOff,
  Maximize2,
  Minimize2,
  Users,
  Monitor,
  MonitorOff,
} from 'lucide-react';
import type { Socket } from 'socket.io-client';

interface VideoOverlayProps {
  active: boolean;
  roomCode: string;
  displayName: string;
  socketRef: React.RefObject<Socket | null>;
  players?: Record<string, any>;
}

interface Peer {
  id: string;
  pc: RTCPeerConnection;
  stream: MediaStream | null;
  name?: string;
}

const ICE_SERVERS: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

// ─── Video tile ───────────────────────────────────────────────────────────────
function VideoTile({
  stream,
  name,
  muted = false,
  mirror = false,
  isScreenShare = false,
  fit = 'cover',
}: {
  stream: MediaStream | null;
  name: string;
  muted?: boolean;
  mirror?: boolean;
  isScreenShare?: boolean;
  fit?: 'cover' | 'contain';
}) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = stream;
    }
  }, [stream]);

  return (
    <div
      className="relative bg-[#0d0d1a] rounded-lg overflow-hidden flex items-center justify-center w-full h-full"
      style={isScreenShare ? { border: '2px solid #3b82f6' } : { border: '1px solid #1e1e3a' }}
    >
      {stream ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={muted}
          className="w-full h-full"
          style={{
            objectFit: fit,
            transform: mirror ? 'scaleX(-1)' : undefined,
            background: '#000',
          }}
        />
      ) : (
        <div className="flex flex-col items-center gap-2 text-[#475569]">
          <div className="w-10 h-10 rounded-full bg-[#2d2d4a] flex items-center justify-center text-lg font-semibold text-[#94a3b8]">
            {name[0]?.toUpperCase()}
          </div>
          <span className="text-xs text-[#64748b]">No video</span>
        </div>
      )}
      <div className="absolute bottom-1.5 left-2 right-2 flex items-center gap-1">
        <span className="text-xs text-white bg-black/60 rounded px-1.5 py-0.5 truncate flex items-center gap-1">
          {isScreenShare && <Monitor className="w-3 h-3 text-blue-400 shrink-0" />}
          {name}
        </span>
      </div>
    </div>
  );
}

// ─── Permission prompt ────────────────────────────────────────────────────────
function PermissionPrompt({ onJoin, onDecline }: { onJoin: () => void; onDecline: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm">
      <div className="bg-[#1a1a2e] border border-[#2d2d4a] rounded-2xl p-8 max-w-sm w-full mx-4 shadow-2xl flex flex-col items-center gap-5">
        <div className="w-14 h-14 rounded-full bg-[#7c3aed]/20 flex items-center justify-center">
          <Video className="w-7 h-7 text-[#7c3aed]" />
        </div>
        <div className="text-center">
          <h2 className="text-white font-semibold text-lg mb-1">Meeting Room</h2>
          <p className="text-[#94a3b8] text-sm leading-relaxed">
            You've entered the meeting zone.<br />
            Allow camera and microphone access to join the video call.
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs text-[#64748b]">
          <div className="flex items-center gap-1.5"><Video className="w-3.5 h-3.5" /> Camera</div>
          <div className="flex items-center gap-1.5"><Mic className="w-3.5 h-3.5" /> Microphone</div>
        </div>
        <div className="flex gap-3 w-full">
          <button
            onClick={onDecline}
            className="flex-1 py-2.5 rounded-lg border border-[#2d2d4a] text-[#94a3b8] hover:text-white hover:border-[#475569] text-sm transition-colors"
          >
            Skip
          </button>
          <button
            onClick={onJoin}
            className="flex-1 py-2.5 rounded-lg bg-[#7c3aed] hover:bg-[#6d28d9] text-white font-medium text-sm transition-colors flex items-center justify-center gap-2"
          >
            <Video className="w-4 h-4" />
            Join Call
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Camera strip (small tiles row/grid) ─────────────────────────────────────
function CameraStrip({
  localStream,
  peers,
  displayName,
  screenShareActive,
  expanded,
  players,
}: {
  localStream: MediaStream | null;
  peers: Peer[];
  displayName: string;
  screenShareActive: boolean;
  expanded: boolean;
  players?: Record<string, any>;
}) {
  const total = 1 + peers.length;
  const allTiles = [
    { key: 'local', stream: localStream, name: `${displayName} (You)`, muted: true, mirror: true },
    ...peers.map(p => ({
      key: p.id,
      stream: p.stream,
      name: p.name || players?.[p.id]?.name || 'Participant',
      muted: false,
      mirror: false,
    })),
  ];

  // ── Screen-share mode: fixed-height horizontal strip ─────────────────────
  if (screenShareActive) {
    const tileW = expanded ? 176 : 120;
    const tileH = expanded ? 99 : 68; // 16:9

    return (
      <div
        className="flex gap-1.5 overflow-x-auto px-2 pb-1 pt-1 shrink-0"
        style={{ height: tileH + 8 }}
      >
        {allTiles.map(t => (
          <div key={t.key} style={{ width: tileW, height: tileH, flexShrink: 0 }}>
            <VideoTile stream={t.stream} name={t.name} muted={t.muted} mirror={t.mirror} fit="cover" />
          </div>
        ))}
      </div>
    );
  }

  // ── Camera-only mode: balanced tiled grid ─────────────────────────────────
  // Determine columns: 1→1, 2→2, 3-4→2, 5-6→3, 7+→3
  const cols = total === 1 ? 1 : total === 2 ? 2 : total <= 4 ? 2 : 3;

  // Max tile width keeps tiles from being ridiculously large when few participants
  // Solo: max 480px wide (natural webcam feel). 2-up: max 360px each. 3+: unconstrained.
  const maxTileW = total === 1 ? 480 : total === 2 ? 360 : 9999;

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-auto">
      {/* Tile grid — centered in its own flex row */}
      <div className="flex-1 flex items-center justify-center p-3 min-h-0">
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: `repeat(${cols}, minmax(0, ${maxTileW}px))`,
            gap: '8px',
            width: '100%',
            maxWidth: cols * maxTileW + (cols - 1) * 8,
          }}
        >
          {allTiles.map(t => (
            // Enforce 16:9 via padding-top trick so tiles never stretch to fill height
            <div key={t.key} style={{ position: 'relative', paddingTop: '56.25%' }}>
              <div style={{ position: 'absolute', inset: 0 }}>
                <VideoTile stream={t.stream} name={t.name} muted={t.muted} mirror={t.mirror} fit="cover" />
              </div>
            </div>
          ))}
        </div>
      </div>
      {/* "Waiting" banner — only shown when alone, pinned below tiles */}
      {peers.length === 0 && (
        <div className="shrink-0 flex items-center justify-center gap-2 text-[#475569] text-xs py-3 border-t border-[#1e1e3a]">
          <Users className="w-4 h-4" />
          <span>Waiting for others to join…</span>
        </div>
      )}
    </div>
  );
}

// ─── Main overlay ─────────────────────────────────────────────────────────────
export function VideoOverlay({ active, roomCode, displayName, socketRef, players }: VideoOverlayProps) {
  const [phase, setPhase] = useState<'idle' | 'prompt' | 'connecting' | 'connected' | 'declined'>('idle');
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [peers, setPeers] = useState<Map<string, Peer>>(new Map());
  const [videoEnabled, setVideoEnabled] = useState(true);
  const [audioEnabled, setAudioEnabled] = useState(true);
  // Start expanded so the meeting room looks good
  const [expanded, setExpanded] = useState(true);

  // ── Smooth drag for collapsed tile (direct DOM, no React re-renders) ─────
  const panelRef = useRef<HTMLDivElement>(null);
  const dragPosRef = useRef<{ x: number; y: number } | null>(null);
  const isDraggingRef = useRef(false);

  const onDragStart = useCallback((e: React.MouseEvent | React.TouchEvent) => {
    if (expanded) return;
    e.preventDefault();
    const el = panelRef.current;
    if (!el) return;
    const clientX = 'touches' in e ? e.touches[0].clientX : (e as React.MouseEvent).clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : (e as React.MouseEvent).clientY;
    const rect = el.getBoundingClientRect();
    const offsetX = clientX - rect.left;
    const offsetY = clientY - rect.top;
    isDraggingRef.current = false; // becomes true after threshold

    const onMove = (ev: MouseEvent | TouchEvent) => {
      ev.preventDefault();
      const cx = 'touches' in ev ? ev.touches[0].clientX : (ev as MouseEvent).clientX;
      const cy = 'touches' in ev ? ev.touches[0].clientY : (ev as MouseEvent).clientY;
      isDraggingRef.current = true;
      const newX = cx - offsetX;
      const newY = cy - offsetY;
      dragPosRef.current = { x: newX, y: newY };
      // Direct DOM update — no state, no re-render, buttery smooth
      el.style.left = `${newX}px`;
      el.style.top = `${newY}px`;
      el.style.right = 'auto';
      el.style.bottom = 'auto';
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onUp);
      // Refocus canvas after drag
      setTimeout(() => {
        const canvas = document.querySelector('canvas');
        if (canvas) canvas.focus();
      }, 0);
    };
    window.addEventListener('mousemove', onMove, { passive: false });
    window.addEventListener('mouseup', onUp);
    window.addEventListener('touchmove', onMove, { passive: false });
    window.addEventListener('touchend', onUp);
  }, [expanded]);

  // Reset drag position when expanding, refocus on collapse
  const toggleExpanded = useCallback(() => {
    setExpanded(prev => {
      if (prev) {
        // Collapsing — refocus game canvas so keyboard works
        // Restore saved drag position or reset to default
        setTimeout(() => {
          const el = panelRef.current;
          if (el && dragPosRef.current) {
            el.style.left = `${dragPosRef.current.x}px`;
            el.style.top = `${dragPosRef.current.y}px`;
            el.style.right = 'auto';
            el.style.bottom = 'auto';
          }
          const canvas = document.querySelector('canvas');
          if (canvas) canvas.focus();
        }, 50);
      } else {
        // Expanding — clear inline drag styles
        dragPosRef.current = null;
        const el = panelRef.current;
        if (el) {
          el.style.left = '';
          el.style.top = '';
          el.style.right = '';
          el.style.bottom = '';
        }
      }
      return !prev;
    });
  }, []);

  // ── Screen share state ────────────────────────────────────────────────────
  const [screenShareStream, setScreenShareStream] = useState<MediaStream | null>(null);
  const [screenSharing, setScreenSharing] = useState(false);
  const [remoteScreenSharePeerId, setRemoteScreenSharePeerId] = useState<string | null>(null);
  const remoteScreenStreamsRef = useRef<Map<string, MediaStream>>(new Map());
  const [remoteScreenStreams, setRemoteScreenStreams] = useState<Map<string, MediaStream>>(new Map());

  const peersRef = useRef<Map<string, Peer>>(new Map());
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const screenPCsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const prevActive = useRef(false);

  // ── Cleanup ───────────────────────────────────────────────────────────────
  const cleanupPeers = useCallback(() => {
    peersRef.current.forEach(p => p.pc.close());
    peersRef.current.clear();
    setPeers(new Map());
    screenPCsRef.current.forEach(pc => pc.close());
    screenPCsRef.current.clear();
    remoteScreenStreamsRef.current.clear();
    setRemoteScreenStreams(new Map());
    setRemoteScreenSharePeerId(null);
  }, []);

  const stopLocalStream = useCallback(() => {
    localStreamRef.current?.getTracks().forEach(t => t.stop());
    localStreamRef.current = null;
    setLocalStream(null);
  }, []);

  const stopScreenShare = useCallback(() => {
    screenStreamRef.current?.getTracks().forEach(t => t.stop());
    screenStreamRef.current = null;
    setScreenShareStream(null);
    setScreenSharing(false);
    socketRef.current?.emit('meeting-screenshare-stop');
  }, [socketRef]);

  const leaveCall = useCallback(() => {
    socketRef.current?.emit('webrtc-leave-call');
    stopScreenShare();
    cleanupPeers();
    stopLocalStream();
    setPhase('idle');
    // seat logic removed
  }, [socketRef, cleanupPeers, stopLocalStream, stopScreenShare]);

  // ── Create peer connection (camera) ───────────────────────────────────────
  const createPeerConnection = useCallback((peerId: string): RTCPeerConnection => {
    const pc = new RTCPeerConnection(ICE_SERVERS);
    localStreamRef.current?.getTracks().forEach(track => {
      pc.addTrack(track, localStreamRef.current!);
    });
    pc.onicecandidate = (e) => {
      if (e.candidate) socketRef.current?.emit('webrtc-ice-candidate', { to: peerId, candidate: e.candidate.toJSON() });
    };
    pc.ontrack = (e) => {
      const stream = e.streams[0] ?? new MediaStream([e.track]);
      peersRef.current.set(peerId, { ...peersRef.current.get(peerId)!, stream });
      setPeers(new Map(peersRef.current));
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        peersRef.current.delete(peerId);
        setPeers(new Map(peersRef.current));
      }
    };
    return pc;
  }, [socketRef]);

  // ── Create peer connection (screen share) ─────────────────────────────────
  const createScreenPC = useCallback((peerId: string, isOfferer: boolean): RTCPeerConnection => {
    const pc = new RTCPeerConnection(ICE_SERVERS);
    pc.onicecandidate = (e) => {
      if (e.candidate) socketRef.current?.emit('meeting-screenshare-ice', { to: peerId, candidate: e.candidate.toJSON() });
    };
    if (!isOfferer) {
      pc.ontrack = (e) => {
        const stream = e.streams[0] ?? new MediaStream([e.track]);
        remoteScreenStreamsRef.current.set(peerId, stream);
        setRemoteScreenStreams(new Map(remoteScreenStreamsRef.current));
        setRemoteScreenSharePeerId(peerId);
      };
    }
    return pc;
  }, [socketRef]);

  // ── Start screen share ────────────────────────────────────────────────────
  const screenShareStartingRef = useRef(false);
  const startScreenShare = useCallback(async () => {
    if (screenShareStartingRef.current) return;
    screenShareStartingRef.current = true;
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 15 }, audio: false });
      screenStreamRef.current = stream;
      setScreenShareStream(stream);
      setScreenSharing(true);
      // Auto-expand when sharing starts
      setExpanded(true);
      stream.getVideoTracks()[0]?.addEventListener('ended', () => stopScreenShare());
      socketRef.current?.emit('meeting-screenshare-start');
      for (const [peerId] of peersRef.current) {
        const pc = createScreenPC(peerId, true);
        screenPCsRef.current.set(peerId, pc);
        stream.getTracks().forEach(t => pc.addTrack(t, stream));
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        socketRef.current?.emit('meeting-screenshare-offer', { to: peerId, offer });
      }
    } catch {
      // user cancelled
    } finally {
      screenShareStartingRef.current = false;
    }
  }, [socketRef, createScreenPC, stopScreenShare]);

  // ── Socket handlers ───────────────────────────────────────────────────────
  useEffect(() => {
    const socket = socketRef.current;
    if (!socket) return;

    const handlePeerJoined = async ({ peerId, peerName }: { peerId: string; peerName?: string }) => {
      if (phase !== 'connected' || peersRef.current.has(peerId)) return;
      const pc = createPeerConnection(peerId);
      peersRef.current.set(peerId, { id: peerId, pc, stream: null, name: peerName });
      setPeers(new Map(peersRef.current));
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      socket.emit('webrtc-offer', { to: peerId, offer });
    };

    const handleOffer = async ({ from, offer, fromName }: { from: string; offer: RTCSessionDescriptionInit; fromName?: string }) => {
      if (phase !== 'connected') return;
      let peer = peersRef.current.get(from);
      if (!peer) {
        const pc = createPeerConnection(from);
        peer = { id: from, pc, stream: null, name: fromName };
        peersRef.current.set(from, peer);
        setPeers(new Map(peersRef.current));
      }
      await peer.pc.setRemoteDescription(new RTCSessionDescription(offer));
      const answer = await peer.pc.createAnswer();
      await peer.pc.setLocalDescription(answer);
      socket.emit('webrtc-answer', { to: from, answer });
    };

    const handleAnswer = async ({ from, answer }: { from: string; answer: RTCSessionDescriptionInit }) => {
      const peer = peersRef.current.get(from);
      if (peer) await peer.pc.setRemoteDescription(new RTCSessionDescription(answer));
    };

    const handleIce = async ({ from, candidate }: { from: string; candidate: RTCIceCandidateInit }) => {
      const peer = peersRef.current.get(from);
      if (peer) { try { await peer.pc.addIceCandidate(new RTCIceCandidate(candidate)); } catch {} }
    };

    const handlePeerLeft = ({ peerId }: { peerId: string }) => {
      peersRef.current.get(peerId)?.pc.close();
      peersRef.current.delete(peerId);
      setPeers(new Map(peersRef.current));
      screenPCsRef.current.get(peerId)?.close();
      screenPCsRef.current.delete(peerId);
      remoteScreenStreamsRef.current.delete(peerId);
      setRemoteScreenStreams(new Map(remoteScreenStreamsRef.current));
      setRemoteScreenSharePeerId(id => id === peerId ? null : id);
    };

    const handleScreenShareStart = ({ from }: { from: string }) => {
      // Auto-expand when someone else starts sharing
      setExpanded(true);
      if (!screenPCsRef.current.has(from)) {
        const pc = createScreenPC(from, false);
        screenPCsRef.current.set(from, pc);
      }
    };

    const handleScreenShareOffer = async ({ from, offer }: { from: string; offer: RTCSessionDescriptionInit }) => {
      let pc = screenPCsRef.current.get(from);
      if (!pc) {
        pc = createScreenPC(from, false);
        screenPCsRef.current.set(from, pc);
      }
      await pc.setRemoteDescription(new RTCSessionDescription(offer));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      socket.emit('meeting-screenshare-answer', { to: from, answer });
    };

    const handleScreenShareAnswer = async ({ from, answer }: { from: string; answer: RTCSessionDescriptionInit }) => {
      const pc = screenPCsRef.current.get(from);
      if (pc) await pc.setRemoteDescription(new RTCSessionDescription(answer));
    };

    const handleScreenShareIce = async ({ from, candidate }: { from: string; candidate: RTCIceCandidateInit }) => {
      const pc = screenPCsRef.current.get(from);
      if (pc) { try { await pc.addIceCandidate(new RTCIceCandidate(candidate)); } catch {} }
    };

    const handleScreenShareStop = ({ from }: { from: string }) => {
      screenPCsRef.current.get(from)?.close();
      screenPCsRef.current.delete(from);
      remoteScreenStreamsRef.current.delete(from);
      setRemoteScreenStreams(new Map(remoteScreenStreamsRef.current));
      setRemoteScreenSharePeerId(id => id === from ? null : id);
    };

    socket.on('webrtc-peer-joined', handlePeerJoined);
    socket.on('webrtc-offer', handleOffer);
    socket.on('webrtc-answer', handleAnswer);
    socket.on('webrtc-ice-candidate', handleIce);
    socket.on('webrtc-peer-left', handlePeerLeft);
    socket.on('meeting-screenshare-start', handleScreenShareStart);
    socket.on('meeting-screenshare-offer', handleScreenShareOffer);
    socket.on('meeting-screenshare-answer', handleScreenShareAnswer);
    socket.on('meeting-screenshare-ice', handleScreenShareIce);
    socket.on('meeting-screenshare-stop', handleScreenShareStop);

    return () => {
      socket.off('webrtc-peer-joined', handlePeerJoined);
      socket.off('webrtc-offer', handleOffer);
      socket.off('webrtc-answer', handleAnswer);
      socket.off('webrtc-ice-candidate', handleIce);
      socket.off('webrtc-peer-left', handlePeerLeft);
      socket.off('meeting-screenshare-start', handleScreenShareStart);
      socket.off('meeting-screenshare-offer', handleScreenShareOffer);
      socket.off('meeting-screenshare-answer', handleScreenShareAnswer);
      socket.off('meeting-screenshare-ice', handleScreenShareIce);
      socket.off('meeting-screenshare-stop', handleScreenShareStop);
    };
  }, [phase, socketRef, createPeerConnection, createScreenPC]);

  // ── Zone transitions ──────────────────────────────────────────────────────
  useEffect(() => {
    if (active && !prevActive.current) {
      if (phase === 'idle') setPhase('prompt');
    }
    if (!active && prevActive.current) {
      if (phase === 'connected' || phase === 'connecting') leaveCall();
      else setPhase('idle');
    }
    prevActive.current = active;
  }, [active, phase, leaveCall]);

  // ── Join call ─────────────────────────────────────────────────────────────
  const handleJoin = useCallback(async () => {
    setPhase('connecting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      localStreamRef.current = stream;
      setLocalStream(stream);
      setPhase('connected');
      socketRef.current?.emit('webrtc-join-call');
      // seat logic removed
    } catch {
      try {
        const audioStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        localStreamRef.current = audioStream;
        setLocalStream(audioStream);
        setPhase('connected');
        socketRef.current?.emit('webrtc-join-call');
        // seat logic removed
      } catch {
        alert('Could not access camera or microphone.');
        setPhase('idle');
      }
    }
  }, [socketRef]);

  const toggleVideo = useCallback(() => {
    localStreamRef.current?.getVideoTracks().forEach(t => { t.enabled = !t.enabled; });
    setVideoEnabled(v => !v);
  }, []);

  const toggleAudio = useCallback(() => {
    localStreamRef.current?.getAudioTracks().forEach(t => { t.enabled = !t.enabled; });
    setAudioEnabled(a => !a);
  }, []);

  // ── Render ────────────────────────────────────────────────────────────────
  if (!active && phase !== 'connected') return null;
  if (phase === 'prompt') return <PermissionPrompt onJoin={handleJoin} onDecline={() => { setPhase('declined'); }} />;
  if (phase === 'connecting') {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
        <div className="bg-[#1a1a2e] border border-[#2d2d4a] rounded-2xl p-8 flex flex-col items-center gap-4">
          <div className="w-10 h-10 border-2 border-[#7c3aed] border-t-transparent rounded-full animate-spin" />
          <p className="text-[#94a3b8] text-sm">Requesting media access…</p>
        </div>
      </div>
    );
  }
  if (phase !== 'connected') return null;

  const peerList = Array.from(peers.values());
  const totalCameraTiles = 1 + peerList.length;

  const activeRemoteScreen = remoteScreenSharePeerId
    ? (remoteScreenStreams.get(remoteScreenSharePeerId) ?? null)
    : null;
  const hasAnyScreen = screenSharing || !!activeRemoteScreen;
  const activeScreenStream = screenSharing ? screenShareStream : activeRemoteScreen;
  const activeScreenLabel = screenSharing
    ? `${displayName} (Your Screen)`
    : 'Screen Share';

  return (
    <div
      ref={panelRef}
      className={`flex flex-col bg-[#0f0f23] border border-[#2d2d4a] rounded-2xl overflow-hidden shadow-2xl ${
        expanded
          ? 'fixed inset-4 z-40 transition-all duration-300'
          : 'fixed z-40 w-80 max-h-[420px]'
      }`}
      style={!expanded && !dragPosRef.current ? { bottom: 64, right: 16 } : undefined}
      onMouseUp={() => {
        if (!expanded) {
          setTimeout(() => {
            const canvas = document.querySelector('canvas');
            if (canvas) canvas.focus();
          }, 0);
        }
      }}
    >
      {/* ── Header bar (draggable in collapsed mode) ───────────────────── */}
      <div
        className={`flex items-center justify-between bg-[#1a1a2e] px-3 py-2 shrink-0 border-b border-[#1e1e3a] ${
          !expanded ? 'cursor-grab active:cursor-grabbing' : ''
        }`}
        onMouseDown={onDragStart}
        onTouchStart={onDragStart}
      >
        <div className="flex items-center gap-2 text-xs text-white font-medium select-none">
          <span className="w-2 h-2 rounded-full bg-[#22c55e] animate-pulse" />
          Meeting
          <span className="text-[#64748b]">
            ({totalCameraTiles} participant{totalCameraTiles !== 1 ? 's' : ''})
          </span>
          {hasAnyScreen && (
            <span className="flex items-center gap-1 text-blue-400 ml-1">
              <Monitor className="w-3 h-3" /> Screen
            </span>
          )}
        </div>
        <button
          onClick={toggleExpanded}
          className="p-1 text-[#94a3b8] hover:text-white rounded transition-colors"
          title={expanded ? 'Minimize' : 'Expand'}
        >
          {expanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
        </button>
      </div>

      {/* ── Main content area ───────────────────────────────────────────── */}
      {hasAnyScreen ? (
        // ── Screen-share layout (Google Meet style) ─────────────────────
        // Large screen takes all remaining vertical space; camera strip at bottom
        <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
          {/* Screen area — fills all available height */}
          <div className="flex-1 min-h-0 bg-black p-1.5">
            <VideoTile
              stream={activeScreenStream}
              name={activeScreenLabel}
              muted={screenSharing}
              isScreenShare
              fit="contain"
            />
          </div>

          {/* Camera strip — fixed height horizontal row */}
          <div className="shrink-0 bg-[#0a0a1a] border-t border-[#1e1e3a]">
            <CameraStrip
              localStream={localStream}
              peers={peerList}
              displayName={displayName}
              screenShareActive
              expanded={expanded}
              players={players}
            />
          </div>
        </div>
      ) : (
        // ── Camera-only layout (grid) ────────────────────────────────────
        <CameraStrip
          localStream={localStream}
          peers={peerList}
          displayName={displayName}
          screenShareActive={false}
          expanded={expanded}
          players={players}
        />
      )}

      {/* ── Controls bar ───────────────────────────────────────────────── */}
      <div className="flex items-center justify-center gap-2 py-2.5 bg-[#0a0a1a] border-t border-[#1e1e3a] shrink-0">
        <button
          onClick={toggleAudio}
          className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
            audioEnabled ? 'bg-[#1e1e3a] text-white hover:bg-[#2d2d4a]' : 'bg-red-500/20 text-red-400'
          }`}
          title={audioEnabled ? 'Mute' : 'Unmute'}
        >
          {audioEnabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
        </button>

        <button
          onClick={toggleVideo}
          className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
            videoEnabled ? 'bg-[#1e1e3a] text-white hover:bg-[#2d2d4a]' : 'bg-red-500/20 text-red-400'
          }`}
          title={videoEnabled ? 'Turn off camera' : 'Turn on camera'}
        >
          {videoEnabled ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
        </button>

        <button
          onClick={screenSharing ? stopScreenShare : startScreenShare}
          className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
            screenSharing
              ? 'bg-blue-600 text-white hover:bg-blue-700 ring-2 ring-blue-400 ring-offset-1 ring-offset-[#0a0a1a]'
              : 'bg-[#1e1e3a] text-white hover:bg-[#2d2d4a]'
          }`}
          title={screenSharing ? 'Stop sharing' : 'Share screen'}
        >
          {screenSharing ? <MonitorOff className="w-4 h-4" /> : <Monitor className="w-4 h-4" />}
        </button>

        <button
          onClick={leaveCall}
          className="w-9 h-9 rounded-full bg-red-600 hover:bg-red-700 flex items-center justify-center transition-colors"
          title="Leave call"
        >
          <PhoneOff className="w-4 h-4 text-white" />
        </button>
      </div>
    </div>
  );
}
