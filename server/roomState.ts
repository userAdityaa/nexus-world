// In-memory room state manager

export interface PlayerState {
  id: string;
  name: string;
  x: number;
  y: number;
  direction: string;
  anim: string;          // current animation key, e.g. 'walk-down' or 'idle'
  color: string;         // player avatar tint hex
  characterId: string;   // e.g. 'male1', 'female3'
  inMeetingZone: boolean;
}

export interface ChatMessage {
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
  seekTo: number;      // timestamp when seek was issued
  seekTime: number;    // seconds to seek to
  startedAt: number;   // server timestamp when current track started playing
}

// ── Kanban board ─────────────────────────────────────────────────────────────
export interface KanbanCard {
  id: string;
  text: string;
  createdBy: string; // player name
  createdAt: number;
}

export interface KanbanColumn {
  id: string;   // 'todo' | 'inprogress' | 'done'
  title: string;
  cards: KanbanCard[];
}

export type KanbanState = KanbanColumn[];

// Screen share: one active share per screen slot (0-8 for 9 lobby computers)
export interface ScreenShareInfo {
  sharerSocketId: string;
  sharerName: string;
  screenIndex: number; // 0-8
}

// Desk claim: a player sitting at a focus-room desk
export interface DeskClaim {
  socketId: string;
  playerName: string;
  deskIndex: number;   // 0-5 (6 desks in focus room)
  goal: string;        // optional session goal
  durationSec: number; // total pomodoro duration in seconds
  startedAt: number;   // server timestamp (ms) when session began
  endsAt: number;      // startedAt + durationSec * 1000
}

export interface TvState {
  videoId: string;       // YouTube video ID (empty = nothing playing)
  playing: boolean;
  startedAt: number;     // server timestamp (ms) when play started
  seekTime: number;      // seconds offset when play started
  hostSocketId: string;  // who controls playback
}

export interface RoomState {
  players: Map<string, PlayerState>;
  whiteboardState: any | null;
  kanbanState: KanbanState;
  chatMessages: ChatMessage[];
  meetingZonePlayers: Set<string>;
  jukeboxState: JukeboxState;
  tvState: TvState;
  screenShares: Map<number, ScreenShareInfo>; // screenIndex -> share info
  deskClaims: Map<number, DeskClaim>;         // deskIndex -> claim
  tvSharerSocketId: string | null;            // who is screen-sharing on the TV
}

const rooms = new Map<string, RoomState>();

export function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function defaultJukeboxState(): JukeboxState {
  return {
    queue: [],
    currentIndex: -1,
    playing: false,
    seekTo: 0,
    seekTime: 0,
    startedAt: 0,
  };
}

function defaultTvState(): TvState {
  return {
    videoId: '',
    playing: false,
    startedAt: 0,
    seekTime: 0,
    hostSocketId: '',
  };
}

function defaultKanbanState(): KanbanState {
  return [
    { id: 'todo',       title: 'TO DO',       cards: [] },
    { id: 'inprogress', title: 'IN PROGRESS',  cards: [] },
    { id: 'done',       title: 'DONE',         cards: [] },
  ];
}

export function createRoom(roomId: string): RoomState {
  const state: RoomState = {
    players: new Map(),
    whiteboardState: null,
    kanbanState: defaultKanbanState(),
    chatMessages: [],
    meetingZonePlayers: new Set(),
    jukeboxState: defaultJukeboxState(),
    tvState: defaultTvState(),
    screenShares: new Map(),
    deskClaims: new Map(),
    tvSharerSocketId: null,
  };
  rooms.set(roomId, state);
  return state;
}

export function getRoom(roomId: string): RoomState | undefined {
  return rooms.get(roomId);
}

export function roomExists(roomId: string): boolean {
  return rooms.has(roomId);
}

export function addPlayer(roomId: string, socketId: string, player: PlayerState): void {
  const room = rooms.get(roomId);
  if (room) {
    room.players.set(socketId, player);
  }
}

