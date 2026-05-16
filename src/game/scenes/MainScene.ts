import Phaser from 'phaser';

// Map dimensions in tiles
const MAP_WIDTH = 40;
const MAP_HEIGHT = 30;
const TILE_SIZE = 32;
const PLAYER_SPEED = 120;

// Zone definitions (in tile coords)
const ZONES = {
  lobby: { x: 1, y: 1, w: 26, h: 13 },
  meetingRoom: { x: 28, y: 1, w: 11, h: 10 },
  focusRoom: { x: 1, y: 19, w: 12, h: 10 },
  chillingRoom: { x: 14, y: 19, w: 25, h: 10 },
};

// Whiteboard position (tile coords)
const WHITEBOARD_POS = { x: 33, y: 2 };

// Kanban board position (tile coords) — right wall of meeting room
const KANBAN_POS = { x: 37, y: 3 };

// Focus Room desks — 2 columns × 3 rows, no-collision (walkable)
// Layout: col 0 = tile x:2, col 1 = tile x:6; rows y:21,23,25
const FOCUS_DESK_POSITIONS: { x: number; y: number }[] = [
  { x: 2, y: 21 }, { x: 6, y: 21 },
  { x: 2, y: 23 }, { x: 6, y: 23 },
  { x: 2, y: 25 }, { x: 6, y: 25 },
];
const FOCUS_DESK_PROXIMITY = 72; // px

// Chilling room interactive object positions
const CONSOLE_POS = { x: 19, y: 21 };   // game console (2-wide)
const JUKEBOX_POS = { x: 34, y: 21 };   // jukebox (2-wide)
const TV_POS      = { x: 26, y: 19 };   // big TV screen on north wall (3-wide)
const BOOKSHELF_POS = { x: 10, y: 27 }; // bookshelf in Focus Room (2-wide)

// Lobby computers — 3x3 grid, fx+1 = computer tile
const COMPUTER_POSITIONS: { x: number; y: number; index: number }[] = [];
for (let row = 0; row < 3; row++) {
  for (let col = 0; col < 3; col++) {
    COMPUTER_POSITIONS.push({ x: 4 + col * 7 + 1, y: 3 + row * 4, index: row * 3 + col });
  }
}
// Chilling room computers — 3 monitors along the south wall
const CHILL_COMPUTER_SPOTS = [
  { x: 25, y: 27 },
  { x: 30, y: 27 },
  { x: 32, y: 27 },
];
for (let i = 0; i < CHILL_COMPUTER_SPOTS.length; i++) {
  COMPUTER_POSITIONS.push({ x: CHILL_COMPUTER_SPOTS[i]!.x, y: CHILL_COMPUTER_SPOTS[i]!.y, index: 9 + i });
}
const COMPUTER_PROXIMITY = 96; // px — generous so player can approach from all sides

// Movement emit interval (50ms = 20 fps sync)
const MOVE_EMIT_INTERVAL = 50;

// Tween duration for remote sprite interpolation (ms)
const REMOTE_TWEEN_DURATION = 80;

interface RemotePlayerData {
  sprite: Phaser.GameObjects.Sprite;
  nameTag: Phaser.GameObjects.Container;
  targetX: number;
  targetY: number;
  direction: string;
  anim: string;
  name: string;
  color: string;
  charId: string;
  moveTween: Phaser.Tweens.Tween | null;
}

export class MainScene extends Phaser.Scene {
  // Refs from React
  private _socketRef: any;
  private _playerName!: string;
  private _roomId!: string;
  private _onNearWhiteboard!: (near: boolean) => void;
  private _onNearKanban!: (near: boolean) => void;
  private _onMeetingZone!: (inZone: boolean) => void;
  private _onChillingZone!: (inZone: boolean) => void;
  private _onNearConsole!: (near: boolean) => void;
  private _onNearJukebox!: (near: boolean) => void;
  private _onNearTv!: (near: boolean) => void;
  private _onNearBookshelf!: (near: boolean) => void;
  private _onNearComputer!: (screenIndex: number | null) => void;
  private _onNearDesk!: (deskIndex: number | null) => void;
  private _onFocusRoomChange!: (inRoom: boolean) => void;
  private _getInputEnabled!: () => boolean;
  private _getDeskClaims!: () => Array<{ socketId: string; playerName: string; deskIndex: number; goal: string; durationSec: number; startedAt: number; endsAt: number }>;
  private _getMySocketId!: () => string | undefined;

  // Game objects
  private player!: Phaser.Physics.Arcade.Sprite;
  private playerNameTag!: Phaser.GameObjects.Container;
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private remotePlayers: Map<string, RemotePlayerData> = new Map();
  private wallBodies!: Phaser.Physics.Arcade.StaticGroup;
  private furnitureBodies!: Phaser.Physics.Arcade.StaticGroup;

  // State
  private wasNearWhiteboard = false;
  private wasNearKanban = false;
  private wasInMeetingZone = false;
  private wasInFocusRoom = false;
  private wasInChillingZone = false;
  private wasNearConsole = false;
  private wasNearJukebox = false;
  private wasNearTv = false;
  private wasNearBookshelf = false;
  private nearComputerIndex: number | null = null; // which computer (0-8) or null
  private nearDeskIndex: number | null = null;     // which focus desk (0-5) or null

  // Desk visual overlays (lamp glow + timer labels)
  private deskLampGlows: Map<number, Phaser.GameObjects.Arc> = new Map();
  private deskTimerLabels: Map<number, Phaser.GameObjects.Text> = new Map();
  private deskGoalLabels: Map<number, Phaser.GameObjects.Text> = new Map();
  private lastMoveEmit = 0;
  private lastEmittedX = 0;
  private lastEmittedY = 0;
  private wasMoving = false;           // track to emit 'player-stop' once
  private socketListenersActive = false;

  // Audio
  private walkSoundTimer = 0;
  private readonly WALK_SOUND_INTERVAL = 350;
  private alertSoundPlayed = false;

  // ── Sound helpers ──────────────────────────────────────────────────────────

  /** Master volume (0-1) from localStorage, respecting mute flag. */
  private get soundVolume(): number {
    if (localStorage.getItem('nexus-sound-muted') === 'true') return 0;
    const v = parseFloat(localStorage.getItem('nexus-sound-volume') ?? '0.8');
    return isNaN(v) ? 0.8 : Math.min(1, Math.max(0, v));
  }

  constructor() {
    super({ key: 'MainScene' });
  }

  // All valid character IDs
  static readonly CHARACTER_IDS = [
    'male1', 'male2', 'male3', 'male4',
    'female1', 'female2', 'female3', 'female4',
  ];

  preload(): void {
    this.generateTileTextures();

    // Load ALL character spritesheets so remote players can use any of them
    const cacheBust = `?v=${Date.now()}`;
    for (const id of MainScene.CHARACTER_IDS) {
      if (this.textures.exists(id)) {
        this.textures.remove(id);
      }
      this.load.spritesheet(id, `/sprites/${id}.png${cacheBust}`, {
        frameWidth: 32,
        frameHeight: 32,
      });
    }
  }

  // ════════════════════════════════════════════════════════════════════════════
  // Tile generation
  // ════════════════════════════════════════════════════════════════════════════

