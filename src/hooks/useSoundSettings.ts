/**
 * useSoundSettings — global sound settings stored in localStorage.
 * Provides muted state + master volume, shared across all sound subsystems.
 */
import { useState, useEffect, useCallback } from 'react';

const LS_MUTED  = 'nexus-sound-muted';
const LS_VOLUME = 'nexus-sound-volume';

export function useSoundSettings() {
  const [muted,  setMutedState]  = useState<boolean>(() => localStorage.getItem(LS_MUTED) === 'true');
  const [volume, setVolumeState] = useState<number>(() => {
    const v = parseFloat(localStorage.getItem(LS_VOLUME) ?? '0.8');
    return isNaN(v) ? 0.8 : Math.min(1, Math.max(0, v));
  });

  const setMuted = useCallback((v: boolean) => {
    setMutedState(v);
    localStorage.setItem(LS_MUTED, String(v));
  }, []);

  const setVolume = useCallback((v: number) => {
    const clamped = Math.min(1, Math.max(0, v));
    setVolumeState(clamped);
    localStorage.setItem(LS_VOLUME, String(clamped));
  }, []);

  return { muted, volume, setMuted, setVolume };
}
