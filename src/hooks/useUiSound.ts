/**
 * useUiSound — plays small UI sound effects via the Web Audio API.
 * Works outside Phaser (landing page, overlays). Respects sound settings.
 */
import { useCallback, useRef } from 'react';

type SfxKey =
  | 'sfx_hover'
  | 'sfx_select'
  | 'sfx_confirm'
  | 'sfx_room_enter'
  | 'sfx_chat'
  | 'sfx_join'
  | 'sfx_alert'
  | 'sfx_zone_enter'
  | 'sfx_interact'
  | 'task_incoming'
  | 'task_accept'
  | 'task_decline'
  | 'task_declined_notify';

const SFX_PATHS: Record<SfxKey, string> = {
  sfx_hover:             '/audio/sfx_hover.mp3',
  sfx_select:            '/audio/sfx_select.mp3',
  sfx_confirm:           '/audio/sfx_confirm.mp3',
  sfx_room_enter:        '/audio/sfx_room_enter.mp3',
  sfx_chat:              '/audio/sfx_chat.mp3',
  sfx_join:              '/audio/sfx_join.mp3',
  sfx_alert:             '/audio/sfx_alert.mp3',
  sfx_zone_enter:        '/audio/sfx_zone_enter.mp3',
  sfx_interact:          '/audio/sfx_interact.mp3',
  task_incoming:         '/sfx/task-incoming.mp3',
  task_accept:           '/sfx/task-accept.mp3',
  task_decline:          '/sfx/task-decline.mp3',
  task_declined_notify:  '/sfx/task-declined-notify.mp3',
};

export function useUiSound() {
  const ctxRef   = useRef<AudioContext | null>(null);
  const cacheRef = useRef<Partial<Record<SfxKey, AudioBuffer>>>({});

  const getCtx = useCallback((): AudioContext => {
    if (!ctxRef.current || ctxRef.current.state === 'closed') {
      ctxRef.current = new AudioContext();
    }
    return ctxRef.current;
  }, []);

  const load = useCallback(async (key: SfxKey): Promise<AudioBuffer | null> => {
    if (cacheRef.current[key]) return cacheRef.current[key]!;
    try {
      const ctx = getCtx();
      const res = await fetch(SFX_PATHS[key]);
      if (!res.ok) return null;
      const ab  = await res.arrayBuffer();
      const buf = await ctx.decodeAudioData(ab);
      cacheRef.current[key] = buf;
      return buf;
    } catch {
      return null;
    }
  }, [getCtx]);

  const play = useCallback(async (key: SfxKey, volume = 1) => {
    // Check global mute/volume settings
    const muted  = localStorage.getItem('nexus-sound-muted') === 'true';
    if (muted) return;
    const master = parseFloat(localStorage.getItem('nexus-sound-volume') ?? '0.8');

    const buf = await load(key);
    if (!buf) return;
    try {
      const ctx = getCtx();
      if (ctx.state === 'suspended') await ctx.resume();
      const src  = ctx.createBufferSource();
      src.buffer = buf;
      const gain = ctx.createGain();
      gain.gain.value = volume * (isNaN(master) ? 0.8 : master);
      src.connect(gain);
      gain.connect(ctx.destination);
      src.start();
    } catch {}
  }, [load, getCtx]);

  // Pre-warm: load all SFX in background
  const prewarm = useCallback(() => {
    for (const key of Object.keys(SFX_PATHS) as SfxKey[]) {
      load(key);
    }
  }, [load]);

  return { play, prewarm };
}
