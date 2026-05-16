import { useState, useEffect, useRef, useCallback } from 'react';

export type AmbientSound = 'white-noise' | 'rain' | 'library';

interface AmbientNode {
  source: AudioBufferSourceNode | null;
  gain: GainNode | null;
}

function buildWhiteNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const sr = ctx.sampleRate;
  const buf = ctx.createBuffer(1, sr * 3, sr);
  const data = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < data.length; i++) {
    const white = Math.random() * 2 - 1;
    data[i] = (last + 0.02 * white) / 1.02;
    last = data[i]!;
    data[i]! *= 2.5;
  }
  return buf;
}

const VOLUMES: Record<AmbientSound, number> = {
  'white-noise': 0.15,
  'rain':        0.30,
  'library':     0.50,
};

const FADE_OUT_MS = 600;
const FADE_IN_SEC = 0.8;

export function useAmbientAudio() {
  const [active, setActive] = useState(false);
  const [sound, setSound]   = useState<AmbientSound>('white-noise');

  const ctxRef         = useRef<AudioContext | null>(null);
  const nodeRef        = useRef<AmbientNode>({ source: null, gain: null });
  const bufCache       = useRef<Partial<Record<AmbientSound, AudioBuffer>>>({});
  const loadingRef     = useRef<Partial<Record<AmbientSound, boolean>>>({});
  /** The sound we actually want playing right now */
  const intendedRef    = useRef<AmbientSound>('white-noise');
  const activeRef      = useRef(false);

  // keep refs in sync
  activeRef.current = active;

  // ── helpers ────────────────────────────────────────────────────────────────

  const getCtx = useCallback((): AudioContext => {
    if (!ctxRef.current || ctxRef.current.state === 'closed') {
      ctxRef.current = new AudioContext();
    }
    return ctxRef.current;
  }, []);

  /** Hard-stop current source immediately (no fade) */
  const stopHard = useCallback(() => {
    const { source } = nodeRef.current;
    nodeRef.current = { source: null, gain: null };
    try { source?.stop(); } catch {}
  }, []);

  /** Fade out and stop; resolves after fade completes */
  const fadeOut = useCallback((): Promise<void> => {
    const { source, gain } = nodeRef.current;
    nodeRef.current = { source: null, gain: null };
    if (!gain || !source) return Promise.resolve();
    return new Promise<void>((resolve) => {
      try {
        const ctx = ctxRef.current!;
        gain.gain.cancelScheduledValues(ctx.currentTime);
        gain.gain.setValueAtTime(gain.gain.value, ctx.currentTime);
        gain.gain.linearRampToValueAtTime(0, ctx.currentTime + FADE_OUT_MS / 1000);
        setTimeout(() => {
          try { source.stop(); } catch {}
          resolve();
        }, FADE_OUT_MS + 50);
      } catch {
        resolve();
      }
    });
  }, []);

  const playBuffer = useCallback((ctx: AudioContext, buf: AudioBuffer, type: AmbientSound) => {
    stopHard(); // make sure any lingering node is gone
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const gainNode = ctx.createGain();
    gainNode.gain.setValueAtTime(0, ctx.currentTime);
    gainNode.gain.linearRampToValueAtTime(VOLUMES[type], ctx.currentTime + FADE_IN_SEC);

    src.connect(gainNode);
    gainNode.connect(ctx.destination);
    src.start();

    nodeRef.current = { source: src, gain: gainNode };
  }, [stopHard]);

  /** Ensure buffer is loaded; resolves with it (or null on error) */
  const ensureBuffer = useCallback(async (type: AmbientSound): Promise<AudioBuffer | null> => {
    if (type === 'white-noise') {
      const ctx = getCtx();
      if (!bufCache.current['white-noise']) {
        bufCache.current['white-noise'] = buildWhiteNoiseBuffer(ctx);
      }
      return bufCache.current['white-noise']!;
    }

    if (bufCache.current[type]) return bufCache.current[type]!;

    // Already fetching — wait for it
    if (loadingRef.current[type]) {
      return new Promise((resolve) => {
        const poll = setInterval(() => {
          if (bufCache.current[type]) {
            clearInterval(poll);
            resolve(bufCache.current[type]!);
          } else if (!loadingRef.current[type]) {
            // fetch failed
            clearInterval(poll);
            resolve(null);
          }
        }, 100);
      });
    }

    loadingRef.current[type] = true;
    try {
      const ctx = getCtx();
      const url = type === 'rain' ? '/audio/rain.mp3' : '/audio/library.mp3';
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const ab = await res.arrayBuffer();
      const buf = await ctx.decodeAudioData(ab);
      bufCache.current[type] = buf;
      loadingRef.current[type] = false;
      return buf;
    } catch (e) {
      loadingRef.current[type] = false;
      console.warn(`[AmbientAudio] Failed to load ${type}:`, e);
      return null;
    }
  }, [getCtx]);

  /** Pre-load both MP3s in background so switching is instant */
  const prewarm = useCallback(() => {
    ensureBuffer('rain');
    ensureBuffer('library');
  }, [ensureBuffer]);

  /** Start playing a specific sound (handles fade-out of current first) */
  const playSound = useCallback(async (type: AmbientSound) => {
    intendedRef.current = type;
    const ctx = getCtx();
    if (ctx.state === 'suspended') await ctx.resume();

    // Fade out whatever's currently playing
    await fadeOut();

    // After fade, check we're still supposed to play this sound
    if (!activeRef.current || intendedRef.current !== type) return;

    const buf = await ensureBuffer(type);
    if (!buf) return;

    // Final check after async load
    if (!activeRef.current || intendedRef.current !== type) return;

    playBuffer(ctx, buf, type);
  }, [getCtx, fadeOut, ensureBuffer, playBuffer]);

  // ── public API ─────────────────────────────────────────────────────────────

  const enter = useCallback(() => {
    setActive(true);
    prewarm();
  }, [prewarm]);

  const leave = useCallback(() => {
    setActive(false);
  }, []);

  const switchSound = useCallback((next: AmbientSound) => {
    setSound(next);
  }, []);

  // ── effects ────────────────────────────────────────────────────────────────

  useEffect(() => {
    if (active) {
      playSound(sound);
    } else {
      fadeOut();
    }
    return () => { /* fadeOut handles cleanup */ };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  useEffect(() => {
    if (!active) return;
    playSound(sound);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sound]);

  useEffect(() => {
    return () => {
      stopHard();
      try { ctxRef.current?.close(); } catch {}
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { active, sound, enter, leave, switchSound };
}
