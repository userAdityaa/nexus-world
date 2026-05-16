import { useEffect, useRef, useState, useCallback } from 'react';
import { Socket } from 'socket.io-client';
import { connectSocket, disconnectSocket } from '../lib/socket';

export interface PlayerState {
  id: string;
  name: string;
  x: number;
  y: number;
  direction: string;
  anim: string;
  color: string;
  characterId: string;
  inMeetingZone: boolean;
}

interface ChatMessage {
  id: string;
  sender: string;
  text: string;
  timestamp: number;
}

export interface JukeboxTrack {
  videoId: string;
  title: string;
  channel: string;
  thumbnail: string;
  addedBy: string;
}

export interface JukeboxState {
  queue: JukeboxTrack[];
  currentIndex: number;
  playing: boolean;
  seekTo: number;
  seekTime: number;
  startedAt: number;
}

const defaultJukeboxState = (): JukeboxState => ({
  queue: [],
  currentIndex: -1,
  playing: false,
  seekTo: 0,
  seekTime: 0,
  startedAt: 0,
});

export interface ScreenShareInfo {
  sharerSocketId: string;
  sharerName: string;
  screenIndex: number;
}

export interface DeskClaim {
  socketId: string;
  playerName: string;
  deskIndex: number;
  goal: string;
  durationSec: number;
  startedAt: number;
  endsAt: number;
}

