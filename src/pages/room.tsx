import { useEffect, useState, useCallback, useRef } from 'react';
import { useParams, useLocation } from 'wouter';
import Phaser from 'phaser';
import { useSocket } from '../hooks/useSocket';
import { GameCanvas } from '../components/GameCanvas';
import { Sidebar } from '../components/Sidebar';
import { HUD } from '../components/HUD';
import { Notification } from '../components/Notification';
import { WhiteboardOverlay } from '../components/WhiteboardOverlay';
import { KanbanOverlay } from '../components/KanbanOverlay';
import { VideoOverlay } from '../components/VideoOverlay';
import { ArcadeOverlay } from '../components/ArcadeOverlay';
import { JukeboxOverlay } from '../components/JukeboxOverlay';
import { WatchOverlay, type TvState } from '../components/WatchOverlay';
import { BookshelfOverlay } from '../components/BookshelfOverlay';
import { ScreenShareOverlay } from '../components/ScreenShareOverlay';
import { PomodoroOverlay } from '../components/PomodoroOverlay';
import { useAmbientAudio } from '../hooks/useAmbientAudio';
import { useSoundSettings } from '../hooks/useSoundSettings';
import { useUiSound } from '../hooks/useUiSound';
import { MainScene } from '../game/scenes/MainScene';
import { Loader2 } from 'lucide-react';

// ── Kanban Assignment Notification Popover ───────────────────────────────────
interface KanbanAssignRequest {
  cardId: string;
  colId: string;
  cardText: string;
  assignerName: string;
  assignerSocketId: string;
  targetSocketId: string;
}

function KanbanAssignPopover({
  request, myColor, myName, onAccept, onDecline,
}: {
  request: KanbanAssignRequest;
  myColor: string;
  myName: string;
  onAccept: () => void;
  onDecline: () => void;
}) {
  const FONT = "'Press Start 2P', monospace";
  return (
    <div style={{
      position: 'fixed', bottom: '24px', right: '24px',
      zIndex: 200,
      background: '#0f172a',
      border: '3px solid #f59e0b',
      boxShadow: '0 0 30px #f59e0b44, 6px 6px 0 #92400e',
      padding: '16px 20px',
      maxWidth: '320px',
      fontFamily: FONT,
    }}>
      <div style={{ color: '#fcd34d', fontSize: '9px', marginBottom: '8px', letterSpacing: '1px' }}>
        📋 TASK ASSIGNED
      </div>
      <div style={{ color: '#64748b', fontSize: '7px', marginBottom: '6px' }}>
        from {request.assignerName}
      </div>
      <div style={{
        background: '#1e293b',
        border: '1px solid #f59e0b44',
        padding: '8px 10px',
        color: '#e2e8f0',
        fontSize: '8px',
        lineHeight: '1.7',
        marginBottom: '12px',
        wordBreak: 'break-word',
      }}>
        {request.cardText.length > 80 ? request.cardText.slice(0, 77) + '…' : request.cardText}
      </div>
      <div style={{ display: 'flex', gap: '8px' }}>
        <button
          onClick={onAccept}
          style={{
            flex: 1,
            background: '#14532d',
            border: '2px solid #22c55e',
            color: '#86efac',
            fontFamily: FONT,
            fontSize: '8px',
            padding: '7px 10px',
            cursor: 'pointer',
            transition: 'background 0.15s',
          }}
          onMouseEnter={e => { e.currentTarget.style.background = '#166534'; }}
          onMouseLeave={e => { e.currentTarget.style.background = '#14532d'; }}
        >
          ✓ ACCEPT
        </button>
        <button
          onClick={onDecline}
          style={{
            flex: 1,
            background: '#1c1917',
            border: '2px solid #ef4444',
            color: '#fca5a5',
            fontFamily: FONT,
            fontSize: '8px',
            padding: '7px 10px',
            cursor: 'pointer',
            transition: 'background 0.15s',
          }}
          onMouseEnter={e => { e.currentTarget.style.background = '#450a0a'; }}
          onMouseLeave={e => { e.currentTarget.style.background = '#1c1917'; }}
        >
          ✕ DECLINE
        </button>
      </div>
    </div>
  );
}

