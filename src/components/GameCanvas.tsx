import { useEffect, useRef, useCallback } from 'react';
import Phaser from 'phaser';
import { BootScene } from '../game/scenes/BootScene';
import { MainScene } from '../game/scenes/MainScene';
import { Socket } from 'socket.io-client';

interface DeskClaim {
  socketId: string;
  playerName: string;
  deskIndex: number;
  goal: string;
  durationSec: number;
  startedAt: number;
  endsAt: number;
}

interface GameCanvasProps {
  socketRef: React.MutableRefObject<Socket | null>;
  playerName: string;
  roomId: string;
  players: Record<string, any>;
  inputEnabled: boolean;
  onNearWhiteboard: (near: boolean) => void;
  onNearKanban: (near: boolean) => void;
  onMeetingZone: (inZone: boolean) => void;
  onChillingZone: (inZone: boolean) => void;
  onNearConsole: (near: boolean) => void;
  onNearJukebox: (near: boolean) => void;
  onNearTv: (near: boolean) => void;
  onNearBookshelf: (near: boolean) => void;
  onNearComputer: (screenIndex: number | null) => void;
  onNearDesk: (deskIndex: number | null) => void;
  onFocusRoomChange: (inRoom: boolean) => void;
  deskClaims: DeskClaim[];
  mySocketId: string | undefined;
  gameRef: React.MutableRefObject<Phaser.Game | null>;
  sceneRef: React.MutableRefObject<MainScene | null>;
}

export function GameCanvas({
  socketRef,
  playerName,
  roomId,
  players,
  inputEnabled,
  onNearWhiteboard,
  onNearKanban,
  onMeetingZone,
  onChillingZone,
  onNearConsole,
  onNearJukebox,
  onNearTv,
  onNearBookshelf,
  onNearComputer,
  onNearDesk,
  onFocusRoomChange,
  deskClaims,
  mySocketId,
  gameRef,
  sceneRef,
}: GameCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const inputEnabledRef = useRef(inputEnabled);
  const playersRef = useRef(players);
  const deskClaimsRef = useRef(deskClaims);
  const mySocketIdRef = useRef(mySocketId);

  // Keep refs in sync
  inputEnabledRef.current = inputEnabled;
  playersRef.current = players;
  deskClaimsRef.current = deskClaims;
  mySocketIdRef.current = mySocketId;

  const getInputEnabled = useCallback(() => inputEnabledRef.current, []);
  const getDeskClaims = useCallback(() => deskClaimsRef.current, []);
  const getMySocketId = useCallback(() => mySocketIdRef.current, []);

  useEffect(() => {
    if (!containerRef.current || gameRef.current) return;

    const config: Phaser.Types.Core.GameConfig = {
      type: Phaser.AUTO,
      parent: containerRef.current,
      pixelArt: true,
      antialias: false,
      roundPixels: true,
      physics: {
        default: 'arcade',
        arcade: {
          gravity: { x: 0, y: 0 },
          debug: false,
        },
      },
      scale: {
        mode: Phaser.Scale.RESIZE,
        autoCenter: Phaser.Scale.CENTER_BOTH,
      },
      backgroundColor: '#1a1a2e',
      // Boot scene loads/decodes audio, then starts MainScene
      scene: [BootScene, MainScene],
    };

    const game = new Phaser.Game(config);
    gameRef.current = game;

    const tryInjectScene = () => {
      const scene = game.scene.getScene('MainScene') as MainScene;
      if (scene && scene.scene.isActive('MainScene')) {
        sceneRef.current = scene;
        (scene as any)._socketRef = socketRef;
        (scene as any)._playerName = playerName;
        (scene as any)._roomId = roomId;
        (scene as any)._onNearWhiteboard = onNearWhiteboard;
        (scene as any)._onNearKanban = onNearKanban;
        (scene as any)._onMeetingZone = onMeetingZone;
        (scene as any)._onChillingZone = onChillingZone;
        (scene as any)._onNearConsole = onNearConsole;
        (scene as any)._onNearJukebox = onNearJukebox;
        (scene as any)._onNearTv = onNearTv;
        (scene as any)._onNearBookshelf = onNearBookshelf;
        (scene as any)._onNearComputer = onNearComputer;
        (scene as any)._onNearDesk = onNearDesk;
        (scene as any)._onFocusRoomChange = onFocusRoomChange;
        (scene as any)._getInputEnabled = getInputEnabled;
        (scene as any)._getDeskClaims = getDeskClaims;
        (scene as any)._getMySocketId = getMySocketId;
        // Socket ref is now set — register listeners if not yet done
        scene.retrySocketListeners();
        // Sync any players that arrived before the scene was ready
        // (React state may already have them from useSocket's initial-state handler)
        scene.syncExistingPlayers(playersRef.current);
        return true;
      }
      return false;
    };

    // Try on the 'ready' event from the game
    game.events.on('ready', () => {
      tryInjectScene();
    });

    // Also listen for when MainScene itself starts
    game.events.on('step', () => {
      if (!sceneRef.current) {
        tryInjectScene();
      }
    });

    // Fallback polling — stops once scene is found
    const poll = setInterval(() => {
      if (tryInjectScene()) {
        clearInterval(poll);
      }
    }, 200);

    return () => {
      clearInterval(poll);
      game.destroy(true);
      gameRef.current = null;
      sceneRef.current = null;
    };
  }, []);

  // Sync existing players when they change
  useEffect(() => {
    const scene = sceneRef.current;
    if (scene && players) {
      scene.syncExistingPlayers(players);
    }
  }, [players]);

  // Update input enabled state on the scene
  useEffect(() => {
    const scene = sceneRef.current;
    if (scene) {
      (scene as any)._getInputEnabled = getInputEnabled;
    }
  }, [inputEnabled, getInputEnabled]);

  // Push desk claim visuals to scene whenever claims change
  useEffect(() => {
    const scene = sceneRef.current;
    if (scene) {
      scene.updateDeskVisuals(deskClaims);
    }
  }, [deskClaims]);

  return (
    <div
      ref={containerRef}
      id="phaser-container"
      className="w-full h-full"
      style={{ imageRendering: 'pixelated' }}
      // Clicking the canvas blurs any focused text input (e.g. chat sidebar)
      // so movement keys are immediately active again
      onMouseDown={() => {
        const el = document.activeElement;
        if (
          el instanceof HTMLInputElement ||
          el instanceof HTMLTextAreaElement ||
          (el instanceof HTMLElement && el.isContentEditable)
        ) {
          el.blur();
        }
      }}
    />
  );
}