export function useSocket() {
  const socketRef = useRef<Socket | null>(null);
  const [connected, setConnected] = useState(false);
  const [players, setPlayers] = useState<Record<string, PlayerState>>({});
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [meetingZoneCount, setMeetingZoneCount] = useState(0);
  const [whiteboardState, setWhiteboardState] = useState<any>(null);
  const [kanbanState, setKanbanState] = useState<any[]>([
    { id: 'todo',       title: 'TO DO',      cards: [] },
    { id: 'inprogress', title: 'IN PROGRESS', cards: [] },
    { id: 'done',       title: 'DONE',        cards: [] },
  ]);
  const [jukeboxState, setJukeboxState] = useState<JukeboxState>(defaultJukeboxState());
  const [screenShares, setScreenShares] = useState<ScreenShareInfo[]>([]);
  const [deskClaims, setDeskClaims] = useState<DeskClaim[]>([]);

  useEffect(() => {
    const socket = connectSocket();
    socketRef.current = socket;

    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));

    // ── Initial State ─────────────────────────────────────────────────────────
    socket.on('initial-state', (data: { players: Record<string, PlayerState>; myId: string }) => {
      setPlayers(data.players);
      console.log('Room Sync Active');
    });

    // ── Player Joined ─────────────────────────────────────────────────────────
    socket.on('player-joined', (data: { id: string; player: PlayerState }) => {
      setPlayers((prev) => ({ ...prev, [data.id]: data.player }));
    });

    // ── Player Left ───────────────────────────────────────────────────────────
    socket.on('player-left', (data: { id: string }) => {
      setPlayers((prev) => {
        const next = { ...prev };
        delete next[data.id];
        return next;
      });
    });

    // ── Player Moved ──────────────────────────────────────────────────────────
    socket.on('player-moved', (data: { id: string; x: number; y: number; direction: string; anim: string }) => {
      setPlayers((prev) => {
        if (!prev[data.id]) return prev;
        return {
          ...prev,
          [data.id]: { ...prev[data.id], x: data.x, y: data.y, direction: data.direction, anim: data.anim },
        };
      });
    });

    // ── Player Stopped ────────────────────────────────────────────────────────
    socket.on('player-stopped', (data: { id: string; x: number; y: number; direction: string }) => {
      setPlayers((prev) => {
        if (!prev[data.id]) return prev;
        return {
          ...prev,
          [data.id]: { ...prev[data.id], x: data.x, y: data.y, direction: data.direction, anim: 'idle' },
        };
      });
    });

    // ── Chat ──────────────────────────────────────────────────────────────────
    socket.on('chat-message', (msg: ChatMessage) => {
      setChatMessages((prev) => [...prev, msg]);
    });

    // ── Meeting Zone ──────────────────────────────────────────────────────────
    socket.on('meeting-zone-count', (data: { count: number }) => {
      setMeetingZoneCount(data.count);
    });

    // ── Whiteboard ────────────────────────────────────────────────────────────
    socket.on('whiteboard-update', (data: { state: any }) => {
      setWhiteboardState(data.state);
    });

    // ── Jukebox ───────────────────────────────────────────────────────────────
    socket.on('jukebox-state', (state: JukeboxState) => {
      setJukeboxState(state);
    });

    // ── Screen Share ──────────────────────────────────────────────────────────
    socket.on('screenshare-state', (shares: ScreenShareInfo[]) => {
      setScreenShares(shares);
    });

    // ── Kanban ────────────────────────────────────────────────────────────────
    socket.on('kanban-update', (data: { state: any[] }) => {
      setKanbanState(data.state);
    });

    // ── Desk Claims ───────────────────────────────────────────────────────────
    socket.on('desk-state', (claims: DeskClaim[]) => {
      setDeskClaims(claims);
    });

    return () => {
      disconnectSocket();
    };
  }, []);

  const createRoom = useCallback((): Promise<string> => {
    return new Promise((resolve) => {
      socketRef.current?.emit('create-room', (data: { roomId: string }) => {
        resolve(data.roomId);
      });
    });
  }, []);

  const joinRoom = useCallback(
    (
      roomId: string,
      name: string,
      characterId?: string
    ): Promise<{
      success: boolean;
      error?: string;
      chatMessages?: ChatMessage[];
      whiteboardState?: any;
      jukeboxState?: JukeboxState;
    }> => {
      return new Promise((resolve) => {
        socketRef.current?.emit('join-room', { roomId, name, characterId }, (response: any) => {
          if (response.success) {
            setChatMessages(response.chatMessages || []);
            setWhiteboardState(response.whiteboardState || null);
            if (response.jukeboxState) setJukeboxState(response.jukeboxState);
          if (response.kanbanState) setKanbanState(response.kanbanState);
          }
          resolve(response);
        });
      });
    },
    []
  );

  const sendChatMessage = useCallback((text: string) => {
    socketRef.current?.emit('chat-message', { text });
  }, []);

  const sendWhiteboardUpdate = useCallback((state: any) => {
    socketRef.current?.emit('whiteboard-update', { state });
  }, []);

  const sendKanbanUpdate = useCallback((state: any[]) => {
    // Update local state immediately (optimistic) — server only echoes to others
    setKanbanState(state);
    socketRef.current?.emit('kanban-update', { state });
  }, []);

  const updateMeetingZone = useCallback((inZone: boolean) => {
    socketRef.current?.emit('meeting-zone-update', { inZone });
  }, []);

  // ── Jukebox actions ─────────────────────────────────────────────────────────
  const jukeboxEnqueue = useCallback((track: JukeboxTrack) => {
    socketRef.current?.emit('jukebox-enqueue', { track });
  }, []);

  const jukeboxPlayPause = useCallback((playing: boolean) => {
    socketRef.current?.emit('jukebox-play-pause', { playing });
  }, []);

  const jukeboxSkip = useCallback(() => {
    socketRef.current?.emit('jukebox-skip');
  }, []);

  const jukeboxSelect = useCallback((index: number) => {
    socketRef.current?.emit('jukebox-select', { index });
  }, []);

  const jukeboxRemove = useCallback((index: number) => {
    socketRef.current?.emit('jukebox-remove', { index });
  }, []);

  const jukeboxTrackEnded = useCallback(() => {
    socketRef.current?.emit('jukebox-track-ended');
  }, []);

  const jukeboxSyncRequest = useCallback(() => {
    socketRef.current?.emit('jukebox-sync-request');
  }, []);

  // ── Screen Share actions ────────────────────────────────────────────────────
  const screenShareStart = useCallback((screenIndex: number) => {
    socketRef.current?.emit('screenshare-start', { screenIndex });
  }, []);

  const screenShareStop = useCallback((screenIndex: number) => {
    socketRef.current?.emit('screenshare-stop', { screenIndex });
  }, []);

  const screenShareViewRequest = useCallback((screenIndex: number) => {
    socketRef.current?.emit('screenshare-view-request', { screenIndex });
  }, []);

  const screenShareViewLeave = useCallback((screenIndex: number, sharerSocketId: string) => {
    socketRef.current?.emit('screenshare-view-leave', { screenIndex, sharerSocketId });
  }, []);

  const screenShareSyncRequest = useCallback(() => {
    socketRef.current?.emit('screenshare-sync');
  }, []);

  // ── Desk Claim actions ──────────────────────────────────────────────────────
  const deskClaim = useCallback(
    (deskIndex: number, goal: string, durationSec: number): Promise<{ success: boolean; claim?: DeskClaim }> => {
      return new Promise((resolve) => {
        socketRef.current?.emit('desk-claim', { deskIndex, goal, durationSec });
        socketRef.current?.once('desk-claim-ack', (resp: { success: boolean; claim?: DeskClaim }) => {
          resolve(resp);
        });
      });
    },
    []
  );

  const deskRelease = useCallback(() => {
    socketRef.current?.emit('desk-release');
  }, []);

  const deskSyncRequest = useCallback(() => {
    socketRef.current?.emit('desk-sync');
  }, []);

  const sendScreenShareOffer = useCallback((to: string, offer: RTCSessionDescriptionInit, screenIndex: number) => {
    socketRef.current?.emit('screenshare-offer', { to, offer, screenIndex });
  }, []);

  const sendScreenShareAnswer = useCallback((to: string, answer: RTCSessionDescriptionInit, screenIndex: number) => {
    socketRef.current?.emit('screenshare-answer', { to, answer, screenIndex });
  }, []);

  const sendScreenShareIce = useCallback((to: string, candidate: RTCIceCandidateInit, screenIndex: number) => {
    socketRef.current?.emit('screenshare-ice', { to, candidate, screenIndex });
  }, []);

  return {
    socketRef,
    connected,
    players,
    chatMessages,
    meetingZoneCount,
    whiteboardState,
    kanbanState,
    jukeboxState,
    screenShares,
    deskClaims,
    createRoom,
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
    screenShareStart,
    screenShareStop,
    screenShareViewRequest,
    screenShareViewLeave,
    screenShareSyncRequest,
    sendScreenShareOffer,
    sendScreenShareAnswer,
    sendScreenShareIce,
    deskClaim,
    deskRelease,
    deskSyncRequest,
  };
}