  private generateTileTextures(): void {
    this.createSolidTile('floor-lobby', '#e8dcc8', '#d4c4a8');
    this.createSolidTile('floor-meeting', '#c4b5e0', '#b0a0d0');
    this.createSolidTile('floor-focus', '#a8c4b8', '#94b0a4');
    this.createSolidTile('floor-corridor', '#d8cbb8', '#c4b8a0');
    this.createSolidTile('floor-chilling', '#f59e42', '#e07c20');
    this.createArcadeTile();
    this.createSpeakerTile();
    this.createSolidTile('wall', '#6b7280', '#4b5563');
    this.createSolidTile('wall-top', '#4b5563', '#374151');

    this.createFocusDeskTile();
    this.createDeskTile();
    this.createPlantTile();
    this.createBookshelfTile();
    this.createTableTile();
    this.createWhiteboardTile();
    this.createKanbanTile();
    this.createCouchTile();
    this.createComputerTile();
    this.createConsoleTile();
    this.createJukeboxTile();
    this.createTvTile();
  }

  private createSolidTile(key: string, color1: string, color2: string): void {
    const g = this.add.graphics();
    g.fillStyle(Phaser.Display.Color.HexStringToColor(color1).color);
    g.fillRect(0, 0, TILE_SIZE, TILE_SIZE);
    g.fillStyle(Phaser.Display.Color.HexStringToColor(color2).color, 0.3);
    g.fillRect(0, 0, TILE_SIZE, 1);
    g.fillRect(0, 0, 1, TILE_SIZE);
    g.generateTexture(key, TILE_SIZE, TILE_SIZE);
    g.destroy();
  }

  private createFocusDeskTile(): void {
    const g = this.add.graphics();
    // Desk surface — darker wood
    g.fillStyle(0x6b4c1a);
    g.fillRect(2, 8, 28, 18);
    g.fillStyle(0x7d5c2e);
    g.fillRect(3, 9, 26, 16);
    // Legs
    g.fillStyle(0x4a3010);
    g.fillRect(4, 24, 3, 6);
    g.fillRect(25, 24, 3, 6);
    // Monitor
    g.fillStyle(0x1e293b);
    g.fillRect(7, 2, 10, 8);
    g.fillStyle(0x0f172a);
    g.fillRect(8, 3, 8, 6);
    // Screen - off (grey)
    g.fillStyle(0x374151);
    g.fillRect(9, 4, 6, 4);
    // Lamp base on right side of desk
    g.fillStyle(0x475569);
    g.fillRect(22, 8, 2, 6);
    g.fillStyle(0xfbbf24);
    g.fillRect(20, 6, 6, 3);
    // Notebook
    g.fillStyle(0xd1fae5);
    g.fillRect(14, 10, 6, 4);
    g.fillStyle(0x6ee7b7);
    g.fillRect(15, 11, 4, 1);
    g.fillRect(15, 13, 3, 1);
    g.generateTexture('focus-desk', TILE_SIZE, TILE_SIZE);
    g.destroy();
  }

  private createDeskTile(): void {
    const g = this.add.graphics();
    g.fillStyle(0x8b6914);
    g.fillRect(2, 6, 28, 16);
    g.fillStyle(0xa07828);
    g.fillRect(3, 7, 26, 14);
    g.fillStyle(0x6b5010);
    g.fillRect(4, 22, 3, 8);
    g.fillRect(25, 22, 3, 8);
    g.fillStyle(0x374151);
    g.fillRect(8, 8, 6, 4);
    g.fillStyle(0x1e293b);
    g.fillRect(7, 3, 8, 6);
    g.fillStyle(0x22d3ee);
    g.fillRect(8, 4, 6, 4);
    g.generateTexture('desk', TILE_SIZE, TILE_SIZE);
    g.destroy();
  }

  private createPlantTile(): void {
    const g = this.add.graphics();
    g.fillStyle(0xb45309);
    g.fillRect(10, 22, 12, 8);
    g.fillStyle(0xd97706);
    g.fillRect(11, 23, 10, 6);
    g.fillStyle(0x16a34a);
    g.fillRect(12, 10, 8, 12);
    g.fillStyle(0x22c55e);
    g.fillRect(8, 14, 6, 6);
    g.fillRect(18, 12, 6, 8);
    g.fillStyle(0x15803d);
    g.fillRect(14, 6, 4, 6);
    g.generateTexture('plant', TILE_SIZE, TILE_SIZE);
    g.destroy();
  }

  private createBookshelfTile(): void {
    const g = this.add.graphics();
    g.fillStyle(0x78350f);
    g.fillRect(2, 2, 28, 28);
    g.fillStyle(0x92400e);
    g.fillRect(4, 4, 24, 24);
    g.fillStyle(0x78350f);
    g.fillRect(4, 13, 24, 2);
    g.fillRect(4, 22, 24, 2);
    const bookColors = [0xef4444, 0x3b82f6, 0x22c55e, 0xeab308, 0x8b5cf6, 0xf97316];
    for (let row = 0; row < 3; row++) {
      const sy = 4 + row * 9;
      for (let i = 0; i < 5; i++) {
        g.fillStyle(bookColors[(row * 5 + i) % bookColors.length]!);
        g.fillRect(5 + i * 4.5, sy, 3, 7);
      }
    }
    g.generateTexture('bookshelf', TILE_SIZE, TILE_SIZE);
    g.destroy();
  }

  private createTableTile(): void {
    const g = this.add.graphics();
    g.fillStyle(0x6b5010);
    g.fillRect(2, 8, 28, 16);
    g.fillStyle(0x8b6914);
    g.fillRect(3, 9, 26, 14);
    g.fillStyle(0x5a4210);
    g.fillRect(4, 24, 3, 6);
    g.fillRect(25, 24, 3, 6);
    g.generateTexture('table', TILE_SIZE, TILE_SIZE);
    g.destroy();
  }

  private createWhiteboardTile(): void {
    const g = this.add.graphics();
    g.fillStyle(0x374151);
    g.fillRect(2, 2, 28, 20);
    g.fillStyle(0xf1f5f9);
    g.fillRect(4, 4, 24, 16);
    g.lineStyle(1, 0x7c3aed);
    g.strokeRect(8, 8, 8, 4);
    g.lineBetween(18, 7, 24, 12);
    g.lineBetween(18, 12, 24, 7);
    g.fillStyle(0x374151);
    g.fillRect(14, 22, 4, 8);
    g.fillRect(8, 28, 16, 2);
    g.generateTexture('whiteboard', TILE_SIZE, TILE_SIZE);
    g.destroy();
  }

  private createKanbanTile(): void {
    const g = this.add.graphics();
    // Board background
    g.fillStyle(0x1e293b);
    g.fillRect(1, 1, 30, 30);
    // Three columns
    const cols = [0xef4444, 0xf59e0b, 0x22c55e];
    const colColors = [0xef4444, 0xf59e0b, 0x22c55e];
    const cw = 8;
    for (let i = 0; i < 3; i++) {
      g.fillStyle(colColors[i]!, 0.9);
      g.fillRect(2 + i * 10, 2, cw, 4);
      g.fillStyle(0x334155);
      g.fillRect(2 + i * 10, 7, cw, 5);
      g.fillRect(2 + i * 10, 13, cw, 4);
      g.fillRect(2 + i * 10, 18, cw, 5);
    }
    // Border
    g.lineStyle(2, 0x7c3aed);
    g.strokeRect(1, 1, 30, 30);
    g.generateTexture('kanban', TILE_SIZE, TILE_SIZE);
    g.destroy();
  }

  private createCouchTile(): void {
    const g = this.add.graphics();
    g.fillStyle(0xb45309);
    g.fillRect(2, 14, 28, 14);
    g.fillStyle(0xd97706);
    g.fillRect(4, 10, 10, 12);
    g.fillRect(18, 10, 10, 12);
    g.fillStyle(0x92400e);
    g.fillRect(2, 6, 28, 8);
    g.generateTexture('couch', TILE_SIZE, TILE_SIZE);
    g.destroy();
  }

