import { useState, useEffect, useCallback } from 'react';
import { useLocation } from 'wouter';
import { useSocket } from '../hooks/useSocket';
import { useUiSound } from '../hooks/useUiSound';
import { useSoundSettings } from '../hooks/useSoundSettings';
import { SoundSettingsButton } from '../components/SoundSettings';

// ── Character definitions ─────────────────────────────────────────────────────
const MALE_CHARACTERS = [
  { id: 'male1',  label: 'WARRIOR',   img: '/sprites/char_male1.png'  },
  { id: 'male2',  label: 'ANALYST',   img: '/sprites/char_male2.png'  },
  { id: 'male3',  label: 'DESIGNER',  img: '/sprites/char_male3.png'  },
  { id: 'male4',  label: 'DEVELOPER', img: '/sprites/char_male4.png'  },
] as const;

const FEMALE_CHARACTERS = [
  { id: 'female1', label: 'STRATEGIST',   img: '/sprites/char_female1.png' },
  { id: 'female2', label: 'CREATIVE',     img: '/sprites/char_female3.png' },
  { id: 'female3', label: 'COMMUNICATOR', img: '/sprites/char_female2.png' },
  { id: 'female4', label: 'MANAGER',      img: '/sprites/char_female4.png' },
] as const;

const ALL_CHARS = [...MALE_CHARACTERS, ...FEMALE_CHARACTERS] as const;
type CharId = typeof ALL_CHARS[number]['id'];
const ALL_IDS = ALL_CHARS.map(c => c.id) as CharId[];

type Step = 'pick-character' | 'join';

const PF = "'Press Start 2P', monospace";

// ── Pixelated border via box-shadow (classic 9-patch pixel border trick) ──────
// Produces notched/stepped corners like pixel-art UI frames
const PIXEL_BORDER_PANEL = {
  // Outer glow ring
  outline: 'none',
  // The pixel border: 4px border + clipped corners via box-shadow layers
  border: '4px solid #7c3aed',
  // Clip the corners with same-bg-colored shadows to fake notched pixel corners
  boxShadow: [
    // notch top-left corner
    'inset 4px 4px 0 0 #5b21b6',
    // notch top-right corner  
    'inset -4px 4px 0 0 #5b21b6',
    // outer drop shadow (pixel-art style — offset, no blur)
    '6px 6px 0 0 #2e1065',
    '8px 8px 0 0 #1e0a40',
    // outer glow
    '0 0 0 2px #a78bfa',
  ].join(', '),
} as const;

// Logo box pixel border (smaller, tighter)
const PIXEL_BORDER_LOGO: React.CSSProperties = {
  border: '4px solid #7c3aed',
  boxShadow: [
    'inset 4px 4px 0 0 #9f5ef5',
    'inset -4px 4px 0 0 #5b21b6',
    'inset 4px -4px 0 0 #5b21b6',
    'inset -4px -4px 0 0 #3b0764',
    '4px 4px 0 0 #2e1065',
    '0 0 0 2px #a78bfa44',
    '0 0 32px 4px #7c3aed66',
  ].join(', '),
};

