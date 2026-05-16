import { useState, useEffect, useCallback, useRef } from 'react';
import type { AmbientSound } from '../hooks/useAmbientAudio';

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

interface PomodoroOverlayProps {
  open: boolean;
  deskIndex: number;
  deskClaims: Array<{
    socketId: string;
    playerName: string;
    deskIndex: number;
    goal: string;
    durationSec: number;
    startedAt: number;
    endsAt: number;
  }>;
  mySocketId: string | undefined;
  onClaim: (deskIndex: number, goal: string, durationSec: number) => Promise<{ success: boolean }>;
  onRelease: () => void;
  onClose: () => void;
  // ambient sound
  currentSound: AmbientSound;
  onSwitchSound: (s: AmbientSound) => void;
}

// ─────────────────────────────────────────────────────────────────────────────
// Sound options
// ─────────────────────────────────────────────────────────────────────────────

const SOUND_OPTIONS: { id: AmbientSound; label: string; icon: string }[] = [
  { id: 'white-noise', label: 'WHITE NOISE', icon: '〰' },
  { id: 'rain',        label: 'RAIN',        icon: '🌧' },
  { id: 'library',     label: 'LIBRARY',     icon: '📚' },
];

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

// ─────────────────────────────────────────────────────────────────────────────
// PomodoroOverlay
// ─────────────────────────────────────────────────────────────────────────────

