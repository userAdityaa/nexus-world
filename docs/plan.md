# Nexus World — Full-Stack 2D Virtual Space

## What This Is
A real-time collaborative 2D virtual office (Gather.town-style) where users create/join rooms, walk around a pixel-art office with their avatar, use a shared whiteboard, video chat in meeting zones, and hear spatial audio — all synced via WebSockets.

---

## Architecture

### Runtime & Framework
- **Scaffold**: `app_init` to create the Runable monorepo (React + Vite + Tailwind + Hono API)
- **Real-time layer**: Dedicated Socket.io server running on a separate port (3001). Vite proxies `/socket.io` to it during dev. In production, both are behind the same origin.
- **Game engine**: Phaser 3 embedded in a React component via `useRef` — pixel-art config (`pixelArt: true`, `antialias: false`)
- **Whiteboard**: `tldraw` package (React component), state synced through Socket.io
- **Video**: Jitsi Meet Iframe API (external `meet.jit.si` domain, free tier)

### Why Socket.io instead of Hono WebSocket?
The spec requires room management (`socket.join`), broadcasting, and persistent room state — all native Socket.io primitives. Hono's WS helper doesn't have these. A separate Socket.io process is cleaner.

---

## Step-by-Step Build Plan

### Phase 1: Scaffold & Dependencies
1. `app_init` — create project at `/home/user/nexus-world`
2. Install extra deps in `packages/web`:
   - **Frontend**: `phaser`, `tldraw`, `socket.io-client`
   - **Backend (new server file)**: `socket.io`, `express` (minimal HTTP for Socket.io to attach to)
3. Add Vite proxy config for `/socket.io` → `http://localhost:3001`

### Phase 2: Socket.io Server (`packages/web/src/server/`)
**Files:**
- `packages/web/src/server/index.ts` — Express + Socket.io server on port 3001
- `packages/web/src/server/roomState.ts` — In-memory room state manager

**Room State Object:**
```ts
type RoomState = {
  players: Map<socketId, { id, name, x, y, direction, inMeetingZone }>
  whiteboardState: TldrawSnapshot | null  // full tldraw document
  chatMessages: { sender, text, timestamp }[]
}
```

**Socket Events:**
| Event | Direction | Purpose |
|-------|-----------|---------|
| `create-room` | C→S | Generate 6-char code, init room state |
| `join-room` | C→S | Join room, receive full state |
| `player-move` | C→S→All | Broadcast position + direction |
| `player-disconnect` | S→All | Remove player from state |
| `chat-message` | C→S→All | Broadcast chat |
| `whiteboard-update` | C→S→All | Sync tldraw document changes |
| `whiteboard-state` | S→C | Send full whiteboard on join |
| `meeting-zone-enter` | C→S→All | Notify meeting zone occupancy |
| `meeting-zone-leave` | C→S→All | Notify meeting zone exit |

### Phase 3: Landing Page (`packages/web/src/web/pages/index.tsx`)
- Clean UI: app name, display name input, "Create Room" button, "Join Room" + room code input
- On create: socket emits `create-room`, gets back 6-char code, navigates to `/room/:code`
- On join: validates code, navigates to `/room/:code`
- Design: pixel-art aesthetic with Tailwind — dark slate background, pixelated heading font