export default function LandingPage() {
  const [, navigate]  = useLocation();
  const { createRoom, connected } = useSocket();

  const [step, setStep]                 = useState<Step>('pick-character');
  const [selectedChar, setSelectedChar] = useState<CharId>('male1');
  const [name, setName]                 = useState('');
  const [roomCode, setRoomCode]         = useState('');
  const [error, setError]               = useState('');
  const [creating, setCreating]         = useState(false);
  const [hoverChar, setHoverChar]       = useState<string | null>(null);

  const { play: playUi, prewarm } = useUiSound();
  const { muted, volume, setMuted, setVolume } = useSoundSettings();

  // Pre-warm audio on first interaction
  useEffect(() => { prewarm(); }, [prewarm]);

  useEffect(() => {
    if (step !== 'pick-character') return;
    const handler = (e: KeyboardEvent) => {
      const idx = ALL_IDS.indexOf(selectedChar);
      if (e.key === 'ArrowRight') { setSelectedChar(ALL_IDS[Math.min(idx + 1, ALL_IDS.length - 1)]); playUi('sfx_hover', 0.5); }
      if (e.key === 'ArrowLeft')  { setSelectedChar(ALL_IDS[Math.max(idx - 1, 0)]); playUi('sfx_hover', 0.5); }
      if (e.key === 'ArrowDown')  { setSelectedChar(ALL_IDS[Math.min(idx + 4, ALL_IDS.length - 1)]); playUi('sfx_hover', 0.5); }
      if (e.key === 'ArrowUp')    { setSelectedChar(ALL_IDS[Math.max(idx - 4, 0)]); playUi('sfx_hover', 0.5); }
      if (e.key === 'e' || e.key === 'E' || e.key === 'Enter') { playUi('sfx_confirm', 0.7); setStep('join'); }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [step, selectedChar]);

  const handleCreate = useCallback(async () => {
    if (!name.trim()) { setError('Enter your display name'); return; }
    setCreating(true); setError('');
    try {
      const roomId = await createRoom();
      sessionStorage.setItem('nexus-name', name.trim());
      sessionStorage.setItem('nexus-character', selectedChar);
      playUi('sfx_room_enter', 0.7);
      navigate(`/room/${roomId}`);
    } catch { setError('Failed to create room'); }
    setCreating(false);
  }, [name, selectedChar, createRoom, navigate, playUi]);

  const handleJoin = useCallback(() => {
    if (!name.trim()) { setError('Enter your display name'); return; }
    if (roomCode.trim().length !== 6) { setError('Enter a valid 6-character room code'); return; }
    sessionStorage.setItem('nexus-name', name.trim());
    sessionStorage.setItem('nexus-character', selectedChar);
    playUi('sfx_room_enter', 0.7);
    navigate(`/room/${roomCode.trim().toUpperCase()}`);
  }, [name, roomCode, selectedChar, navigate, playUi]);

  const selectedMeta = ALL_CHARS.find(c => c.id === selectedChar)!;

  return (
    <div style={{
      minHeight: '100vh', width: '100vw',
      display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center',
      fontFamily: PF, overflow: 'hidden', position: 'relative',
    }}>
      {/* ── Background ── */}
      <div style={{
        position: 'fixed', inset: 0,
        backgroundImage: 'url(/bg-office.png)',
        backgroundSize: 'cover', backgroundPosition: 'center',
        zIndex: 0,
      }} />
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(10,8,30,0.32)', zIndex: 1 }} />

      {/* ── Sound settings button — bottom left ── */}
      <div style={{ position: 'fixed', bottom: '16px', left: '16px', zIndex: 100 }}>
        <SoundSettingsButton muted={muted} volume={volume} onMute={setMuted} onVolume={setVolume} />
      </div>

      <div style={{
        position: 'relative', zIndex: 2,
        width: '100%', maxWidth: '900px',
        padding: '16px 20px',
        display: 'flex', flexDirection: 'column',
        alignItems: 'center', gap: '0',
      }}>

        {/* ══════════════════════════════════════════
            NEXUS LOGO — pixel style, large
        ══════════════════════════════════════════ */}
        <div style={{ textAlign: 'center', marginBottom: '22px' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '20px', marginBottom: '12px' }}>

            {/* Globe icon — pixelated border box */}
            <div style={{
              width: '72px', height: '72px',
              background: 'linear-gradient(145deg, #8b45f5 0%, #6d28d9 60%, #4c1d95 100%)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              imageRendering: 'pixelated',
              flexShrink: 0,
              ...PIXEL_BORDER_LOGO,
            }}>
              <svg width="38" height="38" viewBox="0 0 24 24" fill="none" strokeWidth="2"
                style={{ imageRendering: 'pixelated' }}>
                <circle cx="12" cy="12" r="10" stroke="white" strokeWidth="2"/>
                <path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" stroke="white" strokeWidth="2"/>
              </svg>
            </div>

            {/* NEXUS text — large, pixel chunky style */}
            <div style={{
              fontSize: '72px',
              fontFamily: PF,
              color: '#ffffff',
              letterSpacing: '6px',
              lineHeight: 1,
              // Pixel chunky shadow: multiple offsets, no blur = blocky 3D effect
              textShadow: [
                '4px 0 0 #c4b5fd',
                '8px 0 0 #7c3aed',
                '0 4px 0 #c4b5fd',
                '4px 4px 0 #7c3aed',
                '8px 4px 0 #5b21b6',
                '0 8px 0 #7c3aed',
                '4px 8px 0 #5b21b6',
                '8px 8px 0 #3b0764',
                '0 0 60px #a78bfa88',
              ].join(', '),
              imageRendering: 'pixelated',
            }}>
              NEXUS
            </div>
          </div>

          {/* Subtitle */}
          <p style={{
            color: '#c4b5fd', fontSize: '9px',
            letterSpacing: '5px', margin: 0,
            textShadow: '0 1px 12px #7c3aed99',
          }}>
            ✦ YOUR VIRTUAL SPACE FOR COLLABORATION ✦
          </p>
        </div>

        {/* ══════════════════════════════════════════
            STEP 1 — Character Picker
        ══════════════════════════════════════════ */}
        {step === 'pick-character' && (
          <div style={{
            width: '100%',
            background: 'rgba(245,243,255,0.97)',
            imageRendering: 'pixelated',
            // Pixelated border: hard offset shadow layers, notched-corner feel
            border: '4px solid #7c3aed',
            boxShadow: [
              // inner bevel top
              'inset 4px 4px 0 0 #c4b5fd',
              // inner bevel bottom-right shadow
              'inset -4px -4px 0 0 #5b21b6',
              // outer pixel drop shadow — two layers for depth
              '6px 6px 0 0 #3b0764',
              '10px 10px 0 0 #1e0a4088',
              // outer highlight ring
              '0 0 0 2px #a78bfa',
            ].join(', '),
            overflow: 'visible',
            position: 'relative',
          }}>
            {/* Pixel corner notch overlays — cut the 4 corners */}
            <PixelCornerNotches color="rgba(245,243,255,0.97)" size={8} />

            {/* Purple header */}
            <div style={{
              background: 'linear-gradient(135deg, #7c3aed 0%, #5b21b6 100%)',
              padding: '22px 32px 18px',
              textAlign: 'center',
              borderBottom: '4px solid #3b0764',
              position: 'relative',
            }}>
              {/* Pixel corner notches on header */}
              <PixelCornerNotches color="#5b21b6" size={8} onlyTop />

              <div style={{
                color: '#fff', fontSize: '20px',
                letterSpacing: '4px', fontWeight: 'bold',
                marginBottom: '8px',
                textShadow: '2px 2px 0 #3b0764, 4px 4px 0 #1e0a40',
              }}>
                CHOOSE YOUR CHARACTER
              </div>
              <div style={{ color: '#ddd6fe', fontSize: '8px', letterSpacing: '3px' }}>
                ✦ Pick who you'll be in the world ✦
              </div>
            </div>

            <div style={{ padding: '26px 30px 0' }}>
              <SectionDivider label="MALE" />
              <div style={{
                display: 'grid', gridTemplateColumns: 'repeat(4,1fr)',
                gap: '16px', marginBottom: '22px',
              }}>
                {MALE_CHARACTERS.map(c => (
                  <CharCard
                    key={c.id} id={c.id} label={c.label} img={c.img}
                    selected={selectedChar === c.id}
                    hovered={hoverChar === c.id}
                    onSelect={() => { playUi('sfx_select', 0.6); setSelectedChar(c.id); }}
                    onHover={setHoverChar}
                    onHoverSound={() => playUi('sfx_hover', 0.4)}
                  />
                ))}
              </div>

              <SectionDivider label="FEMALE" />
              <div style={{
                display: 'grid', gridTemplateColumns: 'repeat(4,1fr)',
                gap: '16px', marginBottom: '26px',
              }}>
                {FEMALE_CHARACTERS.map(c => (
                  <CharCard
                    key={c.id} id={c.id} label={c.label} img={c.img}
                    selected={selectedChar === c.id}
                    hovered={hoverChar === c.id}
                    onSelect={() => { playUi('sfx_select', 0.6); setSelectedChar(c.id); }}
                    onHover={setHoverChar}
                    onHoverSound={() => playUi('sfx_hover', 0.4)}
                  />
                ))}
              </div>
            </div>

            {/* Continue button */}
            <div style={{ padding: '0 30px 28px' }}>
              <PixelButton onClick={() => { playUi('sfx_confirm', 0.7); setStep('join'); }}>
                CONTINUE WITH {selectedMeta.label} →
              </PixelButton>
            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════
            STEP 2 — Name + Join / Create
            Same width as step 1, two-column layout
        ══════════════════════════════════════════ */}
        {step === 'join' && (
          <div style={{
            width: '100%',
            background: 'rgba(245,243,255,0.97)',
            border: '4px solid #7c3aed',
            boxShadow: [
              'inset 4px 4px 0 0 #c4b5fd',
              'inset -4px -4px 0 0 #5b21b6',
              '6px 6px 0 0 #3b0764',
              '10px 10px 0 0 #1e0a4088',
              '0 0 0 2px #a78bfa',
            ].join(', '),
            overflow: 'visible',
            position: 'relative',
          }}>
            <PixelCornerNotches color="rgba(245,243,255,0.97)" size={8} />

            {/* Header — same as step 1 */}
            <div style={{
              background: 'linear-gradient(135deg, #7c3aed 0%, #5b21b6 100%)',
              padding: '22px 32px 18px',
              borderBottom: '4px solid #3b0764',
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              position: 'relative',
            }}>
              <PixelCornerNotches color="#5b21b6" size={8} onlyTop />

              <button
                onClick={() => { setStep('pick-character'); setError(''); }}
                style={{
                  background: 'rgba(0,0,0,0.3)', border: '3px solid #a78bfa',
                  color: '#fff', fontFamily: PF, fontSize: '8px',
                  padding: '8px 14px', cursor: 'pointer', letterSpacing: '1px',
                  boxShadow: '2px 2px 0 #3b0764',
                }}
              >← BACK</button>

              <div style={{ textAlign: 'center' }}>
                <div style={{
                  color: '#fff', fontSize: '20px',
                  letterSpacing: '4px', marginBottom: '8px',
                  textShadow: '2px 2px 0 #3b0764, 4px 4px 0 #1e0a40',
                  fontWeight: 'bold',
                }}>ENTER THE WORLD</div>
                <div style={{ color: '#ddd6fe', fontSize: '8px', letterSpacing: '3px' }}>
                  ✦ Playing as: {selectedMeta.label} ✦
                </div>
              </div>

              {/* Status dot in header */}
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '6px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <div style={{
                    width: '8px', height: '8px',
                    background: connected ? '#22c55e' : '#ef4444',
                    boxShadow: connected ? '0 0 8px #22c55e' : '0 0 8px #ef4444',
                  }}/>
                  <span style={{ color: '#ddd6fe', fontSize: '6px', letterSpacing: '1px' }}>
                    {connected ? 'CONNECTED' : 'CONNECTING'}
                  </span>
                </div>
              </div>
            </div>

            {/* Two-column body */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '0',
              minHeight: '360px',
            }}>
              {/* LEFT — selected character showcase */}
              <div style={{
                display: 'flex', flexDirection: 'column',
                alignItems: 'center', justifyContent: 'center',
                padding: '36px 24px',
                borderRight: '3px solid #e0d7ff',
                background: 'linear-gradient(145deg, #f5f0ff, #ede9fe)',
                gap: '16px',
              }}>
                {/* Big character display */}
                <div style={{
                  width: '180px', height: '220px',
                  display: 'flex', alignItems: 'flex-end', justifyContent: 'center',
                }}>
                  <img
                    src={selectedMeta.img} alt={selectedMeta.label}
                    style={{
                      width: '100%', height: '100%',
                      objectFit: 'contain',
                      filter: 'drop-shadow(0 0 20px #a78bfaaa) drop-shadow(0 8px 16px #7c3aed55)',
                    }}
                  />
                </div>

                {/* Character name plate */}
                <div style={{
                  background: '#7c3aed',
                  border: '3px solid #a78bfa',
                  boxShadow: '3px 3px 0 #3b0764',
                  padding: '8px 24px',
                  textAlign: 'center',
                }}>
                  <div style={{
                    color: '#fff', fontSize: '11px',
                    letterSpacing: '3px', fontFamily: PF,
                    textShadow: '1px 1px 0 #3b0764',
                  }}>{selectedMeta.label}</div>
                </div>

                {/* Change character hint */}
                <div style={{
                  color: '#9f7dea', fontSize: '6.5px',
                  letterSpacing: '1px', fontFamily: PF,
                  textAlign: 'center', lineHeight: 1.8,
                }}>
                  ← BACK TO CHANGE
                </div>
              </div>

              {/* RIGHT — form */}
              <div style={{ padding: '28px 32px', display: 'flex', flexDirection: 'column', gap: '18px' }}>
                {/* Name input */}
                <div>
                  <label style={{
                    display: 'block', color: '#6d28d9',
                    fontSize: '7px', marginBottom: '8px', letterSpacing: '1px',
                  }}>DISPLAY NAME</label>
                  <input
                    type="text" value={name}
                    onChange={e => { setName(e.target.value); setError(''); }}
                    onKeyDown={e => { if (e.key === 'Enter') handleCreate(); }}
                    placeholder="Your name..."
                    maxLength={20} autoFocus
                    style={{
                      width: '100%', background: '#fff',
                      border: '3px solid #c4b5fd', color: '#1e1b4b',
                      fontFamily: PF, fontSize: '10px',
                      padding: '12px 14px', outline: 'none', boxSizing: 'border-box',
                      boxShadow: 'inset 2px 2px 0 #e8e0ff',
                    }}
                    onFocus={e => (e.currentTarget.style.borderColor = '#7c3aed')}
                    onBlur={e => (e.currentTarget.style.borderColor = '#c4b5fd')}
                  />
                </div>

                <PixelButton onClick={handleCreate} disabled={creating || !connected}>
                  {creating ? '⟳ CREATING...' : '✦ CREATE NEW ROOM'}
                </PixelButton>

                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div style={{ flex: 1, height: '3px', background: 'linear-gradient(90deg,transparent,#c4b5fd)' }} />
                  <span style={{ color: '#9ca3af', fontSize: '6px', letterSpacing: '2px' }}>OR JOIN</span>
                  <div style={{ flex: 1, height: '3px', background: 'linear-gradient(90deg,#c4b5fd,transparent)' }} />
                </div>

                <div style={{ display: 'flex', gap: '10px' }}>
                  <input
                    type="text" value={roomCode}
                    onChange={e => { setRoomCode(e.target.value.toUpperCase().slice(0, 6)); setError(''); }}
                    onKeyDown={e => { if (e.key === 'Enter' && roomCode.length === 6) handleJoin(); }}
                    placeholder="XXXXXX" maxLength={6}
                    style={{
                      flex: 1, background: '#fff',
                      border: '3px solid #c4b5fd', color: '#1e1b4b',
                      fontFamily: PF, fontSize: '13px',
                      padding: '12px 10px', outline: 'none',
                      textAlign: 'center', letterSpacing: '6px', boxSizing: 'border-box',
                      boxShadow: 'inset 2px 2px 0 #e8e0ff',
                    }}
                    onFocus={e => (e.currentTarget.style.borderColor = '#7c3aed')}
                    onBlur={e => (e.currentTarget.style.borderColor = '#c4b5fd')}
                  />
                  <button
                    onClick={handleJoin}
                    disabled={!connected || roomCode.length !== 6}
                    style={{
                      background: roomCode.length === 6 && connected
                        ? 'linear-gradient(135deg,#1d4ed8,#1e3a8a)'
                        : '#e8e0ff',
                      border: '3px solid',
                      borderColor: roomCode.length === 6 && connected ? '#93c5fd' : '#c4b5fd',
                      color: roomCode.length === 6 && connected ? '#fff' : '#a78bfa',
                      fontFamily: PF, fontSize: '8px',
                      padding: '12px 14px',
                      cursor: roomCode.length === 6 && connected ? 'pointer' : 'not-allowed',
                      whiteSpace: 'nowrap', letterSpacing: '1px',
                      boxShadow: roomCode.length === 6 && connected
                        ? '0 4px 0 #1e3a8a, 2px 2px 0 #1e3a8a'
                        : 'none',
                    }}
                  >JOIN →</button>
                </div>

                {error && (
                  <div style={{
                    background: '#fef2f2', border: '3px solid #ef4444',
                    color: '#dc2626', fontSize: '7px',
                    padding: '10px 14px', textAlign: 'center', letterSpacing: '1px',
                    boxShadow: '2px 2px 0 #991b1b',
                  }}>⚠ {error}</div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ── Keyboard hints ── */}
        <div style={{
          marginTop: '18px',
          background: 'rgba(8,8,24,0.85)',
          border: '3px solid #2d2d4a',
          padding: '10px 24px',
          display: 'flex', alignItems: 'center',
          justifyContent: 'center', gap: '12px',
          boxShadow: '3px 3px 0 #0a0a1a',
        }}>
          {/* Arrow keys — each is a fixed 38×38px square pixel box with SVG arrow */}
          {([
            ['up',    'M10 14 L14 14 L14 6 L20 6 L20 14 L24 14 L17 22 Z',  'M17 4 L26 16 H20 V26 H14 V16 H8 Z'],
            ['down',  'M10 20 L14 20 L14 28 L20 28 L20 20 L24 20 L17 12 Z','M17 30 L26 18 H20 V8 H14 V18 H8 Z'],
            ['left',  'M20 10 L20 14 L28 14 L28 20 L20 20 L20 24 L12 17 Z','M30 17 L18 26 V20 H8 V14 H18 V8 Z'],
            ['right', 'M14 10 L14 14 L6 14 L6 20 L14 20 L14 24 L22 17 Z', 'M4 17 L16 8 V14 H26 V20 H16 V26 Z'],
          ] as [string, string, string][]).map(([dir, , path]) => (
            <div key={dir} style={{
              width: 38, height: 38,
              background: '#1e1e3a',
              border: '3px solid #4c1d95',
              boxShadow: '2px 2px 0 #0a0a1a, inset 0 1px 0 rgba(167,139,250,0.15)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              flexShrink: 0,
            }}>
              <svg width="22" height="22" viewBox="0 0 34 34" fill="none">
                <path d={path} fill="#a78bfa" />
              </svg>
            </div>
          ))}
          <span style={{ color: '#64748b', fontSize: '7px', letterSpacing: '1px' }}>Navigate</span>
          <span style={{ width: '2px', height: '20px', background: '#2d2d4a' }} />
          {/* E key — same box style */}
          <div style={{
            width: 38, height: 38,
            background: '#1e1e3a',
            border: '3px solid #4c1d95',
            boxShadow: '2px 2px 0 #0a0a1a, inset 0 1px 0 rgba(167,139,250,0.15)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            flexShrink: 0,
          }}>
            <span style={{ color: '#a78bfa', fontFamily: PF, fontSize: '12px', lineHeight: 1 }}>E</span>
          </div>
          <span style={{ color: '#64748b', fontSize: '7px', letterSpacing: '1px' }}>Select</span>
        </div>

      </div>
    </div>
  );
}

// ── Pixel corner notch overlay ────────────────────────────────────────────────
// Cuts corners with same-colored squares to simulate pixel-art stepped corners
function PixelCornerNotches({
  color, size = 8, onlyTop = false,
}: {
  color: string; size?: number; onlyTop?: boolean;
}) {
  const s: React.CSSProperties = {
    position: 'absolute', width: size, height: size,
    background: color, zIndex: 10, pointerEvents: 'none',
  };
  return (
    <>
      <div style={{ ...s, top: -4, left: -4 }} />
      <div style={{ ...s, top: -4, right: -4 }} />
      {!onlyTop && <div style={{ ...s, bottom: -4, left: -4 }} />}
      {!onlyTop && <div style={{ ...s, bottom: -4, right: -4 }} />}
    </>
  );
}

// ── Section divider ───────────────────────────────────────────────────────────
function SectionDivider({ label }: { label: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '14px' }}>
      <div style={{ flex: 1, height: '3px', background: 'linear-gradient(90deg,transparent,#c4b5fd)' }} />
      <span style={{
        background: '#7c3aed', color: '#fff',
        fontSize: '8px', padding: '6px 20px',
        letterSpacing: '3px', fontFamily: PF,
        boxShadow: '3px 3px 0 #3b0764, 0 0 0 2px #a78bfa44',
        textShadow: '1px 1px 0 #3b0764',
      }}>{label}</span>
      <div style={{ flex: 1, height: '3px', background: 'linear-gradient(90deg,#c4b5fd,transparent)' }} />
    </div>
  );
}

// ── Pixel Button ──────────────────────────────────────────────────────────────
function PixelButton({
  onClick, disabled = false, children,
}: {
  onClick: () => void; disabled?: boolean; children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      style={{
        width: '100%',
        background: disabled
          ? '#ede9fe'
          : 'linear-gradient(135deg, #8b45f5 0%, #7c3aed 50%, #6d28d9 100%)',
        border: '4px solid',
        borderColor: disabled ? '#c4b5fd' : '#a78bfa',
        color: disabled ? '#a78bfa' : '#fff',
        fontFamily: PF, fontSize: '13px',
        padding: '18px',
        cursor: disabled ? 'not-allowed' : 'pointer',
        letterSpacing: '3px',
        boxShadow: disabled
          ? 'none'
          : '0 6px 0 #3b0764, 4px 8px 0 #1e0a40, 0 0 0 2px #a78bfa44',
        transition: 'transform 0.08s, box-shadow 0.08s',
        textShadow: disabled ? 'none' : '1px 1px 0 #3b0764, 2px 2px 0 #1e0a40',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        imageRendering: 'pixelated',
      }}
      onMouseEnter={e => {
        if (disabled) return;
        e.currentTarget.style.transform = 'translateY(-2px)';
        e.currentTarget.style.boxShadow = '0 8px 0 #3b0764, 4px 10px 0 #1e0a40, 0 0 0 2px #a78bfa44';
      }}
      onMouseLeave={e => {
        if (disabled) return;
        e.currentTarget.style.transform = 'translateY(0)';
        e.currentTarget.style.boxShadow = '0 6px 0 #3b0764, 4px 8px 0 #1e0a40, 0 0 0 2px #a78bfa44';
      }}
      onMouseDown={e => {
        if (disabled) return;
        e.currentTarget.style.transform = 'translateY(4px)';
        e.currentTarget.style.boxShadow = '0 2px 0 #3b0764, 0 0 0 2px #a78bfa44';
      }}
      onMouseUp={e => {
        if (disabled) return;
        e.currentTarget.style.transform = 'translateY(-2px)';
        e.currentTarget.style.boxShadow = '0 8px 0 #3b0764, 4px 10px 0 #1e0a40, 0 0 0 2px #a78bfa44';
      }}
    >
      {children}
    </button>
  );
}

// ── Character Card ────────────────────────────────────────────────────────────
function CharCard({ id, label, img, selected, hovered, onSelect, onHover, onHoverSound }: {
  id: string; label: string; img: string;
  selected: boolean; hovered: boolean;
  onSelect: () => void;
  onHover: (id: string | null) => void;
  onHoverSound?: () => void;
}) {
  return (
    <button
      onClick={onSelect}
      onMouseEnter={() => { onHover(id); onHoverSound?.(); }}
      onMouseLeave={() => onHover(null)}
      style={{
        position: 'relative',
        background: selected
          ? 'linear-gradient(145deg,#ede9fe,#ddd6fe)'
          : hovered
            ? '#f5f0ff'
            : '#fff',
        border: selected ? '4px solid #7c3aed' : hovered ? '3px solid #a78bfa' : '3px solid #ddd6fe',
        padding: '16px 10px 12px',
        cursor: 'pointer',
        display: 'flex', flexDirection: 'column',
        alignItems: 'center', gap: '12px',
        transition: 'transform 0.1s, box-shadow 0.1s',
        transform: selected ? 'translateY(-5px)' : hovered ? 'translateY(-2px)' : 'none',
        boxShadow: selected
          ? 'inset 2px 2px 0 #c4b5fd, 0 8px 0 #3b0764, 4px 10px 0 #1e0a4066, 0 0 20px #7c3aed33'
          : hovered
            ? 'inset 1px 1px 0 #e8e0ff, 0 4px 0 #a78bfa55'
            : 'inset 1px 1px 0 #f0ecff, 0 3px 0 #ddd6fe',
        imageRendering: 'pixelated',
      }}
    >
      {/* ★ Selected badge */}
      {selected && (
        <div style={{
          position: 'absolute', top: '-11px', right: '-11px',
          width: '24px', height: '24px',
          background: '#7c3aed', border: '3px solid #a78bfa',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: '13px', color: '#fff', zIndex: 3,
          boxShadow: '2px 2px 0 #3b0764',
        }}>★</div>
      )}

      {/* Character image — bigger */}
      <div style={{
        width: '110px', height: '120px',
        display: 'flex', alignItems: 'flex-end', justifyContent: 'center',
      }}>
        <img
          src={img} alt={label}
          style={{
            width: '100%', height: '100%',
            objectFit: 'contain',
            imageRendering: 'auto',
            filter: selected
              ? 'drop-shadow(0 0 10px #a78bfaaa) drop-shadow(0 4px 8px #7c3aed55)'
              : hovered
                ? 'drop-shadow(0 3px 6px #7c3aed44)'
                : 'drop-shadow(0 2px 4px rgba(0,0,0,0.1))',
            transition: 'filter 0.15s, transform 0.1s',
            transform: selected ? 'scale(1.08)' : hovered ? 'scale(1.04)' : 'scale(1)',
          }}
        />
      </div>

      {/* Label */}
      <span style={{
        color: selected ? '#5b21b6' : '#6b7280',
        fontSize: '7px', letterSpacing: '0.5px',
        fontFamily: PF,
        fontWeight: selected ? 'bold' : 'normal',
        transition: 'color 0.12s',
        lineHeight: 1.4,
        textAlign: 'center',
        textShadow: selected ? '1px 1px 0 #c4b5fd' : 'none',
      }}>{label}</span>
    </button>
  );
}