export function PomodoroOverlay({
  open,
  deskIndex,
  deskClaims,
  mySocketId,
  onClaim,
  onRelease,
  onClose,
  currentSound,
  onSwitchSound,
}: PomodoroOverlayProps) {
  // Setup phase
  const [phase, setPhase] = useState<'setup' | 'active'>('setup');
  const [goal, setGoal] = useState('');
  const [duration, setDuration] = useState<25 | 50 | 'custom'>(25);
  const [customMinutes, setCustomMinutes] = useState('30');
  const [claiming, setClaiming] = useState(false);
  const [error, setError] = useState('');

  // Active session (timer runs in React off endsAt from server)
  const [remaining, setRemaining] = useState(0);
  const [done, setDone] = useState(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const doneAudioRef = useRef(false);

  // Find my current claim
  const myClaim = deskClaims.find((c) => c.socketId === mySocketId);
  const deskClaim = deskClaims.find((c) => c.deskIndex === deskIndex);
  const deskOccupied = !!deskClaim && deskClaim.socketId !== mySocketId;

  // If I already have an active session for this desk, jump straight to active
  useEffect(() => {
    if (!open) return;
    if (myClaim && myClaim.deskIndex === deskIndex) {
      setPhase('active');
    } else {
      setPhase('setup');
      setDone(false);
    }
  }, [open, myClaim, deskIndex]);

  // Timer tick
  useEffect(() => {
    if (phase !== 'active' || !myClaim) return;

    const tick = () => {
      const rem = Math.max(0, Math.floor((myClaim.endsAt - Date.now()) / 1000));
      setRemaining(rem);
      if (rem === 0 && !done) {
        setDone(true);
        if (!doneAudioRef.current) {
          doneAudioRef.current = true;
          // Bell chime via Web Audio
          try {
            const ctx = new AudioContext();
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.frequency.value = 880;
            osc.type = 'sine';
            gain.gain.setValueAtTime(0.4, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 1.5);
            osc.start(ctx.currentTime);
            osc.stop(ctx.currentTime + 1.5);
          } catch {}
        }
      }
    };

    tick();
    intervalRef.current = setInterval(tick, 1000);
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, [phase, myClaim, done]);

  // Escape closes
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, onClose]);

  const handleStart = useCallback(async () => {
    setError('');
    setClaiming(true);
    const mins = duration === 'custom' ? parseInt(customMinutes, 10) || 25 : duration;
    const secs = mins * 60;
    const result = await onClaim(deskIndex, goal, secs);
    setClaiming(false);
    if (result.success) {
      doneAudioRef.current = false;
      setPhase('active');
    } else {
      setError('Desk just got claimed by someone else. Try another!');
    }
  }, [duration, customMinutes, goal, deskIndex, onClaim]);

  const handleRelease = useCallback(() => {
    onRelease();
    setPhase('setup');
    setDone(false);
    doneAudioRef.current = false;
    if (intervalRef.current) clearInterval(intervalRef.current);
    onClose();
  }, [onRelease, onClose]);

  if (!open) return null;

  const progressPct = myClaim
    ? Math.round(((myClaim.durationSec * 1000 - (myClaim.endsAt - Date.now())) / (myClaim.durationSec * 1000)) * 100)
    : 0;
  const clampedPct = Math.max(0, Math.min(100, progressPct));

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 60,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'rgba(0,0,0,0.6)',
      }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        style={{
          background: '#0f172a',
          border: '4px solid #22d3ee',
          boxShadow: '0 0 32px #22d3ee55, 6px 6px 0 #0e7490',
          width: 'min(420px, 96vw)',
          fontFamily: "'Press Start 2P', monospace",
          imageRendering: 'pixelated',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {/* Header */}
        <div
          style={{
            background: '#0e7490',
            padding: '12px 16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span style={{ color: '#cffafe', fontSize: '10px', letterSpacing: '1px' }}>
            {phase === 'setup' ? `🖥 DESK ${deskIndex + 1}` : '⏱ FOCUS SESSION'}
          </span>
          <button
            onClick={onClose}
            style={{
              background: '#0c4a6e',
              border: '2px solid #cffafe',
              color: '#cffafe',
              fontFamily: 'inherit',
              fontSize: '7px',
              padding: '5px 10px',
              cursor: 'pointer',
            }}
            onMouseEnter={(e) => (e.currentTarget.style.background = '#075985')}
            onMouseLeave={(e) => (e.currentTarget.style.background = '#0c4a6e')}
          >
            [ESC]
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '20px' }}>

          {/* ── SETUP PHASE ── */}
          {phase === 'setup' && (
            <>
              {deskOccupied && (
                <div
                  style={{
                    background: '#450a0a',
                    border: '2px solid #ef4444',
                    padding: '10px 14px',
                    fontSize: '7px',
                    color: '#fca5a5',
                    lineHeight: '2',
                  }}
                >
                  ⚠ {deskClaim!.playerName} is focusing here.<br />
                  Find another desk!
                </div>
              )}

              {!deskOccupied && (
                <>
                  {/* Duration picker */}
                  <div>
                    <p style={{ color: '#94a3b8', fontSize: '7px', marginBottom: '10px', letterSpacing: '1px' }}>
                      FOCUS DURATION
                    </p>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      {([25, 50, 'custom'] as const).map((opt) => (
                        <button
                          key={opt}
                          onClick={() => setDuration(opt)}
                          style={{
                            flex: 1,
                            background: duration === opt ? '#0e7490' : '#1e293b',
                            border: `2px solid ${duration === opt ? '#22d3ee' : '#334155'}`,
                            color: duration === opt ? '#cffafe' : '#64748b',
                            fontFamily: 'inherit',
                            fontSize: '8px',
                            padding: '10px 4px',
                            cursor: 'pointer',
                            transition: 'all 0.1s',
                          }}
                        >
                          {opt === 'custom' ? 'CUSTOM' : `${opt}m`}
                        </button>
                      ))}
                    </div>
                    {duration === 'custom' && (
                      <div style={{ marginTop: '10px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <input
                          type="number"
                          min={5}
                          max={180}
                          value={customMinutes}
                          onChange={(e) => setCustomMinutes(e.target.value)}
                          style={{
                            background: '#1e293b',
                            border: '2px solid #22d3ee',
                            color: '#cffafe',
                            fontFamily: 'inherit',
                            fontSize: '9px',
                            padding: '8px',
                            width: '70px',
                            outline: 'none',
                          }}
                          onFocus={(e) => e.stopPropagation()}
                        />
                        <span style={{ color: '#94a3b8', fontSize: '7px' }}>minutes</span>
                      </div>
                    )}
                  </div>

                  {/* Goal input */}
                  <div>
                    <p style={{ color: '#94a3b8', fontSize: '7px', marginBottom: '10px', letterSpacing: '1px' }}>
                      SESSION GOAL <span style={{ color: '#475569' }}>(optional)</span>
                    </p>
                    <input
                      type="text"
                      maxLength={60}
                      placeholder="e.g. Finish chapter 3..."
                      value={goal}
                      onChange={(e) => setGoal(e.target.value)}
                      style={{
                        width: '100%',
                        background: '#1e293b',
                        border: '2px solid #334155',
                        color: '#f1f5f9',
                        fontFamily: 'inherit',
                        fontSize: '7px',
                        padding: '10px',
                        outline: 'none',
                        boxSizing: 'border-box',
                      }}
                      onFocus={(e) => { e.stopPropagation(); (e.target as HTMLElement).style.borderColor = '#22d3ee'; }}
                      onBlur={(e) => { (e.target as HTMLElement).style.borderColor = '#334155'; }}
                    />
                  </div>

                  {error && (
                    <p style={{ color: '#ef4444', fontSize: '7px', lineHeight: '2' }}>{error}</p>
                  )}

                  {/* Start button */}
                  <button
                    onClick={handleStart}
                    disabled={claiming}
                    style={{
                      background: claiming ? '#0c4a6e' : '#0e7490',
                      border: '3px solid #22d3ee',
                      boxShadow: '3px 3px 0 #0e7490',
                      color: '#cffafe',
                      fontFamily: 'inherit',
                      fontSize: '9px',
                      padding: '14px',
                      cursor: claiming ? 'not-allowed' : 'pointer',
                      letterSpacing: '1px',
                    }}
                    onMouseEnter={(e) => { if (!claiming) (e.currentTarget as HTMLElement).style.background = '#155e75'; }}
                    onMouseLeave={(e) => { if (!claiming) (e.currentTarget as HTMLElement).style.background = '#0e7490'; }}
                  >
                    {claiming ? 'CLAIMING...' : '▶ START FOCUS'}
                  </button>
                </>
              )}

              {deskOccupied && (
                <button
                  onClick={onClose}
                  style={{
                    background: '#1e293b',
                    border: '2px solid #334155',
                    color: '#94a3b8',
                    fontFamily: 'inherit',
                    fontSize: '8px',
                    padding: '12px',
                    cursor: 'pointer',
                  }}
                >
                  CLOSE
                </button>
              )}
            </>
          )}

          {/* ── ACTIVE PHASE ── */}
          {phase === 'active' && myClaim && (
            <>
              {/* Done banner */}
              {done && (
                <div
                  style={{
                    background: '#052e16',
                    border: '2px solid #22c55e',
                    padding: '12px',
                    textAlign: 'center',
                    fontSize: '8px',
                    color: '#bbf7d0',
                    lineHeight: '2.5',
                  }}
                >
                  🎉 SESSION COMPLETE!<br />
                  <span style={{ fontSize: '6px', color: '#86efac' }}>Great work. Take a break!</span>
                </div>
              )}

              {/* Big timer */}
              <div style={{ textAlign: 'center' }}>
                <div
                  style={{
                    fontSize: done ? '28px' : '36px',
                    color: done ? '#22c55e' : remaining < 60 ? '#f87171' : '#22d3ee',
                    letterSpacing: '3px',
                    lineHeight: '1',
                    transition: 'color 0.3s',
                  }}
                >
                  {done ? '00:00' : formatTime(remaining)}
                </div>
                <p style={{ color: '#475569', fontSize: '6px', marginTop: '8px' }}>
                  {done ? 'FINISHED' : 'REMAINING'}
                </p>
              </div>

              {/* Progress bar */}
              <div
                style={{
                  background: '#1e293b',
                  border: '2px solid #334155',
                  height: '12px',
                  position: 'relative',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    height: '100%',
                    width: `${clampedPct}%`,
                    background: done ? '#22c55e' : 'linear-gradient(90deg, #0e7490, #22d3ee)',
                    transition: 'width 1s linear, background 0.3s',
                  }}
                />
              </div>

              {/* Goal display */}
              {myClaim.goal && (
                <div
                  style={{
                    background: '#1e293b',
                    border: '2px solid #334155',
                    padding: '10px 14px',
                    fontSize: '7px',
                    color: '#fbbf24',
                    lineHeight: '2',
                  }}
                >
                  🎯 {myClaim.goal}
                </div>
              )}

              {/* Release button */}
              <button
                onClick={handleRelease}
                style={{
                  background: '#450a0a',
                  border: '2px solid #ef4444',
                  boxShadow: '2px 2px 0 #7f1d1d',
                  color: '#fca5a5',
                  fontFamily: 'inherit',
                  fontSize: '8px',
                  padding: '12px',
                  cursor: 'pointer',
                  letterSpacing: '1px',
                }}
                onMouseEnter={(e) => ((e.currentTarget as HTMLElement).style.background = '#7f1d1d')}
                onMouseLeave={(e) => ((e.currentTarget as HTMLElement).style.background = '#450a0a')}
              >
                {done ? '✓ LEAVE DESK' : '■ END SESSION'}
              </button>
            </>
          )}

          {/* Already in session somewhere else */}
          {phase === 'active' && !myClaim && (
            <p style={{ color: '#94a3b8', fontSize: '7px', textAlign: 'center' }}>
              Loading session...
            </p>
          )}

          {/* ── AMBIENT SOUND SWITCHER ── always visible ── */}
          <div
            style={{
              borderTop: '2px solid #1e293b',
              paddingTop: '16px',
              marginTop: '4px',
            }}
          >
            <p style={{ color: '#475569', fontSize: '6px', marginBottom: '10px', letterSpacing: '1px' }}>
              🔊 AMBIENT SOUND
            </p>
            <div style={{ display: 'flex', gap: '6px' }}>
              {SOUND_OPTIONS.map((opt) => {
                const active = currentSound === opt.id;
                return (
                  <button
                    key={opt.id}
                    onClick={() => onSwitchSound(opt.id)}
                    style={{
                      flex: 1,
                      background: active ? '#164e63' : '#1e293b',
                      border: `2px solid ${active ? '#22d3ee' : '#334155'}`,
                      color: active ? '#cffafe' : '#64748b',
                      fontFamily: 'inherit',
                      fontSize: '6px',
                      padding: '8px 2px',
                      cursor: 'pointer',
                      lineHeight: '2',
                      transition: 'all 0.1s',
                      textAlign: 'center',
                    }}
                    onMouseEnter={(e) => {
                      if (!active) (e.currentTarget as HTMLElement).style.borderColor = '#0891b2';
                    }}
                    onMouseLeave={(e) => {
                      if (!active) (e.currentTarget as HTMLElement).style.borderColor = '#334155';
                    }}
                  >
                    <div>{opt.icon}</div>
                    <div>{opt.label}</div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