  private createComputerTile(): void {
    const g = this.add.graphics();
    g.fillStyle(0x1e293b);
    g.fillRect(6, 4, 20, 14);
    g.fillStyle(0x0f172a);
    g.fillRect(8, 6, 16, 10);
    g.fillStyle(0x22c55e);
    g.fillRect(10, 8, 8, 1);
    g.fillStyle(0x7c3aed);
    g.fillRect(10, 10, 12, 1);
    g.fillStyle(0x22c55e);
    g.fillRect(10, 12, 6, 1);
    g.fillStyle(0x374151);
    g.fillRect(14, 18, 4, 4);
    g.fillRect(10, 22, 12, 2);
    g.fillStyle(0x374151);
    g.fillRect(8, 26, 16, 4);
    g.fillStyle(0x475569);
    g.fillRect(9, 27, 14, 2);
    g.generateTexture('computer', TILE_SIZE, TILE_SIZE);
    g.destroy();
  }

  private createConsoleTile(): void {
    const g = this.add.graphics();
    // Base
    g.fillStyle(0x1e1b4b);
    g.fillRect(2, 8, 28, 20);
    // Screen bezel
    g.fillStyle(0x0f0a2e);
    g.fillRect(4, 4, 24, 18);
    // Screen glow
    g.fillStyle(0x4f46e5);
    g.fillRect(6, 6, 20, 14);
    // Screen content lines
    g.fillStyle(0x7c3aed);
    g.fillRect(8, 9, 16, 2);
    g.fillStyle(0x22c55e);
    g.fillRect(8, 13, 10, 2);
    g.fillStyle(0xf59e0b);
    g.fillRect(8, 17, 13, 1);
    // Controller buttons
    g.fillStyle(0xef4444); g.fillCircle(20, 26, 2);
    g.fillStyle(0x22c55e); g.fillCircle(25, 24, 2);
    g.fillStyle(0x3b82f6); g.fillCircle(25, 28, 2);
    g.fillStyle(0xf59e0b); g.fillCircle(20, 30, 2);
    // D-pad
    g.fillStyle(0x374151);
    g.fillRect(7, 23, 4, 8);
    g.fillRect(5, 25, 8, 4);
    g.generateTexture('console', TILE_SIZE, TILE_SIZE);
    g.destroy();
  }

  private createJukeboxTile(): void {
    const g = this.add.graphics();
    // Body
    g.fillStyle(0x7c2d12);
    g.fillRect(3, 2, 26, 28);
    // Top arch
    g.fillStyle(0x9a3412);
    g.fillRect(3, 2, 26, 8);
    g.fillStyle(0xf97316);
    g.fillCircle(16, 6, 6);
    // Display window
    g.fillStyle(0x000000);
    g.fillRect(6, 12, 20, 10);
    g.fillStyle(0xfbbf24);
    g.fillRect(8, 14, 16, 2);
    g.fillStyle(0xf97316);
    g.fillRect(8, 17, 12, 2);
    // Buttons row
    g.fillStyle(0xfbbf24); g.fillCircle(9, 26, 2);
    g.fillStyle(0xef4444); g.fillCircle(14, 26, 2);
    g.fillStyle(0x22c55e); g.fillCircle(19, 26, 2);
    g.fillStyle(0x3b82f6); g.fillCircle(24, 26, 2);
    // Gold trim
    g.lineStyle(2, 0xfbbf24, 1);
    g.strokeRect(3, 2, 26, 28);
    g.generateTexture('jukebox', TILE_SIZE, TILE_SIZE);
    g.destroy();
  }

  private createArcadeTile(): void {
    const g = this.add.graphics();
    // Cabinet body
    g.fillStyle(0x1e1b4b);
    g.fillRect(4, 2, 24, 28);
    // Screen
    g.fillStyle(0x000000);
    g.fillRect(7, 6, 18, 12);
    g.fillStyle(0x7c3aed);
    g.fillRect(9, 8, 4, 2);
    g.fillStyle(0x22c55e);
    g.fillRect(14, 8, 6, 2);
    g.fillStyle(0xf59e0b);
    g.fillRect(9, 12, 12, 2);
    // Buttons
    g.fillStyle(0xef4444); g.fillCircle(11, 22, 3);
    g.fillStyle(0x22c55e); g.fillCircle(18, 20, 3);
    g.fillStyle(0xf59e0b); g.fillCircle(23, 22, 3);
    g.generateTexture('arcade', TILE_SIZE, TILE_SIZE);
    g.destroy();
  }

  private createTvTile(): void {
    const g = this.add.graphics();
    // TV stand/base
    g.fillStyle(0x1f2937);
    g.fillRect(10, 26, 12, 3);
    g.fillRect(13, 29, 6, 2);
    // TV bezel (dark frame)
    g.fillStyle(0x111827);
    g.fillRect(1, 2, 30, 24);
    // Screen glow (teal/cyan)
    g.fillStyle(0x0e7490);
    g.fillRect(3, 4, 26, 20);
    // Inner screen
    g.fillStyle(0x083344);
    g.fillRect(4, 5, 24, 18);
    // Netflix "N" style stripe on screen
    g.fillStyle(0x06b6d4);
    g.fillRect(4, 5, 4, 18);
    // YouTube play triangle
    g.fillStyle(0xf0f9ff);
    g.fillTriangle(14, 10, 14, 17, 22, 13);
    // Status light
    g.fillStyle(0x22d3ee);
    g.fillCircle(28, 3, 2);
    // Bezel trim
    g.lineStyle(1, 0x06b6d4, 0.8);
    g.strokeRect(1, 2, 30, 24);
    g.generateTexture('tv', TILE_SIZE, TILE_SIZE);
    g.destroy();
  }

  private createSpeakerTile(): void {
    const g = this.add.graphics();
    // Speaker box
    g.fillStyle(0x1f2937);
    g.fillRect(4, 2, 24, 28);
    // Speaker grille
    g.fillStyle(0x374151);
    g.fillRect(6, 4, 20, 20);
    // Woofer
    g.fillStyle(0x111827);
    g.fillCircle(16, 14, 8);
    g.fillStyle(0x374151);
    g.fillCircle(16, 14, 5);
    g.fillStyle(0x7c3aed);
    g.fillCircle(16, 14, 2);
    // Music notes
    g.fillStyle(0xf59e0b);
    g.fillRect(8, 26, 2, 3);
    g.fillRect(8, 26, 4, 1);
    g.fillRect(14, 25, 2, 4);
    g.fillRect(14, 25, 4, 1);
    g.generateTexture('speaker', TILE_SIZE, TILE_SIZE);
    g.destroy();
  }

  // ════════════════════════════════════════════════════════════════════════════
  // SCENE CREATE
  // ════════════════════════════════════════════════════════════════════════════