export function removePlayer(roomId: string, socketId: string): { player?: PlayerState; freedScreens: number[]; freedDesks: number[] } {
  const room = rooms.get(roomId);
  if (room) {
    const player = room.players.get(socketId);
    room.players.delete(socketId);
    room.meetingZonePlayers.delete(socketId);
    // Free TV screen share if this socket was the sharer
    if (room.tvSharerSocketId === socketId) {
      room.tvSharerSocketId = null;
    }
    // Free any screen shares held by this socket
    const freedScreens: number[] = [];
    for (const [idx, share] of room.screenShares) {
      if (share.sharerSocketId === socketId) {
        room.screenShares.delete(idx);
        freedScreens.push(idx);
      }
    }
    // Free any desk claims held by this socket
    const freedDesks: number[] = [];
    for (const [idx, claim] of room.deskClaims) {
      if (claim.socketId === socketId) {
        room.deskClaims.delete(idx);
        freedDesks.push(idx);
      }
    }
    // Clean up empty rooms
    if (room.players.size === 0) {
      rooms.delete(roomId);
    }
    return { player, freedScreens, freedDesks };
  }
  return { freedScreens: [], freedDesks: [] };
}

// Desk claim helpers
export function claimDesk(roomId: string, claim: DeskClaim): boolean {
  const room = rooms.get(roomId);
  if (!room) return false;
  if (room.deskClaims.has(claim.deskIndex)) return false; // already claimed
  // Player can only hold one desk
  for (const [, c] of room.deskClaims) {
    if (c.socketId === claim.socketId) return false;
  }
  room.deskClaims.set(claim.deskIndex, claim);
  return true;
}

export function releaseDesk(roomId: string, socketId: string): number | null {
  const room = rooms.get(roomId);
  if (!room) return null;
  for (const [idx, claim] of room.deskClaims) {
    if (claim.socketId === socketId) {
      room.deskClaims.delete(idx);
      return idx;
    }
  }
  return null;
}

export function getDeskClaimsArray(roomId: string): DeskClaim[] {
  const room = rooms.get(roomId);
  if (!room) return [];
  return Array.from(room.deskClaims.values());
}

// Returns serializable array of active screen shares
export function getScreenSharesArray(roomId: string): ScreenShareInfo[] {
  const room = rooms.get(roomId);
  if (!room) return [];
  return Array.from(room.screenShares.values());
}

export function updatePlayerPosition(
  roomId: string,
  socketId: string,
  x: number,
  y: number,
  direction: string
): void {
  const room = rooms.get(roomId);
  if (room) {
    const player = room.players.get(socketId);
    if (player) {
      player.x = x;
      player.y = y;
      player.direction = direction;
    }
  }
}

export function addChatMessage(roomId: string, message: ChatMessage): void {
  const room = rooms.get(roomId);
  if (room) {
    room.chatMessages.push(message);
    // Keep last 200 messages
    if (room.chatMessages.length > 200) {
      room.chatMessages = room.chatMessages.slice(-200);
    }
  }
}

export function updateWhiteboardState(roomId: string, state: any): void {
  const room = rooms.get(roomId);
  if (room) {
    room.whiteboardState = state;
  }
}

export function updateKanbanState(roomId: string, state: KanbanState): void {
  const room = rooms.get(roomId);
  if (room) {
    room.kanbanState = state;
  }
}

export function setMeetingZoneStatus(roomId: string, socketId: string, inZone: boolean): number {
  const room = rooms.get(roomId);
  if (room) {
    const player = room.players.get(socketId);
    if (player) {
      player.inMeetingZone = inZone;
    }
    if (inZone) {
      room.meetingZonePlayers.add(socketId);
    } else {
      room.meetingZonePlayers.delete(socketId);
    }
    return room.meetingZonePlayers.size;
  }
  return 0;
}

export function getPlayersArray(roomId: string): PlayerState[] {
  const room = rooms.get(roomId);
  if (room) {
    return Array.from(room.players.values());
  }
  return [];
}

export function getPlayersMap(roomId: string): Record<string, PlayerState> {
  const room = rooms.get(roomId);
  if (room) {
    return Object.fromEntries(room.players);
  }
  return {};
}

export function updateTvState(roomId: string, partial: Partial<TvState>): TvState | null {
  const room = rooms.get(roomId);
  if (!room) return null;
  Object.assign(room.tvState, partial);
  return room.tvState;
}
