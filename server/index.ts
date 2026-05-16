import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import { execFile } from 'child_process';
import {
  generateRoomCode,
  createRoom,
  getRoom,
  roomExists,
  addPlayer,
  removePlayer,
  updatePlayerPosition,
  addChatMessage,
  updateWhiteboardState,
  updateKanbanState,
  setMeetingZoneStatus,
  getPlayersMap,
  getScreenSharesArray,
  claimDesk,
  releaseDesk,
  getDeskClaimsArray,
  updateTvState,
  type PlayerState,
  type ChatMessage,
  type JukeboxTrack,
  type ScreenShareInfo,
  type DeskClaim,
  type TvState,
  type KanbanState,
  type JukeboxState,
} from './roomState.js';

const app = express();
app.use(express.json());

// ── YouTube Search (yt-dlp flat-playlist) ─────────────────────────────────────
app.get('/music-search', (req, res) => {
  const q = (req.query.q as string || '').trim();
  if (!q) return res.json([]);

  // Use flat-playlist + dump-single-json — avoids bot detection that plagues --print mode
  const args = [
    `ytsearch10:${q}`,
    '--flat-playlist',
    '--dump-single-json',
    '--no-warnings',
  ];

  execFile('yt-dlp', args, { timeout: 25000 }, (err, stdout) => {
    if (err) {
      console.error('[music-search] yt-dlp error:', err.message);
      return res.json([]);
    }
    try {
      const data = JSON.parse(stdout.trim());
      const entries: any[] = data.entries || [];
      const results = entries
        .filter((e: any) => e && e.id && e.title)
        .map((e: any) => {
          // thumbnails array → pick best one, fallback to ytimg CDN
          const thumb = (e.thumbnails && e.thumbnails.length > 0)
            ? e.thumbnails[e.thumbnails.length - 1].url
            : `https://i.ytimg.com/vi/${e.id}/mqdefault.jpg`;
          return {
            videoId: e.id,
            title: e.title,
            channel: e.uploader || e.channel || '',
            thumbnail: thumb,
          };
        });
      res.json(results);
    } catch (parseErr) {
      console.error('[music-search] parse error:', parseErr);
      res.json([]);
    }
  });
});

const httpServer = createServer(app);

const io = new Server(httpServer, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
});

// ── Avatar color palette ──────────────────────────────────────────────────────
const AVATAR_COLORS = [
  '#7c3aed', '#ef4444', '#22c55e', '#3b82f6', '#f59e0b',
  '#ec4899', '#14b8a6', '#f97316', '#8b5cf6', '#06b6d4',
];
let colorIndex = 0;
function nextColor(): string {
  const c = AVATAR_COLORS[colorIndex % AVATAR_COLORS.length]!;
  colorIndex++;
  return c;
}

// Track which room each socket is in
const socketRooms = new Map<string, string>();

// Track chair assignments per room: roomId → Map<socketId, chairIndex>
const meetingSeats = new Map<string, Map<string, number>>();