  create(): void {
    this.wallBodies = this.physics.add.staticGroup();
    this.furnitureBodies = this.physics.add.staticGroup();

    this.buildMap();

    // Spawn at lobby center
    const spawnX = 14 * TILE_SIZE + 16;
    const spawnY = 7 * TILE_SIZE + 16;

    // Use the character the player selected on the landing page
    const myCharId = sessionStorage.getItem('nexus-character') || 'male1';

    this.player = this.physics.add.sprite(spawnX, spawnY, myCharId, 1);
    this.player.setSize(16, 16);
    this.player.setOffset(8, 14);
    this.player.setDepth(10);
    this.player.setCollideWorldBounds(true);

    this.physics.world.setBounds(0, 0, MAP_WIDTH * TILE_SIZE, MAP_HEIGHT * TILE_SIZE);

    this.physics.add.collider(this.player, this.wallBodies);
    this.physics.add.collider(this.player, this.furnitureBodies);

    this.createAnimations();

    this.playerNameTag = this.createNameTag(this._playerName, true);
    this.playerNameTag.setDepth(11);

    this.cameras.main.startFollow(this.player, true, 0.1, 0.1);
    this.cameras.main.setZoom(1.8);
    this.cameras.main.setBounds(0, 0, MAP_WIDTH * TILE_SIZE, MAP_HEIGHT * TILE_SIZE);

    this.cursors = this.input.keyboard!.createCursorKeys();

    this.createZoneLabel('Lobby', 14 * TILE_SIZE, 1.5 * TILE_SIZE);
    this.createZoneLabel('Meeting Room', 33 * TILE_SIZE, 1.5 * TILE_SIZE);
    this.createZoneLabel('Focus Room', 7 * TILE_SIZE, 19.5 * TILE_SIZE);
    this.createZoneLabel('Chilling Room', 26 * TILE_SIZE, 19.5 * TILE_SIZE);

    this.setupSocketListeners();

    // Store initial emit position
    this.lastEmittedX = spawnX;
    this.lastEmittedY = spawnY;
  }

  // ════════════════════════════════════════════════════════════════════════════
  // PUBLIC AUDIO API
  // ════════════════════════════════════════════════════════════════════════════

  private safePlay(key: string, volume: number): void {
    if (!this.cache.audio.has(key)) return;
    const master = this.soundVolume;
    if (master === 0) return;
    try {
      this.sound.play(key, { volume: volume * master });
    } catch (e) {
      console.warn(`Audio play failed for "${key}":`, e);
    }
  }

  // ── Public SFX API (called from React) ────────────────────────────────────
  playJoinSound():    void { this.safePlay('sfx_join',       0.55); }
  playChatSound():    void { this.safePlay('sfx_chat',       0.50); }
  playInteractSound():void { this.safePlay('sfx_interact',   0.45); }
  playZoneEnterSound():void{ this.safePlay('sfx_zone_enter', 0.40); }
  playRoomEnterSound():void{ this.safePlay('sfx_room_enter', 0.60); }

  // ════════════════════════════════════════════════════════════════════════════
  // MAP BUILDING
  // ════════════════════════════════════════════════════════════════════════════