### Design Direction (from reference image)
Visual style modeled after Gather.town:
- **Nametags**: Dark rounded pill badges above sprites — green dot `●` for local player ("You"), lock icon `🔒` for others. White text on dark `#1a1a2e` background, `border-radius: 999px`.
- **Chat bubbles**: Small `💬` speech bubble icon next to players who recently chatted.
- **Zone labels**: Subtle rounded label floating above each room area (e.g. "Meeting Room", "Focus Room", "Lobby"). Semi-transparent background.
- **Room structure**: Distinct rooms with colored carpet floors (purple/blue for special rooms, grey for work zones), beige/cream walls with shadow depth.
- **Furniture density**: Rich — desks with monitors, office chairs, potted plants, bookshelves, couches, whiteboards. Multiple furniture sprites per room to feel lived-in.
- **Wall style**: Thick walls with subtle drop shadow to give depth. Rooms clearly bordered and separated by corridors/doorways.
- **Color palette**: Warm beige (#F5E6CA) for floors, slate purple (#8B7EC8) for carpet zones, grey (#A8A8A8) for desk areas, green (#6B8F3C) for outdoor/plant accents.

### Phase 4: Game Page & Phaser Setup (`packages/web/src/web/pages/room.tsx`)
**Layout (Flexbox with Tailwind):**
```
┌──────────────────────────────────┬─┬──────────┐
│                                  │◀│ Sidebar  │  ← Toggle btn
│         Phaser Canvas            │ │ - Online │
│         (fills remaining space)  │ │ - Chat   │  ← 320px, collapsible
│                                  │ │          │
├──────────────────────────────────┴─┴──────────┤
│  Bottom HUD: Mute | Camera | Room Code        │
└───────────────────────────────────────────────┘

Collapsed:
┌──────────────────────────────────────────┬─┐
│                                          │▶│  ← Toggle btn only
│         Phaser Canvas (100% width)       │ │
│                                          │ │
├──────────────────────────────────────────┴─┤
│  Bottom HUD: Mute | Camera | Room Code     │
└────────────────────────────────────────────┘
```

**Phaser Config:**
```ts
{
  type: Phaser.AUTO,
  pixelArt: true,
  antialias: false,
  physics: { default: 'arcade', arcade: { gravity: { y: 0 } } },
  scale: { mode: Phaser.Scale.RESIZE, parent: 'phaser-container' }
}
```

### Phase 5: Tilemap & Level Design (`packages/web/src/web/game/scenes/MainScene.ts`)
**Assets:**
- Tileset: `https://labs.phaser.io/assets/tilemaps/tiles/office.png` (extruded office tiles)
- Character: `https://labs.phaser.io/assets/sprites/chara_hero.png` (32x32 frames)
- Rain audio: `https://labs.phaser.io/assets/audio/ambience/rain.mp3`

**Map Construction (programmatic — no JSON tilemap needed):**
Build the map directly in code using `this.make.tilemap({ tileWidth: 32, tileHeight: 32, width: 40, height: 30 })`:

| Zone | Tiles | Coordinates (approx) |
|------|-------|----------------------|
| **Lobby** | Open floor, walls on perimeter, spawn at center | (0,0) → (40,15) top half |
| **Meeting Room** | Bordered room, tables, whiteboard sprite | (28,0) → (40,12) top-right |
| **Focus Room** | Enclosed room, distinct floor, cozy | (0,18) → (14,30) bottom-left |

**Collision:** Walls and furniture tiles get `setCollision()`. Player physics body collides with collision layer.

### Phase 6: Character Sprites & Animation
**Spritesheet loading:**
```ts
this.load.spritesheet('hero', URL, { frameWidth: 32, frameHeight: 32 })
```

**Animations (4 directions):**
- `walk-down`: frames 0-2
- `walk-left`: frames 12-14
- `walk-right`: frames 24-26  
- `walk-up`: frames 36-38

(Frame indices adjusted based on actual chara_hero.png layout)

**Nametags:** Phaser `Text` object anchored above sprite, bitmap-style font, updated every frame to follow player position.

### Phase 7: Networking — Player Sync
**Local player:**
- Arrow key input → update local position → emit `player-move` at 15Hz (throttled)
- Smooth local movement at 60fps, network sends at lower rate

**Remote players:**
- On `player-move` from server → store target position
- Every frame: lerp remote sprite toward target position (interpolation factor ~0.15)
- Update walk animation direction based on movement delta

### Phase 8: Focus Guard (Input Management)
**Critical rule:** Arrow keys move character. WASD reserved for typing.

```ts
// When chat/whiteboard focused:
this.scene.input.keyboard.enabled = false

// When game canvas focused:
this.scene.input.keyboard.enabled = true
```

Implemented via React state callback → Phaser scene reference.

### Phase 9: Collaborative Whiteboard
**Trigger:** "Press E to Interact" notification when player is within 64px of whiteboard sprite.

**Overlay:** Full-screen React overlay with `<Tldraw>` component.
- On open: fetch full whiteboard state from server via `whiteboard-state` event
- On change: debounced `whiteboard-update` emits to server (100ms)
- Server stores latest snapshot, broadcasts to all clients in room
- On close: re-enable keyboard input

### Phase 10: Video Communication (Jitsi)
**Trigger:** Server tracks which players are in the Meeting Room zone. When ≥2 players are in zone, server emits `meeting-started` with a Jitsi room name (`nexus-{roomCode}`).

**Implementation:**
- Load Jitsi Iframe API from `https://meet.jit.si/external_api.js`
- Create overlay div, instantiate `JitsiMeetExternalAPI` with:
  - `roomName: nexus-{roomCode}`
  - `userInfo: { displayName }`
  - Toolbar: minimal (mute, camera, hangup)
- When player leaves zone or <2 players remain → destroy Jitsi instance

### Phase 11: Spatial Audio
**Focus Room rain ambient:**
```ts
this.rainSound = this.sound.add('rain', { loop: true, volume: 0 })
this.rainSound.play()

// In update():
if (playerInFocusZone) {
  this.rainSound.volume = Phaser.Math.Linear(this.rainSound.volume, 0.5, 0.05)
} else {
  this.rainSound.volume = Phaser.Math.Linear(this.rainSound.volume, 0, 0.05)
}
```

### Phase 12: UI Components (React + Tailwind)
**Sidebar (`components/Sidebar.tsx`) — COLLAPSIBLE:**
- Toggle button (chevron icon) on the left edge of the sidebar to collapse/expand
- Collapsed state: sidebar slides off-screen to the right, game canvas expands to fill 100% width
- Expanded state: sidebar takes ~320px on the right
- Smooth CSS transition (`transform: translateX()` + `width` transition, 200ms ease)
- Two sections inside:
  - **"Who's Online"** (top): Player list with colored dot (green = you, white = others), display names
  - **"Chat"** (bottom, flex-grow): Message list with sender name + timestamp, auto-scroll to bottom, text input at bottom
- Click on chat input → `onFocus` disables Phaser keyboard; `onBlur` re-enables it
- Persist collapsed state in `localStorage`

**HUD (`components/HUD.tsx`):**
- Bottom bar: Mute/Unmute toggle, Camera On/Off toggle, Room Code display (click to copy with tooltip feedback)
- Semi-transparent dark background, pill-shaped buttons matching the Gather.town nametag aesthetic

**Notifications (`components/Notification.tsx`):**
- "Press E to Interact" toast near bottom-center when near whiteboard
- Animated fade-in/fade-out, dark pill badge style matching nametags

---

## File Structure (New/Modified)
```
packages/web/
├── src/
│   ├── server/                          # NEW — Socket.io server
│   │   ├── index.ts                     # Express + Socket.io setup
│   │   └── roomState.ts                 # In-memory room state
│   ├── web/
│   │   ├── pages/
│   │   │   ├── index.tsx                # MODIFY — Landing page
│   │   │   └── room.tsx                 # NEW — Game room page
│   │   ├── game/                        # NEW — Phaser game module
│   │   │   ├── config.ts               # Phaser config
│   │   │   ├── scenes/
│   │   │   │   └── MainScene.ts         # Main game scene
│   │   │   └── entities/
│   │   │       ├── Player.ts            # Local player
│   │   │       └── RemotePlayer.ts      # Networked player
│   │   ├── components/
│   │   │   ├── GameCanvas.tsx           # Phaser ↔ React bridge
│   │   │   ├── Sidebar.tsx              # Chat + online list
│   │   │   ├── HUD.tsx                  # Bottom toolbar
│   │   │   ├── WhiteboardOverlay.tsx    # Tldraw overlay
│   │   │   ├── VideoOverlay.tsx         # Jitsi overlay
│   │   │   └── Notification.tsx         # Interaction prompts
│   │   ├── hooks/
│   │   │   ├── useSocket.ts             # Socket.io client hook
│   │   │   └── useGameEvents.ts         # Phaser ↔ React events
│   │   └── lib/
│   │       └── socket.ts               # Socket.io client singleton
│   └── api/
│       └── index.ts                     # MODIFY — add health route only
├── vite.config.ts                       # MODIFY — add socket.io proxy
└── design.md                            # NEW — design system doc
```

---

## Dev Workflow
1. `bun run dev` — starts Vite (frontend + Hono API)
2. Separate script: `bun run src/server/index.ts` — starts Socket.io server on 3001
3. Vite proxies `/socket.io` → `localhost:3001`
4. Both run via a single `bun run dev` script (using concurrently or a custom turborepo task)

---

## Verification Checklist
- [ ] Landing page: create room → get 6-char code → navigate to room
- [ ] Landing page: join room with code → enter same room
- [ ] Character renders with pixel-art crispness, walks 4 directions
- [ ] Nametag visible above sprite
- [ ] Multiple browser tabs show each other's avatars moving in real-time
- [ ] Remote player movement is smooth (interpolated, no jitter)
- [ ] Arrow keys move character; WASD types in chat without moving sprite
- [ ] Tilemap has lobby, meeting room, focus room with collision walls
- [ ] Whiteboard opens on 'E' near whiteboard object
- [ ] Whiteboard strokes sync in real-time across all clients
- [ ] Whiteboard state persists on refresh/late join
- [ ] Jitsi video activates when ≥2 players in meeting zone
- [ ] Rain audio fades in/out in focus room
- [ ] Chat messages broadcast to all room members
- [ ] "Who's Online" updates on join/leave
- [ ] Room code is copyable from HUD

---

## Risks & Mitigations
| Risk | Mitigation |
|------|-----------|
| `chara_hero.png` frame layout unknown | Inspect actual spritesheet at load time; adjust frame indices |
| Tldraw full snapshot sync may be heavy | Debounce updates (100ms), only send diffs if tldraw supports it |
| Jitsi free tier rate limits | Use unique room names per Nexus room to avoid collisions |
| Socket.io + Bun compatibility | Run socket server with Node.js runtime if Bun has issues |
| Office tileset may not have enough tile variety | Supplement with programmatic rectangles / Phaser graphics for zones |