io.on('connection', (socket) => {
  console.log(`[Socket] Connected: ${socket.id}`);

  // ── Create Room ─────────────────────────────────────────────────────────────
  socket.on('create-room', (callback: (data: { roomId: string }) => void) => {
    let roomId = generateRoomCode();
    while (roomExists(roomId)) {
      roomId = generateRoomCode();
    }
    createRoom(roomId);
    console.log(`[Room] Created: ${roomId}`);
    callback({ roomId });
  });

  // ── Join Room ───────────────────────────────────────────────────────────────
  // 1. Register socket into socket.io room
  // 2. Store player in server-side rooms Map
  // 3. Emit 'initial-state' ONLY to the joining socket with ALL current players
  // 4. Broadcast 'player-joined' to OTHER players in room
  socket.on(
    'join-room',
    (
      data: { roomId: string; name: string; characterId?: string },
      callback: (response: {
        success: boolean;
        error?: string;
        chatMessages?: ChatMessage[];
        whiteboardState?: any;
        kanbanState?: KanbanState;
        jukeboxState?: JukeboxState;
      }) => void
    ) => {
      const { roomId, name, characterId = 'male1' } = data;

      if (!roomExists(roomId)) {
        callback({ success: false, error: 'Room not found' });
        return;
      }

      const room = getRoom(roomId)!;

      // 1. Socket.io room join
      socket.join(roomId);
      socketRooms.set(socket.id, roomId);

      // 2. Build player state
      const player: PlayerState = {
        id: socket.id,
        name,
        x: 14 * 32 + 16,  // center of lobby
        y: 7 * 32 + 16,
        direction: 'down',
        anim: 'idle',
        color: nextColor(),
        characterId,
        inMeetingZone: false,
      };
      addPlayer(roomId, socket.id, player);

      // 3. Send 'initial-state' to ONLY the joining socket with ALL players
      //    (including themselves — the client will filter out self)
      const allPlayers = getPlayersMap(roomId);
      socket.emit('initial-state', {
        players: allPlayers,
        myId: socket.id,
      });

      // Also acknowledge the join with chat/whiteboard/jukebox data
      callback({
        success: true,
        chatMessages: room.chatMessages,
        whiteboardState: room.whiteboardState,
        kanbanState: room.kanbanState,
        jukeboxState: room.jukeboxState,
      });

      // Send current desk state to the new joiner
      socket.emit('desk-state', getDeskClaimsArray(roomId));

      // 4. Broadcast to OTHER players in this room
      socket.to(roomId).emit('player-joined', {
        id: socket.id,
        player,
      });

      console.log(`[Room ${roomId}] ${name} joined (${socket.id}) — Room Sync Active`);
    }
  );

  // ── Player Movement ─────────────────────────────────────────────────────────
  // Accepts position + direction + anim so remote clients can play correct anims
  socket.on(
    'player-move',
    (data: { x: number; y: number; direction: string; anim: string }) => {
      const roomId = socketRooms.get(socket.id);
      if (!roomId) return;

      const room = getRoom(roomId);
      if (!room) return;

      const player = room.players.get(socket.id);
      if (!player) return;

      // Update authoritative state
      player.x = data.x;
      player.y = data.y;
      player.direction = data.direction;
      player.anim = data.anim;

      // Broadcast to OTHER players in the specific room only
      socket.to(roomId).emit('player-moved', {
        id: socket.id,
        x: data.x,
        y: data.y,
        direction: data.direction,
        anim: data.anim,
      });
    }
  );

  // ── Player Stop ─────────────────────────────────────────────────────────────
  // Fired when local player stops moving — tells remotes to stop animating
  socket.on(
    'player-stop',
    (data: { x: number; y: number; direction: string }) => {
      const roomId = socketRooms.get(socket.id);
      if (!roomId) return;

      const room = getRoom(roomId);
      if (!room) return;

      const player = room.players.get(socket.id);
      if (!player) return;

      player.x = data.x;
      player.y = data.y;
      player.direction = data.direction;
      player.anim = 'idle';

      socket.to(roomId).emit('player-stopped', {
        id: socket.id,
        x: data.x,
        y: data.y,
        direction: data.direction,
      });
    }
  );

  // ── Chat Message ────────────────────────────────────────────────────────────
  socket.on('chat-message', (data: { text: string }) => {
    const roomId = socketRooms.get(socket.id);
    if (!roomId) return;

    const room = getRoom(roomId);
    if (!room) return;

    const player = room.players.get(socket.id);
    if (!player) return;

    const message: ChatMessage = {
      id: `${socket.id}-${Date.now()}`,
      sender: player.name,
      text: data.text,
      timestamp: Date.now(),
    };

    addChatMessage(roomId, message);
    // Broadcast to entire room (including sender so they see it in chat)
    io.to(roomId).emit('chat-message', message);
  });

  // ── Whiteboard ──────────────────────────────────────────────────────────────
  socket.on('whiteboard-update', (data: { state: any }) => {
    const roomId = socketRooms.get(socket.id);
    if (!roomId) return;

    updateWhiteboardState(roomId, data.state);
    socket.to(roomId).emit('whiteboard-update', { state: data.state });
  });

  // ── Kanban ──────────────────────────────────────────────────────────────────
  socket.on('kanban-update', (data: { state: any }) => {
    const roomId = socketRooms.get(socket.id);
    if (!roomId) return;
    updateKanbanState(roomId, data.state);
    socket.to(roomId).emit('kanban-update', { state: data.state });
  });

  // ── TV / Watch Together ──────────────────────────────────────────────────────
  // Client requests current TV state on join
  socket.on('tv-sync-request', () => {
    const roomId = socketRooms.get(socket.id);
    if (!roomId) return;
    const room = getRoom(roomId);
    if (!room) return;
    socket.emit('tv-state', room.tvState);
  });

  socket.on('tv-update', (data: Partial<TvState>) => {
    const roomId = socketRooms.get(socket.id);
    if (!roomId) return;
    const room = getRoom(roomId);
    if (!room) return;
    const tv = room.tvState;
    // Block if another valid host is already in the room
    if (tv.hostSocketId && tv.hostSocketId !== socket.id && room.players.has(tv.hostSocketId)) return;
    // Auto-claim host if none (covers first-click-to-play flow)
    const updated = updateTvState(roomId, { ...data, hostSocketId: socket.id });
    if (updated) io.to(roomId).emit('tv-state', updated);
  });

  socket.on('tv-host-claim', () => {
    const roomId = socketRooms.get(socket.id);
    if (!roomId) return;
    const room = getRoom(roomId);
    if (!room) return;
    const tv = room.tvState;
    // Allow claiming if no host, or previous host has left the room
    if (!tv.hostSocketId || !room.players.has(tv.hostSocketId)) {
      const updated = updateTvState(roomId, { hostSocketId: socket.id });
      // Broadcast to ALL including sender so their local state updates
      io.to(roomId).emit('tv-state', updated);
    } else {
      // Already has a valid host — just send current state back to requester
      socket.emit('tv-state', tv);
    }
  });

  // Relay assignment request to target player
  socket.on('kanban-assign-request', (data: {
    targetSocketId: string;
    cardId: string;
    colId: string;
    cardText: string;
    assignerName: string;
  }) => {
    const roomId = socketRooms.get(socket.id);
    if (!roomId) return;
    // Forward to the target socket with the assigner's socket id
    io.to(data.targetSocketId).emit('kanban-assign-request', {
      ...data,
      assignerSocketId: socket.id,
    });
  });

  // Relay assignment response — broadcast to whole room so all clients update card state
  socket.on('kanban-assign-response', (data: {
    cardId: string;
    colId: string;
    accepted: boolean;
    assignerSocketId: string;
    assigneeName: string;
    assigneeColor?: string;
    cardText?: string;
  }) => {
    const roomId = socketRooms.get(socket.id);
    if (!roomId) return;
    io.to(roomId).emit('kanban-assign-response', {
      ...data,
      assigneeSocketId: socket.id,
    });
  });

  // ── Meeting Zone ────────────────────────────────────────────────────────────
  socket.on('meeting-zone-update', (data: { inZone: boolean }) => {
    const roomId = socketRooms.get(socket.id);
    if (!roomId) return;

    const count = setMeetingZoneStatus(roomId, socket.id, data.inZone);
    // Room-scoped broadcast
    io.to(roomId).emit('meeting-zone-count', { count });
  });

  // ── WebRTC Signaling ─────────────────────────────────────────────────────────
  // A peer announces they are ready to receive offers (joined the call)
  socket.on('webrtc-join-call', () => {
    const roomId = socketRooms.get(socket.id);
    if (!roomId) return;
    const player = getRoom(roomId)?.players.get(socket.id);
    // Tell everyone else in the room that a new peer arrived (include name for labels)
    socket.to(roomId).emit('webrtc-peer-joined', { peerId: socket.id, peerName: player?.name ?? '' });
  });

  // Relay offer to a specific peer (include sender name so receiver can label the tile)
  socket.on('webrtc-offer', (data: { to: string; offer: RTCSessionDescriptionInit }) => {
    const roomId = socketRooms.get(socket.id);
    const player = roomId ? getRoom(roomId)?.players.get(socket.id) : undefined;
    io.to(data.to).emit('webrtc-offer', { from: socket.id, offer: data.offer, fromName: player?.name ?? '' });
  });

  // Relay answer to a specific peer
  socket.on('webrtc-answer', (data: { to: string; answer: RTCSessionDescriptionInit }) => {
    io.to(data.to).emit('webrtc-answer', { from: socket.id, answer: data.answer });
  });

  // Relay ICE candidate to a specific peer
  socket.on('webrtc-ice-candidate', (data: { to: string; candidate: RTCIceCandidateInit }) => {
    io.to(data.to).emit('webrtc-ice-candidate', { from: socket.id, candidate: data.candidate });
  });

  // Peer is leaving the call (not the room)
  socket.on('webrtc-leave-call', () => {
    const roomId = socketRooms.get(socket.id);
    if (!roomId) return;
    socket.to(roomId).emit('webrtc-peer-left', { peerId: socket.id });
  });

  // ── Jukebox ─────────────────────────────────────────────────────────────────

  // Client requests current jukebox state (e.g. on join)
  socket.on('jukebox-sync-request', () => {
    const roomId = socketRooms.get(socket.id);
    if (!roomId) return;
    const room = getRoom(roomId);
    if (!room) return;
    socket.emit('jukebox-state', room.jukeboxState);
  });

  // Add track to queue
  socket.on('jukebox-enqueue', (data: { track: JukeboxTrack }) => {
    const roomId = socketRooms.get(socket.id);
    if (!roomId) return;
    const room = getRoom(roomId);
    if (!room) return;
    const jb = room.jukeboxState;
    jb.queue.push(data.track);
    // Auto-start if nothing playing
    if (jb.currentIndex === -1) {
      jb.currentIndex = 0;
      jb.playing = true;
      jb.startedAt = Date.now();
    }
    io.to(roomId).emit('jukebox-state', jb);
  });

  // Play / pause toggle
  socket.on('jukebox-play-pause', (data: { playing: boolean }) => {
    const roomId = socketRooms.get(socket.id);
    if (!roomId) return;
    const room = getRoom(roomId);
    if (!room) return;
    const jb = room.jukeboxState;
    jb.playing = data.playing;
    if (data.playing) jb.startedAt = Date.now();
    io.to(roomId).emit('jukebox-state', jb);
  });

  // Skip to next track
  socket.on('jukebox-skip', () => {
    const roomId = socketRooms.get(socket.id);
    if (!roomId) return;
    const room = getRoom(roomId);
    if (!room) return;
    const jb = room.jukeboxState;
    if (jb.queue.length === 0) return;
    jb.currentIndex = (jb.currentIndex + 1) % jb.queue.length;
    jb.playing = true;
    jb.startedAt = Date.now();
    io.to(roomId).emit('jukebox-state', jb);
  });

  // Jump to specific track index
  socket.on('jukebox-select', (data: { index: number }) => {
    const roomId = socketRooms.get(socket.id);
    if (!roomId) return;
    const room = getRoom(roomId);
    if (!room) return;
    const jb = room.jukeboxState;
    if (data.index < 0 || data.index >= jb.queue.length) return;
    jb.currentIndex = data.index;
    jb.playing = true;
    jb.startedAt = Date.now();
    io.to(roomId).emit('jukebox-state', jb);
  });

  // Remove track from queue
  socket.on('jukebox-remove', (data: { index: number }) => {
    const roomId = socketRooms.get(socket.id);
    if (!roomId) return;
    const room = getRoom(roomId);
    if (!room) return;
    const jb = room.jukeboxState;
    if (data.index < 0 || data.index >= jb.queue.length) return;
    jb.queue.splice(data.index, 1);
    // Adjust current index
    if (jb.queue.length === 0) {
      jb.currentIndex = -1;
      jb.playing = false;
    } else if (data.index < jb.currentIndex) {
      jb.currentIndex = Math.max(0, jb.currentIndex - 1);
    } else if (data.index === jb.currentIndex) {
      if (jb.currentIndex >= jb.queue.length) {
        jb.currentIndex = 0;
      }
      jb.playing = jb.queue.length > 0;
      if (jb.playing) jb.startedAt = Date.now();
    }
    io.to(roomId).emit('jukebox-state', jb);
  });

  // Track ended — advance queue
  socket.on('jukebox-track-ended', () => {
    const roomId = socketRooms.get(socket.id);
    if (!roomId) return;
    const room = getRoom(roomId);
    if (!room) return;
    const jb = room.jukeboxState;
    if (jb.queue.length === 0) return;
    jb.currentIndex = (jb.currentIndex + 1) % jb.queue.length;
    jb.playing = true;
    jb.startedAt = Date.now();
    io.to(roomId).emit('jukebox-state', jb);
  });

  // ── Screen Share ────────────────────────────────────────────────────────────

  // Broadcaster starts sharing on a specific screen slot
  socket.on('screenshare-start', (data: { screenIndex: number }) => {
    const roomId = socketRooms.get(socket.id);
    if (!roomId) return;
    const room = getRoom(roomId);
    if (!room) return;
    const player = room.players.get(socket.id);
    if (!player) return;

    // Only one sharer per screen at a time
    if (room.screenShares.has(data.screenIndex)) return;

    const info: ScreenShareInfo = {
      sharerSocketId: socket.id,
      sharerName: player.name,
      screenIndex: data.screenIndex,
    };
    room.screenShares.set(data.screenIndex, info);

    // Tell everyone in the room about the new share
    io.to(roomId).emit('screenshare-state', getScreenSharesArray(roomId));
  });

  // Broadcaster stops sharing
  socket.on('screenshare-stop', (data: { screenIndex: number }) => {
    const roomId = socketRooms.get(socket.id);
    if (!roomId) return;
    const room = getRoom(roomId);
    if (!room) return;
    const share = room.screenShares.get(data.screenIndex);
    if (!share || share.sharerSocketId !== socket.id) return;
    room.screenShares.delete(data.screenIndex);
    io.to(roomId).emit('screenshare-state', getScreenSharesArray(roomId));
    // Tell all viewers on this screen to close
    io.to(roomId).emit('screenshare-ended', { screenIndex: data.screenIndex });
  });

  // WebRTC signalling for screen share (separate from meeting room WebRTC)
  socket.on('screenshare-offer', (data: { to: string; offer: RTCSessionDescriptionInit; screenIndex: number }) => {
    io.to(data.to).emit('screenshare-offer', { from: socket.id, offer: data.offer, screenIndex: data.screenIndex });
  });

  socket.on('screenshare-answer', (data: { to: string; answer: RTCSessionDescriptionInit; screenIndex: number }) => {
    io.to(data.to).emit('screenshare-answer', { from: socket.id, answer: data.answer, screenIndex: data.screenIndex });
  });

  socket.on('screenshare-ice', (data: { to: string; candidate: RTCIceCandidateInit; screenIndex: number }) => {
    io.to(data.to).emit('screenshare-ice', { from: socket.id, candidate: data.candidate, screenIndex: data.screenIndex });
  });

  // Viewer requests to connect to current sharer's stream
  socket.on('screenshare-view-request', (data: { screenIndex: number }) => {
    const roomId = socketRooms.get(socket.id);
    if (!roomId) return;
    const room = getRoom(roomId);
    if (!room) return;
    const share = room.screenShares.get(data.screenIndex);
    if (!share) return;
    // Tell the sharer that a viewer wants to connect
    io.to(share.sharerSocketId).emit('screenshare-viewer-joined', {
      viewerSocketId: socket.id,
      screenIndex: data.screenIndex,
    });
  });

  // Viewer disconnects from a stream
  socket.on('screenshare-view-leave', (data: { screenIndex: number; sharerSocketId: string }) => {
    io.to(data.sharerSocketId).emit('screenshare-viewer-left', {
      viewerSocketId: socket.id,
      screenIndex: data.screenIndex,
    });
  });

  // Client requests current screen share state
  // ── Desk Claim ──────────────────────────────────────────────────────────────
  socket.on('desk-claim', (data: { deskIndex: number; goal: string; durationSec: number }) => {
    const roomId = socketRooms.get(socket.id);
    if (!roomId) return;
    const room = getRoom(roomId);
    if (!room) return;
    const player = room.players.get(socket.id);
    if (!player) return;

    const now = Date.now();
    const claim: DeskClaim = {
      socketId: socket.id,
      playerName: player.name,
      deskIndex: data.deskIndex,
      goal: data.goal || '',
      durationSec: data.durationSec,
      startedAt: now,
      endsAt: now + data.durationSec * 1000,
    };

    const success = claimDesk(roomId, claim);
    if (success) {
      io.to(roomId).emit('desk-state', getDeskClaimsArray(roomId));
      socket.emit('desk-claim-ack', { success: true, claim });
    } else {
      socket.emit('desk-claim-ack', { success: false });
    }
  });

  socket.on('desk-release', () => {
    const roomId = socketRooms.get(socket.id);
    if (!roomId) return;
    const freedIdx = releaseDesk(roomId, socket.id);
    if (freedIdx !== null) {
      io.to(roomId).emit('desk-state', getDeskClaimsArray(roomId));
    }
  });

  socket.on('desk-sync', () => {
    const roomId = socketRooms.get(socket.id);
    if (!roomId) return;
    socket.emit('desk-state', getDeskClaimsArray(roomId));
  });

  socket.on('screenshare-sync', () => {
    const roomId = socketRooms.get(socket.id);
    if (!roomId) return;
    socket.emit('screenshare-state', getScreenSharesArray(roomId));
  });

  // ── Meeting Room Screen Share (WebRTC signalling) ───────────────────────────

  // Broadcaster notifies all peers in the meeting zone that they're starting to share
  socket.on('meeting-screenshare-start', () => {
    const roomId = socketRooms.get(socket.id);
    if (!roomId) return;
    socket.to(roomId).emit('meeting-screenshare-start', { from: socket.id });
  });

  // Broadcaster sends an offer to a specific peer
  socket.on('meeting-screenshare-offer', (data: { to: string; offer: RTCSessionDescriptionInit }) => {
    io.to(data.to).emit('meeting-screenshare-offer', { from: socket.id, offer: data.offer });
  });

  // Viewer sends answer back to broadcaster
  socket.on('meeting-screenshare-answer', (data: { to: string; answer: RTCSessionDescriptionInit }) => {
    io.to(data.to).emit('meeting-screenshare-answer', { from: socket.id, answer: data.answer });
  });

  // ICE candidates in both directions
  socket.on('meeting-screenshare-ice', (data: { to: string; candidate: RTCIceCandidateInit }) => {
    io.to(data.to).emit('meeting-screenshare-ice', { from: socket.id, candidate: data.candidate });
  });

  // Broadcaster stopped sharing — tell everyone in the room
  socket.on('meeting-screenshare-stop', () => {
    const roomId = socketRooms.get(socket.id);
    if (!roomId) return;
    socket.to(roomId).emit('meeting-screenshare-stop', { from: socket.id });
  });

  // ── TV Screen Share (WebRTC signalling) ─────────────────────────────────────
  // Separate namespace (tv-screenshare-*) to avoid collisions with desk/meeting screenshare

  socket.on('tv-screenshare-start', () => {
    const roomId = socketRooms.get(socket.id);
    if (!roomId) return;
    const room = getRoom(roomId);
    if (!room) return;
    room.tvSharerSocketId = socket.id;
    socket.to(roomId).emit('tv-screenshare-start', { from: socket.id });
  });

  socket.on('tv-screenshare-stop', () => {
    const roomId = socketRooms.get(socket.id);
    if (!roomId) return;
    const room = getRoom(roomId);
    if (room && room.tvSharerSocketId === socket.id) {
      room.tvSharerSocketId = null;
    }
    socket.to(roomId).emit('tv-screenshare-stop', { from: socket.id });
  });

  // Sync: let late-joining clients query who's currently sharing on TV
  socket.on('tv-screenshare-sync', () => {
    const roomId = socketRooms.get(socket.id);
    if (!roomId) return;
    const room = getRoom(roomId);
    socket.emit('tv-screenshare-state', { sharerSocketId: room?.tvSharerSocketId ?? null });
  });

  socket.on('tv-screenshare-offer', (data: { to: string; offer: RTCSessionDescriptionInit }) => {
    io.to(data.to).emit('tv-screenshare-offer', { from: socket.id, offer: data.offer });
  });

  socket.on('tv-screenshare-answer', (data: { to: string; answer: RTCSessionDescriptionInit }) => {
    io.to(data.to).emit('tv-screenshare-answer', { from: socket.id, answer: data.answer });
  });

  socket.on('tv-screenshare-ice', (data: { to: string; candidate: RTCIceCandidateInit }) => {
    io.to(data.to).emit('tv-screenshare-ice', { from: socket.id, candidate: data.candidate });
  });

  // Viewer requests to connect — tells broadcaster a viewer is ready
  socket.on('tv-screenshare-viewer-joined', (data: { to: string }) => {
    io.to(data.to).emit('tv-screenshare-viewer-joined', { from: socket.id });
  });

  // Viewer left — broadcaster can clean up the peer connection
  socket.on('tv-screenshare-viewer-left', (data: { to: string }) => {
    io.to(data.to).emit('tv-screenshare-viewer-left', { from: socket.id });
  });

  // ── Meeting Chair Seating ────────────────────────────────────────────────────
  // Track which chair each socket occupies (per room)
  // roomId → Map<socketId, chairIndex>
  socket.on('meeting-seat', () => {
    const roomId = socketRooms.get(socket.id);
    if (!roomId) return;

    // Allocate a chair: find the first unused slot 0-7
    if (!meetingSeats.has(roomId)) meetingSeats.set(roomId, new Map());
    const roomSeats = meetingSeats.get(roomId)!;

    // Already seated? don't reassign
    if (roomSeats.has(socket.id)) return;

    let chairIndex = 0;
    const taken = new Set(roomSeats.values());
    while (taken.has(chairIndex) && chairIndex < 8) chairIndex++;

    roomSeats.set(socket.id, chairIndex);

    // Broadcast to ALL in room (including sender so they self-seat)
    io.to(roomId).emit('meeting-seat-update', { socketId: socket.id, chairIndex });
  });

  socket.on('meeting-unseat', () => {
    const roomId = socketRooms.get(socket.id);
    if (!roomId) return;
    meetingSeats.get(roomId)?.delete(socket.id);
    io.to(roomId).emit('meeting-seat-update', { socketId: socket.id, chairIndex: null });
  });

  // ── Disconnect ──────────────────────────────────────────────────────────────
  socket.on('disconnect', () => {
    const roomId = socketRooms.get(socket.id);
    if (roomId) {
      const { player, freedScreens, freedDesks } = removePlayer(roomId, socket.id);
      socketRooms.delete(socket.id);

      socket.to(roomId).emit('player-left', { id: socket.id });
      socket.to(roomId).emit('webrtc-peer-left', { peerId: socket.id });

      // If the disconnected player was TV screen-sharing, notify room
      // (removePlayer already cleared tvSharerSocketId)
      socket.to(roomId).emit('tv-screenshare-stop', { from: socket.id });

      // If the disconnected player was sharing any screen, notify room
      if (freedScreens.length > 0) {
        io.to(roomId).emit('screenshare-state', getScreenSharesArray(roomId));
        for (const idx of freedScreens) {
          io.to(roomId).emit('screenshare-ended', { screenIndex: idx });
        }
      }

      // If the disconnected player held a desk, release it
      if (freedDesks.length > 0) {
        io.to(roomId).emit('desk-state', getDeskClaimsArray(roomId));
      }

      // Release any meeting chair
      if (meetingSeats.get(roomId)?.has(socket.id)) {
        meetingSeats.get(roomId)!.delete(socket.id);
        socket.to(roomId).emit('meeting-seat-update', { socketId: socket.id, chairIndex: null });
      }

      const room = getRoom(roomId);
      if (room) {
        io.to(roomId).emit('meeting-zone-count', { count: room.meetingZonePlayers.size });
      }

      console.log(`[Room ${roomId}] ${player?.name ?? 'Unknown'} left (${socket.id})`);
    }
    console.log(`[Socket] Disconnected: ${socket.id}`);
  });
});

const PORT = parseInt(process.env.SOCKET_PORT || '3001', 10);
httpServer.listen(PORT, () => {
  console.log(`[Socket.io] Server running on port ${PORT}`);
});