export default function RoomPage() {
  const { code } = useParams<{ code: string }>();
  const [, navigate] = useLocation();
  const {
    socketRef,
    connected,
    players,
    chatMessages,
    meetingZoneCount,
    whiteboardState,
    kanbanState,
    jukeboxState,
    joinRoom,
    sendChatMessage,
    sendWhiteboardUpdate,
    sendKanbanUpdate,
    updateMeetingZone,
    jukeboxEnqueue,
    jukeboxPlayPause,
    jukeboxSkip,
    jukeboxSelect,
    jukeboxRemove,
    jukeboxTrackEnded,
    jukeboxSyncRequest,
    screenShares,
    screenShareStart,
    screenShareStop,
    screenShareViewRequest,
    screenShareViewLeave,
    sendScreenShareOffer,
    sendScreenShareAnswer,
    sendScreenShareIce,
    screenShareSyncRequest,
    deskClaims,
    deskClaim,
    deskRelease,
    deskSyncRequest,
  } = useSocket();

  const [joined, setJoined] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [inputEnabled, setInputEnabled] = useState(true);
  const [nearWhiteboard, setNearWhiteboard] = useState(false);
  const [whiteboardOpen, setWhiteboardOpen] = useState(false);
  const [inMeetingZone, setInMeetingZone] = useState(false);
  const [inChillingZone, setInChillingZone] = useState(false);
  const [nearConsole, setNearConsole] = useState(false);
  const [nearJukebox, setNearJukebox] = useState(false);
  const [nearBookshelf, setNearBookshelf] = useState(false);
  const [arcadeOpen, setArcadeOpen] = useState(false);
  const [jukeboxOpen, setJukeboxOpen] = useState(false);
  const [bookshelfOpen, setBookshelfOpen] = useState(false);
  const [nearComputerIndex, setNearComputerIndex] = useState<number | null>(null);
  const [screenShareOpen, setScreenShareOpen] = useState(false);
  const [nearDeskIndex, setNearDeskIndex] = useState<number | null>(null);
  const [pomodoroOpen, setPomodoroOpen] = useState(false);
  const [pomodoroTargetDesk, setPomodoroTargetDesk] = useState<number>(0);
  const [nearKanban, setNearKanban] = useState(false);
  const [kanbanOpen, setKanbanOpen] = useState(false);
  const [nearTv, setNearTv] = useState(false);
  const [tvOpen, setTvOpen] = useState(false);
  const [tvState, setTvState] = useState<TvState>({
    videoId: '',
    playing: false,
    startedAt: 0,
    seekTime: 0,
    hostSocketId: '',
  });

  // Kanban task assignment notification
  const [kanbanAssignRequest, setKanbanAssignRequest] = useState<KanbanAssignRequest | null>(null);
  // Toast shown to assigner when their request is declined
  const [kanbanDeclineToast, setKanbanDeclineToast] = useState<{ assigneeName: string; cardText: string } | null>(null);
  const declineToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Ambient audio for focus room
  const { sound: ambientSound, enter: ambientEnter, leave: ambientLeave, switchSound: ambientSwitch } = useAmbientAudio();

  // Sound settings — shared with HUD and Phaser (Phaser reads localStorage directly)
  const { muted, volume, setMuted, setVolume } = useSoundSettings();
  const { play: playUiSound } = useUiSound();
  const playerName = useRef(sessionStorage.getItem('nexus-name') || 'Guest');
  const characterId = useRef(sessionStorage.getItem('nexus-character') || 'male1');

  // Game engine refs — shared with GameCanvas and HUD
  const gameRef = useRef<Phaser.Game | null>(null);
  const sceneRef = useRef<MainScene | null>(null);

  // Track previous chat message count to detect new ones
  const prevChatCountRef = useRef(0);

  // Join room once connected
  useEffect(() => {
    if (!connected || joined || !code) return;

    const doJoin = async () => {
      setLoading(true);
      const result = await joinRoom(code, playerName.current, characterId.current);
      if (result.success) {
        setJoined(true);
        // Request jukebox/desk sync in case they were set before we joined
        // Sync immediately
        setTimeout(() => {
          jukeboxSyncRequest();
          screenShareSyncRequest();
          deskSyncRequest();
        }, 800);

        // Play room-enter sound as soon as Phaser scene is ready (retry up to 5s)
        const playWhenReady = (attempts = 0) => {
          if (sceneRef.current) {
            sceneRef.current.playRoomEnterSound();
          } else if (attempts < 25) {
            setTimeout(() => playWhenReady(attempts + 1), 200);
          }
        };
        playWhenReady();
      } else {
        setError(result.error || 'Failed to join room');
      }
      setLoading(false);
    };

    doJoin();
  }, [connected, joined, code, joinRoom, jukeboxSyncRequest]);

  // Play chat sound when new messages arrive
  useEffect(() => {
    const count = chatMessages.length;
    if (count > prevChatCountRef.current && prevChatCountRef.current > 0) {
      sceneRef.current?.playChatSound();
    }
    prevChatCountRef.current = count;
  }, [chatMessages]);

  // Redirect if no name
  useEffect(() => {
    if (!sessionStorage.getItem('nexus-name')) {
      navigate('/');
    }
  }, [navigate]);

  // TV state socket listeners
  useEffect(() => {
    const sock = socketRef.current;
    if (!sock || !joined) return;
    const onTvState = (state: TvState) => setTvState(state);
    sock.on('tv-state', onTvState);
    // Sync current state on join
    sock.emit('tv-sync-request');
    return () => { sock.off('tv-state', onTvState); };
  }, [socketRef.current, joined]); // eslint-disable-line react-hooks/exhaustive-deps

  // TV callbacks
  const handleTvUpdate = useCallback((partial: Partial<TvState>) => {
    socketRef.current?.emit('tv-update', partial);
  }, []);

  const handleTvHostClaim = useCallback(() => {
    socketRef.current?.emit('tv-host-claim');
  }, []);

  // Kanban assignment request listener
  useEffect(() => {
    const sock = socketRef.current;
    if (!sock) return;
    const handler = (data: KanbanAssignRequest) => {
      setKanbanAssignRequest(data);
      playUiSound('task_incoming', 0.9);
    };
    sock.on('kanban-assign-request', handler);
    return () => { sock.off('kanban-assign-request', handler); };
  }, [socketRef.current]); // eslint-disable-line react-hooks/exhaustive-deps

  // Kanban assignment response — notify assigner if their request was declined
  useEffect(() => {
    const sock = socketRef.current;
    if (!sock) return;
    const handler = (data: {
      cardId: string;
      colId: string;
      accepted: boolean;
      assignerSocketId: string;
      assigneeName: string;
      cardText?: string;
    }) => {
      // Only show toast to the person who sent the request
      if (!data.accepted && data.assignerSocketId === sock.id) {
        if (declineToastTimerRef.current) clearTimeout(declineToastTimerRef.current);
        setKanbanDeclineToast({ assigneeName: data.assigneeName, cardText: data.cardText ?? '' });
        declineToastTimerRef.current = setTimeout(() => setKanbanDeclineToast(null), 5000);
        playUiSound('task_declined_notify', 0.9);
      }
    };
    sock.on('kanban-assign-response', handler);
    return () => { sock.off('kanban-assign-response', handler); };
  }, [socketRef.current]); // eslint-disable-line react-hooks/exhaustive-deps

  // Handle E key for whiteboard
  useEffect(() => {
    if (!nearWhiteboard || !inputEnabled) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'e' || e.key === 'E') {
        setWhiteboardOpen(true);
        setInputEnabled(false);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [nearWhiteboard, inputEnabled]);

  // Handle E key for console
  useEffect(() => {
    if (!nearConsole || !inputEnabled || arcadeOpen) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'e' || e.key === 'E') {
        setArcadeOpen(true);
        setInputEnabled(false);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [nearConsole, inputEnabled, arcadeOpen]);

  // Handle E key for jukebox
  useEffect(() => {
    if (!nearJukebox || !inputEnabled || jukeboxOpen) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'e' || e.key === 'E') {
        setJukeboxOpen(true);
        setInputEnabled(false);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [nearJukebox, inputEnabled, jukeboxOpen]);

  // Handle E key for TV
  useEffect(() => {
    if (!nearTv || !inputEnabled || tvOpen) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'e' || e.key === 'E') {
        setTvOpen(true);
        setInputEnabled(false);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [nearTv, inputEnabled, tvOpen]);

  // Handle E key for bookshelf
  useEffect(() => {
    if (!nearBookshelf || !inputEnabled || bookshelfOpen) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'e' || e.key === 'E') {
        setBookshelfOpen(true);
        setInputEnabled(false);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [nearBookshelf, inputEnabled, bookshelfOpen]);

  // Handle E key for focus desk / pomodoro
  useEffect(() => {
    if (nearDeskIndex === null || !inputEnabled || pomodoroOpen) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'e' || e.key === 'E') {
        setPomodoroTargetDesk(nearDeskIndex);
        setPomodoroOpen(true);
        setInputEnabled(false);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [nearDeskIndex, inputEnabled, pomodoroOpen]);

  // Handle E key for kanban board
  useEffect(() => {
    if (!nearKanban || !inputEnabled || kanbanOpen) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'e' || e.key === 'E') {
        setKanbanOpen(true);
        setInputEnabled(false);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [nearKanban, inputEnabled, kanbanOpen]);

  // Handle E key for computer / screen share
  useEffect(() => {
    if (nearComputerIndex === null || !inputEnabled || screenShareOpen) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'e' || e.key === 'E') {
        setScreenShareOpen(true);
        setInputEnabled(false);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [nearComputerIndex, inputEnabled, screenShareOpen]);

  // Handle meeting zone changes
  const handleMeetingZone = useCallback(
    (inZone: boolean) => {
      setInMeetingZone(inZone);
      updateMeetingZone(inZone);
    },
    [updateMeetingZone]
  );

  const handleChillingZone = useCallback((inZone: boolean) => {
    setInChillingZone(inZone);
  }, []);

  const handleNearConsole = useCallback((near: boolean) => {
    setNearConsole(near);
    // Walking away from console closes the arcade
    if (!near) { setArcadeOpen(false); setInputEnabled(true); }
  }, []);

  const handleNearJukebox = useCallback((near: boolean) => {
    setNearJukebox(near);
    // Walking away does NOT close the jukebox — music keeps playing
  }, []);

  const handleNearTv = useCallback((near: boolean) => {
    setNearTv(near);
    // Walking away closes the TV overlay
    if (!near) { setTvOpen(false); setInputEnabled(true); }
  }, []);

  const handleNearBookshelf = useCallback((near: boolean) => {
    setNearBookshelf(near);
    // Walking away closes the bookshelf
    if (!near) { setBookshelfOpen(false); setInputEnabled(true); }
  }, []);

  const handleNearComputer = useCallback((screenIndex: number | null) => {
    setNearComputerIndex(screenIndex);
    if (screenIndex === null) {
      setScreenShareOpen(false);
      setInputEnabled(true);
    }
  }, []);

  const handleNearDesk = useCallback((deskIndex: number | null) => {
    setNearDeskIndex(deskIndex);
  }, []);

  const handleNearKanban = useCallback((near: boolean) => {
    setNearKanban(near);
    if (!near) { setKanbanOpen(false); setInputEnabled(true); }
  }, []);

  const handleFocusRoomChange = useCallback((inRoom: boolean) => {
    if (inRoom) ambientEnter();
    else ambientLeave();
  }, [ambientEnter, ambientLeave]);

  // (Chair seating logic removed — players move freely in meeting zone)

  // Sync Phaser keyboard capture with inputEnabled — prevents Space/Arrow
  // from being swallowed by Phaser while any modal/input is open
  useEffect(() => {
    sceneRef.current?.setKeyboardCapture(inputEnabled);
  }, [inputEnabled]);

  const handleInputFocus = useCallback(() => setInputEnabled(false), []);
  const handleInputBlur = useCallback(() => {
    if (!whiteboardOpen) setInputEnabled(true);
  }, [whiteboardOpen]);

  const handleWhiteboardClose = useCallback(() => {
    setWhiteboardOpen(false);
    setInputEnabled(true);
  }, []);

  const handleNearWhiteboard = useCallback((near: boolean) => {
    setNearWhiteboard(near);
  }, []);

  // Loading state
  if (loading || !joined) {
    return (
      <div className="min-h-screen bg-[#0f0f23] flex flex-col items-center justify-center gap-4">
        {error ? (
          <>
            <p className="text-red-400 text-sm">{error}</p>
            <button
              onClick={() => navigate('/')}
              className="text-[#7c3aed] hover:text-[#6d28d9] text-sm underline"
            >
              Back to lobby
            </button>
          </>
        ) : (
          <>
            <Loader2 className="w-8 h-8 text-[#7c3aed] animate-spin" />
            <p className="text-[#94a3b8] text-sm">Joining room {code}...</p>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="h-screen w-screen bg-[#0f0f23] flex flex-col overflow-hidden">
      {/* Main area */}
      <div className="flex-1 flex min-h-0 relative">
        {/* Game canvas */}
        <div className="flex-1 relative">
          <GameCanvas
            socketRef={socketRef}
            playerName={playerName.current}
            roomId={code!}
            players={players}
            inputEnabled={inputEnabled}
            onNearWhiteboard={handleNearWhiteboard}
            onMeetingZone={handleMeetingZone}
            onChillingZone={handleChillingZone}
            onNearConsole={handleNearConsole}
            onNearJukebox={handleNearJukebox}
            onNearTv={handleNearTv}
            onNearBookshelf={handleNearBookshelf}
            onNearComputer={handleNearComputer}
            onNearDesk={handleNearDesk}
            onNearKanban={handleNearKanban}
            onFocusRoomChange={handleFocusRoomChange}
            deskClaims={deskClaims}
            mySocketId={socketRef.current?.id}
            gameRef={gameRef}
            sceneRef={sceneRef}
          />

          {/* Interaction notifications */}
          <Notification
            show={nearWhiteboard && !whiteboardOpen}
            message="Press E to open whiteboard"
          />
          {!nearWhiteboard && (
            <>
              <Notification
                show={nearConsole && !arcadeOpen}
                message="Press E to play arcade games"
              />
              <Notification
                show={nearJukebox && !jukeboxOpen && !nearConsole}
                message="Press E to open the jukebox"
              />
              <Notification
                show={nearBookshelf && !bookshelfOpen && !nearConsole && !nearJukebox}
                message="Press E to browse the bookshelf"
              />
              <Notification
                show={nearComputerIndex !== null && !screenShareOpen && !nearConsole && !nearJukebox && !nearBookshelf}
                message={`Press E to use Monitor ${(nearComputerIndex ?? 0) + 1}`}
              />
              <Notification
                show={nearDeskIndex !== null && !pomodoroOpen && !nearConsole && !nearJukebox && !nearBookshelf && nearComputerIndex === null}
                message={`Press E to claim Desk ${(nearDeskIndex ?? 0) + 1}`}
              />
              <Notification
                show={nearKanban && !kanbanOpen && !nearConsole && !nearJukebox && !nearBookshelf && nearComputerIndex === null && nearDeskIndex === null}
                message="Press E to open Kanban board"
              />
              <Notification
                show={nearTv && !tvOpen && !nearConsole && !nearJukebox}
                message="Press E to watch together"
              />
            </>
          )}
        </div>

        {/* Sidebar */}
        <Sidebar
          players={players}
          chatMessages={chatMessages}
          myId={socketRef.current?.id}
          onSendMessage={sendChatMessage}
        />
      </div>

      {/* Bottom HUD */}
      <HUD roomCode={code!} gameRef={gameRef} muted={muted} volume={volume} onMute={setMuted} onVolume={setVolume} />

      {/* Whiteboard overlay */}
      <WhiteboardOverlay
        open={whiteboardOpen}
        onClose={handleWhiteboardClose}
        whiteboardState={whiteboardState}
        onWhiteboardUpdate={sendWhiteboardUpdate}
      />

      {/* Arcade overlay */}
      <ArcadeOverlay
        active={arcadeOpen}
        onClose={() => { setArcadeOpen(false); setInputEnabled(true); }}
      />

      {/* Jukebox overlay — music persists even when closed */}
      <JukeboxOverlay
        active={jukeboxOpen}
        onClose={() => { setJukeboxOpen(false); setInputEnabled(true); }}
        onInputFocus={handleInputFocus}
        onInputBlur={handleInputBlur}
        jukeboxState={jukeboxState}
        playerName={playerName.current}
        onEnqueue={jukeboxEnqueue}
        onPlayPause={jukeboxPlayPause}
        onSkip={jukeboxSkip}
        onSelect={jukeboxSelect}
        onRemove={jukeboxRemove}
        onTrackEnded={jukeboxTrackEnded}
      />

      {/* Bookshelf overlay */}
      <BookshelfOverlay
        open={bookshelfOpen}
        onClose={() => { setBookshelfOpen(false); setInputEnabled(true); }}
      />

      {/* Screen share overlay */}
      <ScreenShareOverlay
        open={screenShareOpen}
        screenIndex={nearComputerIndex ?? 0}
        screenShares={screenShares}
        socketRef={socketRef}
        mySocketId={socketRef.current?.id}
        onClose={() => { setScreenShareOpen(false); setInputEnabled(true); }}
        onScreenShareStart={screenShareStart}
        onScreenShareStop={screenShareStop}
        onScreenShareViewRequest={screenShareViewRequest}
        onScreenShareViewLeave={screenShareViewLeave}
        sendOffer={sendScreenShareOffer}
        sendAnswer={sendScreenShareAnswer}
        sendIce={sendScreenShareIce}
      />

      {/* Pomodoro / desk claim overlay */}
      <PomodoroOverlay
        open={pomodoroOpen}
        deskIndex={pomodoroTargetDesk}
        deskClaims={deskClaims}
        mySocketId={socketRef.current?.id}
        onClaim={deskClaim}
        onRelease={deskRelease}
        onClose={() => { setPomodoroOpen(false); setInputEnabled(true); }}
        currentSound={ambientSound}
        onSwitchSound={ambientSwitch}
      />

      {/* Kanban overlay */}
      <KanbanOverlay
        open={kanbanOpen}
        onClose={() => { setKanbanOpen(false); setInputEnabled(true); }}
        kanbanState={kanbanState}
        onKanbanUpdate={sendKanbanUpdate}
        playerName={playerName.current}
        socketRef={socketRef}
        mySocketId={socketRef.current?.id ?? ''}
        players={players}
      />

      {/* Watch Together overlay */}
      <WatchOverlay
        active={tvOpen}
        onClose={() => { setTvOpen(false); setInputEnabled(true); }}
        onInputFocus={handleInputFocus}
        onInputBlur={handleInputBlur}
        tvState={tvState}
        mySocketId={socketRef.current?.id}
        onTvUpdate={handleTvUpdate}
        onHostClaim={handleTvHostClaim}
        socketRef={socketRef}
      />

      {/* Kanban decline toast — shown to assigner when their request is declined */}
      {kanbanDeclineToast && (
        <div style={{
          position: 'fixed', bottom: '24px', right: '24px',
          zIndex: 201,
          background: '#0f172a',
          border: '3px solid #ef4444',
          boxShadow: '0 0 24px #ef444433, 6px 6px 0 #7f1d1d',
          padding: '14px 18px',
          maxWidth: '300px',
          fontFamily: "'Press Start 2P', monospace",
          animation: 'slideInRight 0.2s ease',
        }}>
          <div style={{ color: '#fca5a5', fontSize: '9px', marginBottom: '8px', letterSpacing: '1px' }}>
            ✕ TASK DECLINED
          </div>
          <div style={{ color: '#64748b', fontSize: '7px', marginBottom: '8px' }}>
            {kanbanDeclineToast.assigneeName} declined the task
          </div>
          {kanbanDeclineToast.cardText && (
            <div style={{
              background: '#1e293b',
              border: '1px solid #ef444433',
              padding: '6px 8px',
              color: '#94a3b8',
              fontSize: '7px',
              lineHeight: '1.7',
              marginBottom: '10px',
              wordBreak: 'break-word',
            }}>
              {kanbanDeclineToast.cardText.length > 60 ? kanbanDeclineToast.cardText.slice(0, 57) + '…' : kanbanDeclineToast.cardText}
            </div>
          )}
          <div style={{ color: '#475569', fontSize: '6px' }}>Task is now unassigned</div>
          <button
            onClick={() => setKanbanDeclineToast(null)}
            style={{
              position: 'absolute', top: '8px', right: '10px',
              background: 'none', border: 'none',
              color: '#64748b', cursor: 'pointer',
              fontFamily: "'Press Start 2P', monospace",
              fontSize: '10px', lineHeight: 1,
            }}
            onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.color = '#ef4444'; }}
            onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.color = '#64748b'; }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Kanban assignment notification popover */}
      {kanbanAssignRequest && (
        <KanbanAssignPopover
          request={kanbanAssignRequest}
          myColor={(players[socketRef.current?.id ?? ''] as any)?.color ?? '#22c55e'}
          myName={playerName.current}
          onAccept={() => {
            playUiSound('task_accept', 1.0);
            socketRef.current?.emit('kanban-assign-response', {
              cardId: kanbanAssignRequest.cardId,
              colId: kanbanAssignRequest.colId,
              accepted: true,
              assignerSocketId: kanbanAssignRequest.assignerSocketId,
              assigneeName: playerName.current,
              assigneeColor: (players[socketRef.current?.id ?? ''] as any)?.color,
            });
            setKanbanAssignRequest(null);
          }}
          onDecline={() => {
            playUiSound('task_decline', 1.0);
            socketRef.current?.emit('kanban-assign-response', {
              cardId: kanbanAssignRequest.cardId,
              colId: kanbanAssignRequest.colId,
              accepted: false,
              assignerSocketId: kanbanAssignRequest.assignerSocketId,
              assigneeName: playerName.current,
              cardText: kanbanAssignRequest.cardText,
            });
            setKanbanAssignRequest(null);
          }}
        />
      )}

      {/* Video overlay */}
      <VideoOverlay
        active={inMeetingZone}
        roomCode={code!}
        displayName={playerName.current}
        socketRef={socketRef}
        players={players}

      />
    </div>
  );
}
