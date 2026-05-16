import Phaser from 'phaser';

/**
 * BootScene — loads and decodes all audio assets before the game starts.
 * Uses Phaser's built-in loader which decodes audio via decodeAudioData
 * under the hood for WebAudio. Transitions to MainScene when complete.
 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super({ key: 'BootScene' });
  }

  preload(): void {
    // Load all SFX from our local audio folder (CC0 procedurally generated)
    const sfx = [
      ['sfx_hover',      '/audio/sfx_hover.mp3'],
      ['sfx_select',     '/audio/sfx_select.mp3'],
      ['sfx_confirm',    '/audio/sfx_confirm.mp3'],
      ['sfx_room_enter', '/audio/sfx_room_enter.mp3'],
      ['sfx_footstep',   '/audio/sfx_footstep.mp3'],
      ['sfx_chat',       '/audio/sfx_chat.mp3'],
      ['sfx_join',       '/audio/sfx_join.mp3'],
      ['sfx_alert',      '/audio/sfx_alert.mp3'],
      ['sfx_zone_enter', '/audio/sfx_zone_enter.mp3'],
      ['sfx_interact',   '/audio/sfx_interact.mp3'],
    ] as const;

    for (const [key, url] of sfx) {
      this.load.audio(key, [url]);
    }

    // Legacy keys — map to new equivalents so no runtime breakage
    this.load.audio('join_sound',  ['/audio/sfx_join.mp3']);
    this.load.audio('walk_sound',  ['/audio/sfx_footstep.mp3']);
    this.load.audio('chat_sound',  ['/audio/sfx_chat.mp3']);
    this.load.audio('alert_sound', ['/audio/sfx_alert.mp3']);
  }

  create(): void {
    this.scene.start('MainScene');
  }
}