  private buildMap(): void {
    this.cameras.main.setBackgroundColor('#2d3748');

    this.drawFloorZone(ZONES.lobby, 'floor-lobby');
    this.drawFloorZone(ZONES.meetingRoom, 'floor-meeting');
    this.drawFloorZone(ZONES.focusRoom, 'floor-focus');
    this.drawFloorZone(ZONES.chillingRoom, 'floor-chilling');

    for (let y = 14; y < 19; y++) {
      for (let x = 4; x < 8; x++) {
        this.add.image(x * TILE_SIZE + 16, y * TILE_SIZE + 16, 'floor-corridor').setDepth(0);
      }
    }

    // Lobby walls
    for (let x = 0; x < 28; x++) this.addWall(x, 0);
    // Bottom wall — gap at x:4-7 (focus corridor) AND x:16-19 (chilling corridor)
    for (let x = 0; x < 28; x++) {
      if ((x >= 4 && x <= 7) || (x >= 16 && x <= 19)) continue;
      this.addWall(x, 14);
    }
    for (let y = 0; y < 15; y++) this.addWall(0, y);
    for (let y = 0; y < 15; y++) { if (y < 4 || y > 7) this.addWall(27, y); }

    // Meeting room walls
    for (let x = 27; x < 40; x++) this.addWall(x, 0);
    for (let x = 27; x < 40; x++) this.addWall(x, 11);
    for (let y = 0; y < 12; y++) this.addWall(39, y);
    for (let y = 0; y < 12; y++) { if (y < 4 || y > 7) this.addWall(27, y); }

    // Focus corridor side walls (x:3 and x:8, y:14-18)
    for (let y = 14; y < 19; y++) { this.addWall(3, y); this.addWall(8, y); }

    // Chilling corridor side walls (x:15 and x:20, y:14-18)
    for (let y = 14; y < 19; y++) { this.addWall(15, y); this.addWall(20, y); }

    // Focus room walls
    for (let x = 0; x < 14; x++) this.addWall(x, 29);
    for (let y = 18; y < 30; y++) this.addWall(0, y);
    for (let y = 18; y < 30; y++) this.addWall(13, y);
    for (let x = 0; x < 14; x++) { if (x < 4 || x > 8) this.addWall(x, 18); }

    // Chilling room walls (x:14..39, y:18..29)
    for (let x = 14; x < 40; x++) this.addWall(x, 29);
    // Top wall — gap at x:16-19 (entrance from corridor)
    for (let x = 14; x < 40; x++) {
      if (x >= 16 && x <= 19) continue;
      this.addWall(x, 18);
    }
    for (let y = 18; y < 30; y++) this.addWall(39, y);
    // Left wall at x:13 already covers focus room; add x:14 wall only for rows not covered
    for (let y = 19; y < 30; y++) this.addWall(14, y);

    // Furniture
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) {
        const fx = 4 + col * 7;
        const fy = 3 + row * 4;
        this.addFurniture(fx, fy, 'desk');
        this.addFurniture(fx + 1, fy, 'computer');
      }
    }

    this.addFurniture(2, 2, 'plant');
    this.addFurniture(25, 2, 'plant');
    this.addFurniture(2, 12, 'plant');
    this.addFurniture(25, 12, 'plant');

    for (let x = 31; x < 36; x++) {
      this.addFurniture(x, 5, 'table');
      this.addFurniture(x, 6, 'table');
    }
    this.addFurniture(29, 2, 'plant');
    this.addFurniture(37, 2, 'plant');

    this.addWallMountedFurniture(WHITEBOARD_POS.x, WHITEBOARD_POS.y, 'whiteboard');
    this.addWallMountedFurniture(WHITEBOARD_POS.x + 1, WHITEBOARD_POS.y, 'whiteboard');

    this.add.rectangle(
      WHITEBOARD_POS.x * TILE_SIZE + TILE_SIZE,
      (WHITEBOARD_POS.y + 1) * TILE_SIZE + 16,
      TILE_SIZE * 2.5, TILE_SIZE * 2,
      0x7c3aed, 0.08
    ).setDepth(1);

    // Kanban board — single tile on right wall of meeting room
    this.addWallMountedFurniture(KANBAN_POS.x, KANBAN_POS.y, 'kanban');
    this.add.rectangle(
      KANBAN_POS.x * TILE_SIZE + TILE_SIZE / 2,
      (KANBAN_POS.y + 1) * TILE_SIZE,
      TILE_SIZE * 1.8, TILE_SIZE * 2,
      0x22c55e, 0.08
    ).setDepth(1);
    this.add.text(
      KANBAN_POS.x * TILE_SIZE + TILE_SIZE / 2,
      (KANBAN_POS.y + 1) * TILE_SIZE + 20,
      'KANBAN',
      { fontFamily: '"Press Start 2P", monospace', fontSize: '5px', color: '#86efac' }
    ).setOrigin(0.5, 0).setDepth(2).setAlpha(0.8);

    // Focus room couches (reading nook, top-left corner)
    this.addFurniture(2, 20, 'plant');
    this.addFurniture(11, 20, 'plant');
    this.addFurniture(10, 27, 'bookshelf');
    this.addFurniture(11, 27, 'bookshelf');

    // Focus room desks (no collision — players walk up to them)
    for (let i = 0; i < FOCUS_DESK_POSITIONS.length; i++) {
      const dp = FOCUS_DESK_POSITIONS[i]!;
      this.addFocusDesk(dp.x, dp.y, i);
    }

    // Chilling room corridor tiles (passage between lobby and chilling)
    for (let y = 14; y < 19; y++) {
      for (let x = 16; x < 20; x++) {
        this.add.image(x * TILE_SIZE + 16, y * TILE_SIZE + 16, 'floor-corridor').setDepth(0);
      }
    }

    // Chilling room furniture
    // Console (interactive) — left side
    this.addFurniture(CONSOLE_POS.x, CONSOLE_POS.y, 'console');
    this.addFurniture(CONSOLE_POS.x + 1, CONSOLE_POS.y, 'console');
    // Decorative arcade cabinets flanking console
    this.addFurniture(16, 21, 'arcade');
    this.addFurniture(17, 21, 'arcade');
    this.addFurniture(16, 24, 'arcade');
    this.addFurniture(17, 24, 'arcade');
    // Big TV screen on north wall (3 wide)
    this.addFurniture(TV_POS.x,     TV_POS.y, 'tv');
    this.addFurniture(TV_POS.x + 1, TV_POS.y, 'tv');
    this.addFurniture(TV_POS.x + 2, TV_POS.y, 'tv');
    // TV zone teal glow
    this.add.rectangle(
      (TV_POS.x + 1) * TILE_SIZE + 16, (TV_POS.y + 2) * TILE_SIZE,
      5 * TILE_SIZE, 6 * TILE_SIZE,
      0x06b6d4, 0.05
    ).setDepth(1);

    // Couches in the middle (facing the TV)
    this.addFurniture(22, 22, 'couch');
    this.addFurniture(23, 22, 'couch');
    this.addFurniture(22, 26, 'couch');
    this.addFurniture(23, 26, 'couch');
    // Jukebox (interactive) — right side
    this.addFurniture(JUKEBOX_POS.x, JUKEBOX_POS.y, 'jukebox');
    this.addFurniture(JUKEBOX_POS.x + 1, JUKEBOX_POS.y, 'jukebox');
    // Decorative speakers flanking jukebox
    this.addFurniture(33, 21, 'speaker');
    this.addFurniture(36, 21, 'speaker');
    this.addFurniture(33, 25, 'speaker');
    this.addFurniture(36, 25, 'speaker');
    // Chilling room computers (screen-share monitors along south wall)
    for (const spot of CHILL_COMPUTER_SPOTS) {
      this.addFurniture(spot.x, spot.y, 'computer');
    }
    // Plants
    this.addFurniture(15, 20, 'plant');
    this.addFurniture(38, 20, 'plant');
    this.addFurniture(38, 28, 'plant');
    this.addFurniture(15, 28, 'plant');

    // Jukebox zone glow
    this.add.rectangle(
      (JUKEBOX_POS.x + 0.5) * TILE_SIZE + 16, 24 * TILE_SIZE,
      6 * TILE_SIZE, 8 * TILE_SIZE,
      0xf59e0b, 0.06
    ).setDepth(1);

    // Arcade zone glow
    this.add.rectangle(
      (CONSOLE_POS.x + 0.5) * TILE_SIZE, 23 * TILE_SIZE,
      5 * TILE_SIZE, 7 * TILE_SIZE,
      0x7c3aed, 0.06
    ).setDepth(1);
  }

  private drawFloorZone(zone: { x: number; y: number; w: number; h: number }, texture: string): void {
    for (let y = zone.y; y < zone.y + zone.h; y++) {
      for (let x = zone.x; x < zone.x + zone.w; x++) {
        this.add.image(x * TILE_SIZE + 16, y * TILE_SIZE + 16, texture).setDepth(0);
      }
    }
  }

  private addWall(tileX: number, tileY: number): void {
    this.add.image(tileX * TILE_SIZE + 16, tileY * TILE_SIZE + 16, 'wall').setDepth(2);
    this.add.rectangle(tileX * TILE_SIZE + 16, tileY * TILE_SIZE + 4, TILE_SIZE, 4, 0x374151).setDepth(3);
    const body = this.wallBodies.create(tileX * TILE_SIZE + 16, tileY * TILE_SIZE + 16);
    body.setSize(TILE_SIZE, TILE_SIZE);
    body.setVisible(false);
    body.refreshBody();
  }

  private addFurniture(tileX: number, tileY: number, texture: string): void {
    this.add.image(tileX * TILE_SIZE + 16, tileY * TILE_SIZE + 16, texture).setDepth(5);
    const body = this.furnitureBodies.create(tileX * TILE_SIZE + 16, tileY * TILE_SIZE + 16);
    body.setSize(TILE_SIZE - 4, TILE_SIZE - 4);
    body.setVisible(false);
    body.refreshBody();
  }

  private addFurnitureNoCollision(tileX: number, tileY: number, texture: string): void {
    this.add.image(tileX * TILE_SIZE + 16, tileY * TILE_SIZE + 16, texture).setDepth(5);
  }

  /** Wall-mounted objects (whiteboard, kanban): render + thin collision body so
   *  the player can approach from the front but not clip into the wall behind. */
  private addWallMountedFurniture(tileX: number, tileY: number, texture: string): void {
    this.add.image(tileX * TILE_SIZE + 16, tileY * TILE_SIZE + 16, texture).setDepth(5);
    // Collision body is only 12px tall (bottom half) so player can stand right in front
    const body = this.furnitureBodies.create(tileX * TILE_SIZE + 16, tileY * TILE_SIZE + 22);
    body.setSize(TILE_SIZE - 2, 12);
    body.setVisible(false);
    body.refreshBody();
  }

  private addFocusDesk(tileX: number, tileY: number, deskIndex: number): void {
    // Desk surface
    this.add.image(tileX * TILE_SIZE + 16, tileY * TILE_SIZE + 16, 'focus-desk').setDepth(5);
    // Collision body — player must walk around, not through, the desk
    const deskBody = this.furnitureBodies.create(tileX * TILE_SIZE + 16, tileY * TILE_SIZE + 16);
    deskBody.setSize(TILE_SIZE - 4, TILE_SIZE - 4);
    deskBody.setVisible(false);
    deskBody.refreshBody();
    // Lamp glow circle (starts invisible, lit when claimed)
    const worldX = tileX * TILE_SIZE + 16;
    const worldY = tileY * TILE_SIZE + 16;
    const glow = this.add.circle(worldX, worldY - 12, 18, 0xfbbf24, 0).setDepth(4);
    this.deskLampGlows.set(deskIndex, glow);
    // Timer label (floats above desk)
    const timerLabel = this.add.text(worldX, worldY - 28, '', {
      fontSize: '6px',
      color: '#22d3ee',
      fontFamily: '"Press Start 2P", monospace',
      backgroundColor: '#0f172ae0',
      padding: { x: 4, y: 2 },
    }).setOrigin(0.5, 1).setDepth(20).setVisible(false);
    this.deskTimerLabels.set(deskIndex, timerLabel);
    // Goal label
    const goalLabel = this.add.text(worldX, worldY - 38, '', {
      fontSize: '5px',
      color: '#fbbf24',
      fontFamily: '"Press Start 2P", monospace',
      backgroundColor: '#0f172ae0',
      padding: { x: 3, y: 2 },
      wordWrap: { width: 80 },
    }).setOrigin(0.5, 1).setDepth(20).setVisible(false);
    this.deskGoalLabels.set(deskIndex, goalLabel);
  }

  /** Called from React to push updated desk claims into Phaser for visual rendering */
  public updateDeskVisuals(claims: Array<{ socketId: string; playerName: string; deskIndex: number; goal: string; durationSec: number; startedAt: number; endsAt: number }>): void {
    const claimedIndexes = new Set(claims.map((c) => c.deskIndex));

    // Reset all desks first
    for (let i = 0; i < FOCUS_DESK_POSITIONS.length; i++) {
      const glow = this.deskLampGlows.get(i);
      const timer = this.deskTimerLabels.get(i);
      const goal = this.deskGoalLabels.get(i);
      if (!claimedIndexes.has(i)) {
        glow?.setAlpha(0);
        timer?.setVisible(false);
        goal?.setVisible(false);
      }
    }

    // Update claimed desks
    for (const claim of claims) {
      const glow = this.deskLampGlows.get(claim.deskIndex);
      const timer = this.deskTimerLabels.get(claim.deskIndex);
      const goal = this.deskGoalLabels.get(claim.deskIndex);

      // Lamp glow on
      glow?.setAlpha(0.45);

      // Compute remaining time
      const remaining = Math.max(0, claim.endsAt - Date.now());
      const mins = Math.floor(remaining / 60000);
      const secs = Math.floor((remaining % 60000) / 1000);
      const timeStr = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

      if (timer) {
        timer.setText(`${claim.playerName} • ${timeStr}`);
        timer.setVisible(true);
      }
      if (goal && claim.goal) {
        goal.setText(claim.goal);
        goal.setVisible(true);
      } else {
        goal?.setVisible(false);
      }
    }
  }

  // ════════════════════════════════════════════════════════════════════════════
  // ANIMATIONS
  // ════════════════════════════════════════════════════════════════════════════

  private createAnimations(): void {
    // Create animations for ALL character IDs so remote players can use any
    for (const charId of MainScene.CHARACTER_IDS) {
      const dirs: Array<{ dir: string; start: number }> = [
        { dir: 'down',  start: 0 },
        { dir: 'left',  start: 3 },
        { dir: 'right', start: 6 },
        { dir: 'up',    start: 9 },
      ];
      for (const { dir, start } of dirs) {
        const key = `${charId}-walk-${dir}`;
        if (!this.anims.exists(key)) {
          this.anims.create({
            key,
            frames: this.anims.generateFrameNumbers(charId, { start, end: start + 2 }),
            frameRate: 8,
            repeat: -1,
          });
        }
      }
    }
  }

  private createNameTag(name: string, isSelf: boolean): Phaser.GameObjects.Container {
    const container = this.add.container(0, 0);
    const dotColor = isSelf ? 0x22c55e : 0xa78bfa;

    const text = this.add.text(0, 0, name, {
      fontSize: '9px',
      color: '#f8fafc',
      fontFamily: '"Segoe UI", system-ui, sans-serif',
      fontStyle: 'bold',
    });
    text.setOrigin(0.5, 0.5);

    const padding = 7;
    const dotSize = 3;
    const dotSpacing = 10;
    const bgWidth = text.width + padding * 2 + dotSpacing;
    const bgHeight = 15;

    const bg = this.add.rectangle(0, 0, bgWidth, bgHeight, 0x0f0f23, 0.88);
    bg.setStrokeStyle(1, isSelf ? 0x22c55e : 0x4c1d95, 0.9);

    const dot = this.add.circle(-bgWidth / 2 + dotSpacing / 2, 0, dotSize, dotColor);

    container.add([bg, dot, text]);
    return container;
  }

  private createZoneLabel(label: string, x: number, y: number): void {
    const bg = this.add.rectangle(x, y, label.length * 6.5 + 16, 16, 0x1a1a2e, 0.7);
    bg.setDepth(15);
    bg.setStrokeStyle(1, 0x2d2d4a, 0.5);

    const text = this.add.text(x, y, label, {
      fontSize: '8px',
      color: '#f1f5f9',
      fontFamily: 'monospace',
    });
    text.setOrigin(0.5, 0.5);
    text.setDepth(15);
  }

  // ════════════════════════════════════════════════════════════════════════════
  // MEETING ROOM CHAIR SEATING
  // ════════════════════════════════════════════════════════════════════════════

  // Meeting table is at tiles x:31-35, y:5-6.
  // Chairs: top row (y:4) at x 31,32,33,34,35 and bottom row (y:7) at x 31,33,35
  static readonly MEETING_CHAIR_POSITIONS: { x: number; y: number }[] = [
    { x: 31, y: 4 }, { x: 32, y: 4 }, { x: 33, y: 4 },
    { x: 34, y: 4 }, { x: 35, y: 4 },
    { x: 31, y: 7 }, { x: 33, y: 7 }, { x: 35, y: 7 },
  ];

  private _seated = false;
  private _savedVelocity = { x: 0, y: 0 };

  /** Teleport local player to a chair and freeze movement */
  public seatPlayer(chairIndex: number): void {
    const chairs = MainScene.MEETING_CHAIR_POSITIONS;
    const chair = chairs[chairIndex % chairs.length]!;
    const worldX = chair.x * TILE_SIZE + TILE_SIZE / 2;
    const worldY = chair.y * TILE_SIZE + TILE_SIZE / 2;

    if (!this.player) return;
    this.player.setPosition(worldX, worldY);
    this.player.setVelocity(0, 0);
    this.player.anims.stop();
    // Show idle-down frame (frame 1 = front idle)
    this.player.setFrame(1);
    this._seated = true;

    // Update nametag
    this.playerNameTag?.setPosition(worldX, worldY - 22);
  }

  /** Restore normal player movement after leaving the call */
  public unseatPlayer(): void {
    this._seated = false;
    // Player can move again — input re-enabled via _getInputEnabled
  }

  /** Seat a remote player at a chair */
  public seatRemotePlayer(socketId: string, chairIndex: number): void {
    const remote = this.remotePlayers.get(socketId);
    if (!remote) return;

    const chairs = MainScene.MEETING_CHAIR_POSITIONS;
    const chair = chairs[chairIndex % chairs.length]!;
    const worldX = chair.x * TILE_SIZE + TILE_SIZE / 2;
    const worldY = chair.y * TILE_SIZE + TILE_SIZE / 2;

    // Kill any in-flight tween
    if (remote.moveTween) { remote.moveTween.stop(); remote.moveTween = null; }

    remote.sprite.setPosition(worldX, worldY);
    remote.sprite.anims.stop();
    remote.sprite.setFrame(1); // idle-down
    remote.nameTag.setPosition(worldX, worldY - 22);
    remote.targetX = worldX;
    remote.targetY = worldY;
  }

  /** Return a remote player to their last known position (free movement) */
  public unseatRemotePlayer(socketId: string): void {
    // Nothing special needed — next player-moved event resumes normal tweening
    const remote = this.remotePlayers.get(socketId);
    if (remote) {
      remote.sprite.setFrame(1); // idle-down until next movement
    }
  }

  /** Override: block input while seated */
  private get isSeated(): boolean { return this._seated; }

  /** Call with true when any text-input modal opens, false when it closes.
   *  Stops Phaser from capturing Space/Arrow keys so the browser input works. */
  public setKeyboardCapture(enabled: boolean): void {
    if (!this.input?.keyboard) return;
    if (enabled) {
      this.input.keyboard.enableGlobalCapture();
    } else {
      this.input.keyboard.disableGlobalCapture();
    }
  }

  // ════════════════════════════════════════════════════════════════════════════
  // SOCKET LISTENERS — The state handshake
  // ════════════════════════════════════════════════════════════════════════════

  /** Called by React (GameCanvas) after _socketRef is injected. Safe to call multiple times. */
  public retrySocketListeners(): void {
    if (this.socketListenersActive) return;
    this.setupSocketListeners();
  }

  private setupSocketListeners(): void {
    const socket = this._socketRef?.current;
    if (!socket || this.socketListenersActive) return;
    this.socketListenersActive = true;

    // ── Initial State ─────────────────────────────────────────────────────────
    // Received ONLY by the joining socket. Contains ALL players in the room.
    // Loop through the list: skip self, create sprite for everyone else.
    socket.on('initial-state', (data: { players: Record<string, any>; myId: string }) => {
      const myId = data.myId;
      for (const [id, player] of Object.entries(data.players)) {
        if (id !== myId) {
          this.addRemotePlayer(id, player);
        }
      }
      console.log('Room Sync Active');
    });

    // ── Player Joined ─────────────────────────────────────────────────────────
    // Another player entered OUR room — create their sprite
    socket.on('player-joined', (data: { id: string; player: any }) => {
      this.addRemotePlayer(data.id, data.player);
    });

    // ── Player Moved ──────────────────────────────────────────────────────────
    // Tween remote sprite smoothly to new position + play correct walk anim
    socket.on('player-moved', (data: { id: string; x: number; y: number; direction: string; anim: string }) => {
      const remote = this.remotePlayers.get(data.id);
      if (!remote) return;

      remote.targetX = data.x;
      remote.targetY = data.y;
      remote.direction = data.direction;
      remote.anim = data.anim;

      // Kill any existing movement tween
      if (remote.moveTween) {
        remote.moveTween.stop();
        remote.moveTween = null;
      }

      // Smoothly tween to new position (prevents teleporting)
      remote.moveTween = this.tweens.add({
        targets: remote.sprite,
        x: data.x,
        y: data.y,
        duration: REMOTE_TWEEN_DURATION,
        ease: 'Linear',
        onUpdate: () => {
          // Keep nametag following during tween
          remote.nameTag.setPosition(remote.sprite.x, remote.sprite.y - 22);
        },
      });

      // Play the correct walking animation — prefix with remote player's characterId
      const baseKey = data.anim && data.anim !== 'idle' ? data.anim : `walk-${data.direction}`;
      const animKey = `${remote.charId}-${baseKey}`;
      remote.sprite.anims.play(animKey, true);
    });

    // ── Player Stopped ────────────────────────────────────────────────────────
    // Remote player stopped moving — snap to final pos, stop animation
    socket.on('player-stopped', (data: { id: string; x: number; y: number; direction: string }) => {
      const remote = this.remotePlayers.get(data.id);
      if (!remote) return;

      // Kill movement tween
      if (remote.moveTween) {
        remote.moveTween.stop();
        remote.moveTween = null;
      }

      // Snap to final authoritative position
      remote.sprite.x = data.x;
      remote.sprite.y = data.y;
      remote.nameTag.setPosition(data.x, data.y - 22);
      remote.targetX = data.x;
      remote.targetY = data.y;
      remote.direction = data.direction;
      remote.anim = 'idle';

      // Stop walking animation
      remote.sprite.anims.stop();
    });

    // ── Player Left ───────────────────────────────────────────────────────────
    socket.on('player-left', (data: { id: string }) => {
      this.removeRemotePlayer(data.id);
    });
  }

  // ════════════════════════════════════════════════════════════════════════════
  // REMOTE PLAYER SPRITE REGISTRY
  // ════════════════════════════════════════════════════════════════════════════

  addRemotePlayer(id: string, playerData: any): void {
    if (this.remotePlayers.has(id)) return;
    if (id === this._socketRef?.current?.id) return;

    const charId = playerData.characterId || 'male1';
    const sprite = this.add.sprite(playerData.x, playerData.y, charId, 1);
    sprite.setDepth(10);

    const nameTag = this.createNameTag(playerData.name, false);
    nameTag.setDepth(11);
    nameTag.setPosition(playerData.x, playerData.y - 22);

    this.remotePlayers.set(id, {
      sprite,
      nameTag,
      targetX: playerData.x,
      targetY: playerData.y,
      direction: playerData.direction || 'down',
      anim: playerData.anim || 'idle',
      name: playerData.name,
      color: playerData.color || '#7c3aed',
      charId: playerData.characterId || 'male1',
      moveTween: null,
    });
  }

  removeRemotePlayer(id: string): void {
    const remote = this.remotePlayers.get(id);
    if (remote) {
      if (remote.moveTween) remote.moveTween.stop();
      remote.sprite.destroy();
      remote.nameTag.destroy();
      this.remotePlayers.delete(id);
    }
  }

  /** Called from React when initial player data arrives via callback.
   *  This is a fallback — the scene's own 'initial-state' listener is primary. */
  syncExistingPlayers(players: Record<string, any>): void {
    const myId = this._socketRef?.current?.id;
    for (const [id, player] of Object.entries(players)) {
      if (id !== myId) {
        this.addRemotePlayer(id, player);
      }
    }
  }

  // ════════════════════════════════════════════════════════════════════════════
  // UPDATE LOOP
  // ════════════════════════════════════════════════════════════════════════════

  update(time: number, _delta: number): void {
    if (!this.player || !this.cursors) return;

    const inputEnabled = this._getInputEnabled ? this._getInputEnabled() : true;

    let velocityX = 0;
    let velocityY = 0;
    let direction = '';
    let moving = false;

    if (inputEnabled) {
      if (this.cursors.left?.isDown) {
        velocityX = -PLAYER_SPEED;
        direction = 'left';
        moving = true;
      } else if (this.cursors.right?.isDown) {
        velocityX = PLAYER_SPEED;
        direction = 'right';
        moving = true;
      }

      if (this.cursors.up?.isDown) {
        velocityY = -PLAYER_SPEED;
        if (!direction) direction = 'up';
        moving = true;
      } else if (this.cursors.down?.isDown) {
        velocityY = PLAYER_SPEED;
        if (!direction) direction = 'down';
        moving = true;
      }
    }

    this.player.setVelocity(velocityX, velocityY);

    if (velocityX !== 0 && velocityY !== 0) {
      this.player.setVelocity(velocityX * 0.707, velocityY * 0.707);
    }

    // Local animation — keyed by characterId prefix
    const myCharId = sessionStorage.getItem('nexus-character') || 'male1';
    const animKey = moving && direction ? `${myCharId}-walk-${direction}` : '';
    if (moving && direction) {
      this.player.anims.play(animKey, true);
    } else {
      this.player.anims.stop();
    }

    // Footstep sound
    if (moving) {
      this.walkSoundTimer += _delta;
      if (this.walkSoundTimer >= this.WALK_SOUND_INTERVAL) {
        this.walkSoundTimer = 0;
        this.safePlay('sfx_footstep', 0.28);
      }
    } else {
      this.walkSoundTimer = this.WALK_SOUND_INTERVAL;
    }

    // Update nametag
    this.playerNameTag.setPosition(this.player.x, this.player.y - 22);

    // ── Network Emit (throttled to 50ms / 20fps) ─────────────────────────────
    const socket = this._socketRef?.current;
    if (socket) {
      if (moving) {
        // Only emit if position actually changed AND enough time has passed
        if (time - this.lastMoveEmit >= MOVE_EMIT_INTERVAL) {
          const dx = Math.abs(this.player.x - this.lastEmittedX);
          const dy = Math.abs(this.player.y - this.lastEmittedY);

          if (dx > 0.5 || dy > 0.5) {
            this.lastMoveEmit = time;
            this.lastEmittedX = this.player.x;
            this.lastEmittedY = this.player.y;

            socket.emit('player-move', {
              x: this.player.x,
              y: this.player.y,
              direction: direction || 'down',
              anim: `walk-${direction}`,   // direction-only key, remote uses sender's characterId
            });
          }
        }
        this.wasMoving = true;
      } else if (this.wasMoving) {
        // Player just stopped — emit stop event ONCE so remotes stop animating
        this.wasMoving = false;
        socket.emit('player-stop', {
          x: this.player.x,
          y: this.player.y,
          direction: direction || (this.player.anims.currentAnim?.key?.replace('walk-', '') || 'down'),
        });
        this.lastEmittedX = this.player.x;
        this.lastEmittedY = this.player.y;
      }
    }

    // ── Zone checks ──────────────────────────────────────────────────────────
    const playerTileX = Math.floor(this.player.x / TILE_SIZE);
    const playerTileY = Math.floor(this.player.y / TILE_SIZE);

    // Whiteboard proximity
    const wbX = WHITEBOARD_POS.x * TILE_SIZE + TILE_SIZE;
    const wbY = (WHITEBOARD_POS.y + 1) * TILE_SIZE;
    const distToWb = Phaser.Math.Distance.Between(this.player.x, this.player.y, wbX, wbY);
    const nearWhiteboard = distToWb < 80;
    if (nearWhiteboard !== this.wasNearWhiteboard) {
      this.wasNearWhiteboard = nearWhiteboard;
      this._onNearWhiteboard?.(nearWhiteboard);
      if (nearWhiteboard) this.safePlay('sfx_interact', 0.35);
    }

    // Kanban proximity
    const kbX = KANBAN_POS.x * TILE_SIZE + TILE_SIZE / 2;
    const kbY = (KANBAN_POS.y + 1) * TILE_SIZE;
    const distToKanban = Phaser.Math.Distance.Between(this.player.x, this.player.y, kbX, kbY);
    const nearKanban = distToKanban < 80;
    if (nearKanban !== this.wasNearKanban) {
      this.wasNearKanban = nearKanban;
      this._onNearKanban?.(nearKanban);
      if (nearKanban) this.safePlay('sfx_interact', 0.35);
    }

    // Meeting room zone
    const mz = ZONES.meetingRoom;
    const inMeeting =
      playerTileX >= mz.x && playerTileX < mz.x + mz.w &&
      playerTileY >= mz.y && playerTileY < mz.y + mz.h;
    if (inMeeting !== this.wasInMeetingZone) {
      this.wasInMeetingZone = inMeeting;
      this._onMeetingZone?.(inMeeting);
      if (inMeeting && !this.alertSoundPlayed) {
        this.alertSoundPlayed = true;
        this.safePlay('sfx_alert', 0.65);
      }
      if (!inMeeting) {
        this.alertSoundPlayed = false;
      }
    }

    // Focus room zone - spatial audio
    const fz = ZONES.focusRoom;
    const inFocusRoom =
      playerTileX >= fz.x && playerTileX < fz.x + fz.w &&
      playerTileY >= fz.y && playerTileY < fz.y + fz.h;
    if (inFocusRoom !== this.wasInFocusRoom) {
      this.wasInFocusRoom = inFocusRoom;
      this._onFocusRoomChange?.(inFocusRoom);
      if (inFocusRoom) this.safePlay('sfx_zone_enter', 0.4);
    }

    // Chilling room zone
    const cz = ZONES.chillingRoom;
    const inChilling =
      playerTileX >= cz.x && playerTileX < cz.x + cz.w &&
      playerTileY >= cz.y && playerTileY < cz.y + cz.h;
    if (inChilling !== this.wasInChillingZone) {
      this.wasInChillingZone = inChilling;
      this._onChillingZone?.(inChilling);
      if (inChilling) this.safePlay('sfx_zone_enter', 0.4);
    }

    // Console proximity
    const consoleWorldX = (CONSOLE_POS.x + 0.5) * TILE_SIZE + TILE_SIZE / 2;
    const consoleWorldY = (CONSOLE_POS.y + 0.5) * TILE_SIZE;
    const distToConsole = Phaser.Math.Distance.Between(this.player.x, this.player.y, consoleWorldX, consoleWorldY);
    const nearConsole = distToConsole < 80;
    if (nearConsole !== this.wasNearConsole) {
      this.wasNearConsole = nearConsole;
      this._onNearConsole?.(nearConsole);
      if (nearConsole) this.safePlay('sfx_interact', 0.35);
    }

    // Jukebox proximity
    const jukeboxWorldX = (JUKEBOX_POS.x + 0.5) * TILE_SIZE + TILE_SIZE / 2;
    const jukeboxWorldY = (JUKEBOX_POS.y + 0.5) * TILE_SIZE;
    const distToJukebox = Phaser.Math.Distance.Between(this.player.x, this.player.y, jukeboxWorldX, jukeboxWorldY);
    const nearJukebox = distToJukebox < 80;
    if (nearJukebox !== this.wasNearJukebox) {
      this.wasNearJukebox = nearJukebox;
      this._onNearJukebox?.(nearJukebox);
      if (nearJukebox) this.safePlay('sfx_interact', 0.35);
    }

    // TV proximity
    const tvWorldX = (TV_POS.x + 1) * TILE_SIZE + 16;
    const tvWorldY = (TV_POS.y + 1) * TILE_SIZE;
    const distToTv = Phaser.Math.Distance.Between(this.player.x, this.player.y, tvWorldX, tvWorldY);
    const nearTv = distToTv < 90;
    if (nearTv !== this.wasNearTv) {
      this.wasNearTv = nearTv;
      this._onNearTv?.(nearTv);
      if (nearTv) this.safePlay('sfx_interact', 0.35);
    }

    // Bookshelf proximity (Focus Room)
    const bsWorldX = (BOOKSHELF_POS.x + 0.5) * TILE_SIZE + TILE_SIZE / 2;
    const bsWorldY = (BOOKSHELF_POS.y + 0.5) * TILE_SIZE;
    const distToBookshelf = Phaser.Math.Distance.Between(this.player.x, this.player.y, bsWorldX, bsWorldY);
    const nearBookshelf = distToBookshelf < 80;
    if (nearBookshelf !== this.wasNearBookshelf) {
      this.wasNearBookshelf = nearBookshelf;
      this._onNearBookshelf?.(nearBookshelf);
      if (nearBookshelf) this.safePlay('sfx_interact', 0.35);
    }

    // Computer proximity (Lobby 0-8 + Chilling Room 9-11)
    let closestComputer: number | null = null;
    let closestDist = COMPUTER_PROXIMITY;
    for (const comp of COMPUTER_POSITIONS) {
      const cx = (comp.x + 0.5) * TILE_SIZE;
      const cy = (comp.y + 1.5) * TILE_SIZE; // tile below the computer — player stands here
      const d = Phaser.Math.Distance.Between(this.player.x, this.player.y, cx, cy);
      if (d < closestDist) {
        closestDist = d;
        closestComputer = comp.index;
      }
    }
    if (closestComputer !== this.nearComputerIndex) {
      this.nearComputerIndex = closestComputer;
      this._onNearComputer?.(closestComputer);
    }

    // Focus desk proximity (Focus Room)
    let closestDesk: number | null = null;
    let closestDeskDist = FOCUS_DESK_PROXIMITY;
    for (let i = 0; i < FOCUS_DESK_POSITIONS.length; i++) {
      const dp = FOCUS_DESK_POSITIONS[i]!;
      const dx = dp.x * TILE_SIZE + 16;
      const dy = (dp.y + 1) * TILE_SIZE + 16; // stand just below desk
      const d = Phaser.Math.Distance.Between(this.player.x, this.player.y, dx, dy);
      if (d < closestDeskDist) {
        closestDeskDist = d;
        closestDesk = i;
      }
    }
    if (closestDesk !== this.nearDeskIndex) {
      this.nearDeskIndex = closestDesk;
      this._onNearDesk?.(closestDesk);
    }

    // Refresh desk timer displays (per-frame so timers count down live)
    if (this._getDeskClaims) {
      const claims = this._getDeskClaims();
      if (claims.length > 0) {
        this.updateDeskVisuals(claims);
      }
    }
  }
}
