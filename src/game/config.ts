import Phaser from 'phaser';
import { MainScene } from './scenes/MainScene';

export function createGameConfig(
  parent: string,
  socketRef: any,
  playerName: string,
  roomId: string,
  onNearWhiteboard: (near: boolean) => void,
  onMeetingZone: (inZone: boolean) => void,
  getInputEnabled: () => boolean
): Phaser.Types.Core.GameConfig {
  return {
    type: Phaser.AUTO,
    parent,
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
    scene: {
      key: 'MainScene',
      preload: function (this: Phaser.Scene) {
        MainScene.prototype.preload.call(this as MainScene);
      },
      create: function (this: Phaser.Scene) {
        const s = this as any;
        s._socketRef = socketRef;
        s._playerName = playerName;
        s._roomId = roomId;
        s._onNearWhiteboard = onNearWhiteboard;
        s._onMeetingZone = onMeetingZone;
        s._getInputEnabled = getInputEnabled;
        MainScene.prototype.create.call(this as MainScene);
      },
      update: function (this: Phaser.Scene, time: number, delta: number) {
        MainScene.prototype.update.call(this as MainScene, time, delta);
      },
    },
  };
}
