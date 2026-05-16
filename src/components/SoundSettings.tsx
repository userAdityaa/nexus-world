/**
 * SoundSettings — floating panel with mute toggle + volume slider.
 * Can be embedded in HUD or used standalone (landing page).
 */
import { useState } from 'react';
import { Volume2, VolumeX, Music } from 'lucide-react';

interface SoundSettingsProps {
  muted: boolean;
  volume: number;
  onMute: (v: boolean) => void;
  onVolume: (v: number) => void;
}

export function SoundSettingsPanel({ muted, volume, onMute, onVolume }: SoundSettingsProps) {
  return (
    <div
      style={{
        background: '#0f0f23ee',
        border: '2px solid #3b3b6b',
        borderRadius: '0',
        padding: '14px 16px',
        minWidth: '200px',
        boxShadow: '0 8px 32px #00000088, 0 0 0 1px #7c3aed44',
      }}
    >
      <div style={{ fontFamily: "'Press Start 2P', monospace", fontSize: '8px', color: '#a78bfa', marginBottom: '14px', letterSpacing: '1px' }}>
        SOUND SETTINGS
      </div>

      {/* Mute toggle */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '14px' }}>
        <button
          onClick={() => onMute(!muted)}
          style={{
            display: 'flex', alignItems: 'center', gap: '8px',
            background: muted ? '#1e0a40' : '#1e293b',
            border: `2px solid ${muted ? '#ef4444' : '#22c55e'}`,
            color: muted ? '#ef4444' : '#22c55e',
            padding: '6px 10px',
            cursor: 'pointer',
            fontFamily: "'Press Start 2P', monospace",
            fontSize: '7px',
            width: '100%',
            justifyContent: 'center',
          }}
        >
          {muted ? <VolumeX size={12} /> : <Volume2 size={12} />}
          {muted ? 'MUTED' : 'SOUND ON'}
        </button>
      </div>

      {/* Volume slider */}
      <div style={{ opacity: muted ? 0.4 : 1, transition: 'opacity 0.2s' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
          <span style={{ fontFamily: "'Press Start 2P', monospace", fontSize: '6px', color: '#64748b' }}>VOLUME</span>
          <span style={{ fontFamily: "'Press Start 2P', monospace", fontSize: '6px', color: '#7c3aed' }}>
            {Math.round(volume * 100)}%
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={volume}
          disabled={muted}
          onChange={e => onVolume(parseFloat(e.target.value))}
          style={{
            width: '100%',
            accentColor: '#7c3aed',
            cursor: muted ? 'not-allowed' : 'pointer',
          }}
        />
      </div>
    </div>
  );
}

/** Small floating button + dropdown for in-game HUD */
export function SoundSettingsButton({ muted, volume, onMute, onVolume }: SoundSettingsProps) {
  const [open, setOpen] = useState(false);

  return (
    <div style={{ position: 'relative' }}>
      <button
        onClick={() => setOpen(o => !o)}
        title="Sound Settings"
        style={{
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          width: '32px', height: '32px',
          background: open ? '#1e1040' : '#0f0f23',
          border: `2px solid ${muted ? '#ef444488' : '#7c3aed88'}`,
          color: muted ? '#ef4444' : '#a78bfa',
          cursor: 'pointer',
          transition: 'all 0.15s',
        }}
      >
        {muted ? <VolumeX size={14} /> : <Music size={14} />}
      </button>

      {open && (
        <>
          {/* Click-away backdrop */}
          <div
            style={{ position: 'fixed', inset: 0, zIndex: 998 }}
            onClick={() => setOpen(false)}
          />
          <div style={{
            position: 'absolute',
            bottom: '38px',
            left: 0,
            zIndex: 999,
          }}>
            <SoundSettingsPanel
              muted={muted}
              volume={volume}
              onMute={v => { onMute(v); }}
              onVolume={onVolume}
            />
          </div>
        </>
      )}
    </div>
  );
}
