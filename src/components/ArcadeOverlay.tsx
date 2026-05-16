import { useState, useEffect, useRef, useCallback } from 'react';

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

type Game = 'flappy' | 'snake' | 'impostor' | null;

interface ArcadeOverlayProps {
  active: boolean;
  onClose: () => void;
}

// ─────────────────────────────────────────────────────────────────────────────
// Retro Styles (injected once)
// ─────────────────────────────────────────────────────────────────────────────

const ARCADE_STYLES = `
@import url('https://fonts.googleapis.com/css2?family=Press+Start+2P&display=swap');

.pixel-font { font-family: 'Press Start 2P', monospace; }

.arcade-crt::before {
  content: '';
  position: absolute;
  inset: 0;
  background: repeating-linear-gradient(0deg, transparent, transparent 2px, rgba(0,0,0,0.07) 2px, rgba(0,0,0,0.07) 4px);
  pointer-events: none;
  z-index: 10;
  border-radius: inherit;
}
.arcade-crt::after {
  content: '';
  position: absolute;
  inset: 0;
  background: radial-gradient(ellipse at center, transparent 50%, rgba(0,0,0,0.55) 100%);
  pointer-events: none;
  z-index: 11;
  border-radius: inherit;
}

@keyframes arcade-slide-in {
  from { transform: scale(0.92) translateY(-8px); opacity: 0; }
  to { transform: scale(1) translateY(0); opacity: 1; }
}
@keyframes arcade-flicker {
  0%,19%,21%,23%,25%,54%,56%,100% { opacity: 1; }
  20%,24%,55% { opacity: 0.97; }
}
@keyframes coin-bounce {
  0%,100% { transform: translateY(0); }
  50% { transform: translateY(-6px); }
}
@keyframes menu-blink {
  0%,100% { opacity: 1; }
  50% { opacity: 0; }
}
@keyframes pixel-glow {
  0%,100% { box-shadow: 0 0 6px #7c3aed, 0 0 12px #7c3aed88; }
  50% { box-shadow: 0 0 14px #7c3aed, 0 0 28px #7c3aedaa, 0 0 42px #7c3aed44; }
}
@keyframes scanline-arcade {
  0% { transform: translateY(-100%); }
  100% { transform: translateY(100vh); }
}

.arcade-panel {
  animation: arcade-slide-in 0.2s steps(4) forwards, arcade-flicker 10s infinite;
}

.arcade-btn {
  font-family: 'Press Start 2P', monospace;
  cursor: pointer;
  border: 3px solid;
  transition: none;
  image-rendering: pixelated;
  position: relative;
  letter-spacing: 0.5px;
}
.arcade-btn:active { transform: translate(2px, 2px); }

.arcade-btn-purple {
  background: #7c3aed;
  color: #fff;
  border-color: #a78bfa #3b0764 #3b0764 #a78bfa;
  box-shadow: 4px 4px 0 #2e1065;
  text-shadow: 0 0 8px #c4b5fd88;
}
.arcade-btn-purple:hover { background: #8b5cf6; animation: pixel-glow 1s infinite; }

.arcade-btn-ghost {
  background: #0f0a1e;
  color: #7c3aed;
  border-color: #7c3aed88 #2e1065 #2e1065 #7c3aed88;
  box-shadow: 3px 3px 0 #05020c;
}
.arcade-btn-ghost:hover { background: #1a0f2e; color: #a78bfa; }

.arcade-btn-red {
  background: #ef4444;
  color: #fff;
  border-color: #fca5a5 #7f1d1d #7f1d1d #fca5a5;
  box-shadow: 4px 4px 0 #450a0a;
}
.arcade-btn-red:hover { background: #f87171; }

.game-card {
  border: 3px solid #7c3aed44;
  background: #0f0a1e;
  cursor: pointer;
  transition: none;
  position: relative;
  overflow: hidden;
  image-rendering: pixelated;
}
.game-card:hover {
  border-color: #7c3aed;
  background: #140c28;
  animation: pixel-glow 0.8s infinite;
}
.game-card:active { transform: translate(2px, 2px); }

.arcade-scanline {
  position: absolute;
  left: 0; right: 0;
  height: 40px;
  background: linear-gradient(transparent, rgba(124,58,237,0.05), transparent);
  animation: scanline-arcade 4s linear infinite;
  pointer-events: none;
  z-index: 12;
}
`;

function injectArcadeStyles() {
  if (document.getElementById('arcade-overlay-styles')) return;
  const el = document.createElement('style');
  el.id = 'arcade-overlay-styles';
  el.textContent = ARCADE_STYLES;
  document.head.appendChild(el);
}

// ─────────────────────────────────────────────────────────────────────────────
// FLAPPY BIRD
// ─────────────────────────────────────────────────────────────────────────────

const FLAPPY_W = 340;
const FLAPPY_H = 460;
const GRAVITY = 0.5;
const JUMP = -9;
const PIPE_W = 52;
const PIPE_GAP = 140;
const PIPE_SPEED = 2.4;

interface FlappyState {
  bird: { y: number; vy: number };
  pipes: { x: number; top: number }[];
  score: number;
  alive: boolean;
  started: boolean;
  frame: number;
}

function FlappyBird({ onExit }: { onExit: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<FlappyState>({
    bird: { y: FLAPPY_H / 2, vy: 0 },
    pipes: [],
    score: 0,
    alive: false,
    started: false,
    frame: 0,
  });
  const rafRef = useRef<number>(0);
  const [display, setDisplay] = useState({ score: 0, alive: true, started: false });

  const reset = useCallback(() => {
    stateRef.current = {
      bird: { y: FLAPPY_H / 2, vy: 0 },
      pipes: [{ x: FLAPPY_W + 60, top: 80 + Math.random() * 160 }],
      score: 0,
      alive: true,
      started: false,
      frame: 0,
    };
    setDisplay({ score: 0, alive: true, started: false });
  }, []);

  const flap = useCallback(() => {
    const s = stateRef.current;
    if (!s.alive) { reset(); return; }
    if (!s.started) s.started = true;
    s.bird.vy = JUMP;
    setDisplay(d => ({ ...d, started: true }));
  }, [reset]);

  useEffect(() => {
    injectArcadeStyles();
    reset();

    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.key === 'ArrowUp') { e.preventDefault(); flap(); }
    };
    window.addEventListener('keydown', onKey);

    const draw = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d')!;
      const s = stateRef.current;

      // Background — pixel sky
      ctx.fillStyle = '#0a0620';
      ctx.fillRect(0, 0, FLAPPY_W, FLAPPY_H);

      // Pixel stars
      ctx.fillStyle = '#a78bfa44';
      for (let i = 0; i < 30; i++) {
        const sx = ((i * 137 + s.frame * 0.2) % FLAPPY_W);
        const sy = (i * 73) % (FLAPPY_H * 0.6);
        ctx.fillRect(Math.floor(sx), Math.floor(sy), 2, 2);
      }

      // Ground
      ctx.fillStyle = '#1e1040';
      ctx.fillRect(0, FLAPPY_H - 40, FLAPPY_W, 40);
      // Ground stripe
      ctx.fillStyle = '#2d1a6e';
      ctx.fillRect(0, FLAPPY_H - 40, FLAPPY_W, 4);

      if (s.started && s.alive) {
        // Physics
        s.bird.vy += GRAVITY;
        s.bird.y += s.bird.vy;

        // Pipes
        for (const p of s.pipes) {
          p.x -= PIPE_SPEED;
        }
        // New pipe
        const last = s.pipes[s.pipes.length - 1]!;
        if (last.x < FLAPPY_W - 200) {
          s.pipes.push({ x: FLAPPY_W + 20, top: 60 + Math.random() * (FLAPPY_H - PIPE_GAP - 100) });
        }
        // Remove off-screen
        s.pipes = s.pipes.filter(p => p.x > -PIPE_W);
        // Score
        for (const p of s.pipes) {
          if (Math.abs(p.x - 80) < PIPE_SPEED + 0.5) {
            s.score++;
            setDisplay(d => ({ ...d, score: s.score }));
          }
        }
        // Collision
        const bx = 80, by = s.bird.y, br = 12;
        if (by + br > FLAPPY_H - 40 || by - br < 0) {
          s.alive = false;
          setDisplay(d => ({ ...d, alive: false }));
        }
        for (const p of s.pipes) {
          if (bx + br > p.x && bx - br < p.x + PIPE_W) {
            if (by - br < p.top || by + br > p.top + PIPE_GAP) {
              s.alive = false;
              setDisplay(d => ({ ...d, alive: false }));
            }
          }
        }
      }

      // Draw pipes (pixel style)
      for (const p of s.pipes) {
        // top pipe
        ctx.fillStyle = '#7c3aed';
        ctx.fillRect(p.x, 0, PIPE_W, p.top);
        ctx.fillStyle = '#5b21b6';
        ctx.fillRect(p.x + 4, 0, 4, p.top);
        // pipe cap
        ctx.fillStyle = '#a78bfa';
        ctx.fillRect(p.x - 4, p.top - 16, PIPE_W + 8, 16);
        // bottom pipe
        ctx.fillStyle = '#7c3aed';
        ctx.fillRect(p.x, p.top + PIPE_GAP, PIPE_W, FLAPPY_H - p.top - PIPE_GAP);
        ctx.fillStyle = '#5b21b6';
        ctx.fillRect(p.x + 4, p.top + PIPE_GAP, 4, FLAPPY_H - p.top - PIPE_GAP);
        // pipe cap
        ctx.fillStyle = '#a78bfa';
        ctx.fillRect(p.x - 4, p.top + PIPE_GAP, PIPE_W + 8, 16);
      }

      // Draw bird (pixel sprite)
      const bx = 80, by = s.bird.y;
      const tilt = Math.min(Math.max(s.bird.vy * 3, -30), 60) * Math.PI / 180;
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(tilt);
      // Body
      ctx.fillStyle = '#facc15';
      ctx.fillRect(-10, -8, 20, 16);
      // Wing flap
      ctx.fillStyle = '#f59e0b';
      const wingY = Math.sin(s.frame * 0.3) * 4;
      ctx.fillRect(-14, -4 + wingY, 8, 8);
      // Eye
      ctx.fillStyle = '#fff';
      ctx.fillRect(4, -6, 8, 8);
      ctx.fillStyle = '#000';
      ctx.fillRect(8, -4, 4, 4);
      // Beak
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(10, -2, 8, 4);
      ctx.restore();

      // Score display
      ctx.fillStyle = '#facc15';
      ctx.font = '12px "Press Start 2P", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(String(s.score), FLAPPY_W / 2, 30);

      // CRT scanlines
      for (let y = 0; y < FLAPPY_H; y += 4) {
        ctx.fillStyle = 'rgba(0,0,0,0.06)';
        ctx.fillRect(0, y, FLAPPY_W, 2);
      }

      s.frame++;
    };

    const loop = () => {
      draw();
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafRef.current);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  // Separate flap effect to keep closure fresh
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.key === 'ArrowUp') { e.preventDefault(); flap(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [flap]);

  return (
    <div className="pixel-font" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, position: 'relative', zIndex: 20 }}>
      <div style={{ position: 'relative', border: '4px solid #7c3aed', boxShadow: '0 0 20px #7c3aed88, 0 0 40px #7c3aed44' }}>
        <canvas
          ref={canvasRef}
          width={FLAPPY_W}
          height={FLAPPY_H}
          style={{ display: 'block', cursor: 'pointer', imageRendering: 'pixelated' }}
          onClick={flap}
        />
        {/* Overlays */}
        {!display.started && display.alive && (
          <div style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(5,2,12,0.7)',
            gap: 16,
          }}>
            <div style={{ fontSize: 18, animation: 'coin-bounce 1s infinite' }}>🐦</div>
            <div style={{ color: '#facc15', fontSize: 11, letterSpacing: 2, textShadow: '0 0 10px #facc15' }}>FLAPPY BIRD</div>
            <div style={{ color: '#a78bfa', fontSize: 8, animation: 'menu-blink 1s infinite' }}>PRESS SPACE / TAP TO START</div>
          </div>
        )}
        {!display.alive && (
          <div style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(5,2,12,0.8)',
            gap: 12,
          }}>
            <div style={{ color: '#ef4444', fontSize: 12, letterSpacing: 2, textShadow: '0 0 10px #ef4444' }}>GAME OVER</div>
            <div style={{ color: '#facc15', fontSize: 8 }}>SCORE: {display.score}</div>
            <div style={{ color: '#a78bfa', fontSize: 7, animation: 'menu-blink 1s infinite', marginTop: 8 }}>PRESS SPACE TO RETRY</div>
          </div>
        )}
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button
          className="arcade-btn arcade-btn-ghost"
          style={{ fontSize: 8, padding: '6px 12px' }}
          onClick={onExit}
        >
          ◀ BACK
        </button>
        <div style={{ color: '#7c3aed', fontSize: 8, display: 'flex', alignItems: 'center', gap: 4 }}>
          SCORE: <span style={{ color: '#facc15' }}>{display.score}</span>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// SNAKE GAME
// ─────────────────────────────────────────────────────────────────────────────

const SNAKE_COLS = 20;
const SNAKE_ROWS = 18;
const CELL = 20;
const SNAKE_W = SNAKE_COLS * CELL;
const SNAKE_H = SNAKE_ROWS * CELL;
const TICK_MS = 110;

type Dir = 'up' | 'down' | 'left' | 'right';
interface Pt { x: number; y: number; }

function SnakeGame({ onExit }: { onExit: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const snakeRef = useRef<Pt[]>([{ x: 10, y: 9 }, { x: 9, y: 9 }, { x: 8, y: 9 }]);
  const dirRef = useRef<Dir>('right');
  const nextDirRef = useRef<Dir>('right');
  const foodRef = useRef<Pt>({ x: 15, y: 9 });
  const scoreRef = useRef(0);
  const aliveRef = useRef(false);
  const startedRef = useRef(false);
  const [display, setDisplay] = useState({ score: 0, alive: true, started: false });
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const rafRef = useRef<number>(0);
  const frameRef = useRef(0);

  const randomFood = useCallback((snake: Pt[]): Pt => {
    let pos: Pt;
    do {
      pos = { x: Math.floor(Math.random() * SNAKE_COLS), y: Math.floor(Math.random() * SNAKE_ROWS) };
    } while (snake.some(s => s.x === pos.x && s.y === pos.y));
    return pos;
  }, []);

  const resetGame = useCallback(() => {
    const snake = [{ x: 10, y: 9 }, { x: 9, y: 9 }, { x: 8, y: 9 }];
    snakeRef.current = snake;
    dirRef.current = 'right';
    nextDirRef.current = 'right';
    foodRef.current = randomFood(snake);
    scoreRef.current = 0;
    aliveRef.current = false;
    startedRef.current = false;
    setDisplay({ score: 0, alive: true, started: false });
  }, [randomFood]);

  const startGame = useCallback(() => {
    if (startedRef.current) return;
    aliveRef.current = true;
    startedRef.current = true;
    setDisplay(d => ({ ...d, started: true }));
  }, []);

  useEffect(() => {
    injectArcadeStyles();
    resetGame();

    const onKey = (e: KeyboardEvent) => {
      const map: Record<string, Dir> = {
        ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
        w: 'up', s: 'down', a: 'left', d: 'right',
        W: 'up', S: 'down', A: 'left', D: 'right',
      };
      if (e.key === ' ' || e.key === 'Enter') {
        if (!startedRef.current) startGame();
        else if (!aliveRef.current) resetGame();
        return;
      }
      const d = map[e.key];
      if (!d) return;
      e.preventDefault();
      if (!startedRef.current) { startGame(); }
      const cur = dirRef.current;
      if ((d === 'up' && cur !== 'down') || (d === 'down' && cur !== 'up') ||
          (d === 'left' && cur !== 'right') || (d === 'right' && cur !== 'left')) {
        nextDirRef.current = d;
      }
    };
    window.addEventListener('keydown', onKey);

    // Tick
    intervalRef.current = setInterval(() => {
      if (!aliveRef.current || !startedRef.current) return;
      dirRef.current = nextDirRef.current;
      const head = snakeRef.current[0]!;
      const dx = dirRef.current === 'right' ? 1 : dirRef.current === 'left' ? -1 : 0;
      const dy = dirRef.current === 'down' ? 1 : dirRef.current === 'up' ? -1 : 0;
      const nx = head.x + dx;
      const ny = head.y + dy;
      // Wall collision
      if (nx < 0 || nx >= SNAKE_COLS || ny < 0 || ny >= SNAKE_ROWS) {
        aliveRef.current = false;
        setDisplay(d => ({ ...d, alive: false }));
        return;
      }
      // Self collision
      if (snakeRef.current.some(s => s.x === nx && s.y === ny)) {
        aliveRef.current = false;
        setDisplay(d => ({ ...d, alive: false }));
        return;
      }
      const newSnake = [{ x: nx, y: ny }, ...snakeRef.current];
      const ate = nx === foodRef.current.x && ny === foodRef.current.y;
      if (ate) {
        scoreRef.current += 10;
        foodRef.current = randomFood(newSnake);
        setDisplay(d => ({ ...d, score: scoreRef.current }));
      } else {
        newSnake.pop();
      }
      snakeRef.current = newSnake;
    }, TICK_MS);

    // Draw loop
    const draw = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d')!;

      // BG
      ctx.fillStyle = '#050f0a';
      ctx.fillRect(0, 0, SNAKE_W, SNAKE_H);

      // Grid
      ctx.strokeStyle = '#0d2b1d';
      ctx.lineWidth = 1;
      for (let x = 0; x <= SNAKE_COLS; x++) {
        ctx.beginPath(); ctx.moveTo(x * CELL, 0); ctx.lineTo(x * CELL, SNAKE_H); ctx.stroke();
      }
      for (let y = 0; y <= SNAKE_ROWS; y++) {
        ctx.beginPath(); ctx.moveTo(0, y * CELL); ctx.lineTo(SNAKE_W, y * CELL); ctx.stroke();
      }

      // Food (blinking pixel apple)
      const f = foodRef.current;
      const foodBlink = Math.sin(frameRef.current * 0.15) > 0;
      ctx.fillStyle = foodBlink ? '#ef4444' : '#dc2626';
      ctx.fillRect(f.x * CELL + 3, f.y * CELL + 3, CELL - 6, CELL - 6);
      // stem
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(f.x * CELL + CELL / 2 - 1, f.y * CELL + 1, 2, 4);

      // Snake
      const snake = snakeRef.current;
      snake.forEach((seg, i) => {
        const isHead = i === 0;
        if (isHead) {
          ctx.fillStyle = '#22c55e';
        } else {
          const ratio = 1 - (i / snake.length) * 0.4;
          ctx.fillStyle = `rgba(34,197,94,${ratio})`;
        }
        ctx.fillRect(seg.x * CELL + 1, seg.y * CELL + 1, CELL - 2, CELL - 2);
        // pixel highlight
        if (isHead) {
          ctx.fillStyle = '#4ade80';
          ctx.fillRect(seg.x * CELL + 2, seg.y * CELL + 2, CELL / 2, CELL / 2 - 1);
          // eyes
          const ex = dirRef.current === 'left' ? -4 : 4;
          const ey = dirRef.current === 'up' ? -4 : dirRef.current === 'down' ? 4 : 0;
          ctx.fillStyle = '#fff';
          ctx.fillRect(seg.x * CELL + CELL / 2 + ex - 2, seg.y * CELL + CELL / 2 + ey - 2, 4, 4);
          ctx.fillStyle = '#000';
          ctx.fillRect(seg.x * CELL + CELL / 2 + ex, seg.y * CELL + CELL / 2 + ey - 1, 2, 2);
        } else {
          ctx.fillStyle = '#16a34a';
          ctx.fillRect(seg.x * CELL + 3, seg.y * CELL + 3, 4, 4);
        }
      });

      // Score
      ctx.fillStyle = '#22c55e';
      ctx.font = '10px "Press Start 2P", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`${scoreRef.current}`, 8, 18);

      // CRT scanlines
      for (let y = 0; y < SNAKE_H; y += 4) {
        ctx.fillStyle = 'rgba(0,0,0,0.05)';
        ctx.fillRect(0, y, SNAKE_W, 2);
      }

      frameRef.current++;
      rafRef.current = requestAnimationFrame(draw);
    };
    rafRef.current = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(rafRef.current);
      if (intervalRef.current) clearInterval(intervalRef.current);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  return (
    <div className="pixel-font" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, position: 'relative', zIndex: 20 }}>
      <div style={{ position: 'relative', border: '4px solid #22c55e', boxShadow: '0 0 20px #22c55e88, 0 0 40px #22c55e44' }}>
        <canvas
          ref={canvasRef}
          width={SNAKE_W}
          height={SNAKE_H}
          style={{ display: 'block', imageRendering: 'pixelated' }}
        />
        {!display.started && display.alive && (
          <div style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(2,8,4,0.75)',
            gap: 16,
          }}>
            <div style={{ fontSize: 20 }}>🐍</div>
            <div style={{ color: '#22c55e', fontSize: 11, letterSpacing: 2, textShadow: '0 0 10px #22c55e' }}>SNAKE</div>
            <div style={{ color: '#4ade80', fontSize: 7, animation: 'menu-blink 1s infinite' }}>SPACE / ENTER TO START</div>
            <div style={{ color: '#14532d', fontSize: 6, marginTop: 4 }}>ARROW KEYS OR WASD</div>
          </div>
        )}
        {!display.alive && (
          <div style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(2,8,4,0.82)',
            gap: 12,
          }}>
            <div style={{ color: '#ef4444', fontSize: 11, letterSpacing: 2, textShadow: '0 0 10px #ef4444' }}>GAME OVER</div>
            <div style={{ color: '#22c55e', fontSize: 8 }}>SCORE: {display.score}</div>
            <div style={{ color: '#4ade80', fontSize: 7, animation: 'menu-blink 1s infinite', marginTop: 8 }}>SPACE TO RETRY</div>
          </div>
        )}
      </div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <button
          className="arcade-btn arcade-btn-ghost"
          style={{ fontSize: 8, padding: '6px 12px' }}
          onClick={onExit}
        >
          ◀ BACK
        </button>
        <div style={{ color: '#22c55e', fontSize: 8 }}>
          SCORE: <span style={{ color: '#facc15' }}>{display.score}</span>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// IMPOSTOR.IO (iframe)
// ─────────────────────────────────────────────────────────────────────────────

const IMPOSTOR_LOAD_STYLES = `
@keyframes dot-pulse {
  0%, 80%, 100% { opacity: 0.2; transform: scale(0.8); }
  40% { opacity: 1; transform: scale(1.2); }
}
@keyframes pixel-scan {
  0% { top: -4px; }
  100% { top: 100%; }
}
@keyframes impostor-fade-in {
  from { opacity: 0; }
  to { opacity: 1; }
}
.dot-1 { animation: dot-pulse 1.2s ease-in-out infinite; animation-delay: 0s; }
.dot-2 { animation: dot-pulse 1.2s ease-in-out infinite; animation-delay: 0.2s; }
.dot-3 { animation: dot-pulse 1.2s ease-in-out infinite; animation-delay: 0.4s; }
.impostor-iframe-loaded { animation: impostor-fade-in 0.5s ease-in-out forwards; }
`;

function injectImpostorLoadStyles() {
  if (document.getElementById('impostor-load-styles')) return;
  const el = document.createElement('style');
  el.id = 'impostor-load-styles';
  el.textContent = IMPOSTOR_LOAD_STYLES;
  document.head.appendChild(el);
}

function ImpostorGame({ onExit }: { onExit: () => void }) {
  const [loaded, setLoaded] = useState(false);
  const [fadingIn, setFadingIn] = useState(false);

  useEffect(() => {
    injectImpostorLoadStyles();
  }, []);

  const handleLoad = () => {
    setFadingIn(true);
    setTimeout(() => setLoaded(true), 500);
  };

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      width: '100%',
      height: '100%',
      flex: 1,
      minHeight: 0,
    }}>
      {/* Game area */}
      <div style={{ flex: 1, position: 'relative', minHeight: 0, overflow: 'hidden' }}>
        {/* Pixel loading screen */}
        {!loaded && (
          <div className="pixel-font" style={{
            position: 'absolute',
            inset: 0,
            background: '#03050f',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 24,
            zIndex: 10,
            opacity: fadingIn ? 0 : 1,
            transition: 'opacity 0.5s ease-in-out',
          }}>
            {/* Scanline */}
            <div style={{
              position: 'absolute',
              left: 0,
              right: 0,
              height: 4,
              background: 'rgba(34,211,238,0.12)',
              animation: 'pixel-scan 3s linear infinite',
              pointerEvents: 'none',
            }} />

            {/* Pixel impostor figure */}
            <div style={{ position: 'relative', width: 40, height: 48 }}>
              {/* Head */}
              <div style={{ position: 'absolute', top: 0, left: 8, width: 24, height: 16, background: '#22d3ee', imageRendering: 'pixelated' }} />
              {/* Visor */}
              <div style={{ position: 'absolute', top: 4, left: 10, width: 14, height: 6, background: '#7c3aed' }} />
              {/* Body */}
              <div style={{ position: 'absolute', top: 16, left: 4, width: 32, height: 22, background: '#22d3ee' }} />
              {/* Left leg */}
              <div style={{ position: 'absolute', top: 38, left: 6, width: 10, height: 10, background: '#22d3ee' }} />
              {/* Right leg */}
              <div style={{ position: 'absolute', top: 38, left: 24, width: 10, height: 10, background: '#22d3ee' }} />
              {/* Left arm */}
              <div style={{ position: 'absolute', top: 18, left: 0, width: 6, height: 14, background: '#22d3ee' }} />
              {/* Right arm */}
              <div style={{ position: 'absolute', top: 18, left: 34, width: 6, height: 14, background: '#22d3ee' }} />
              {/* Backpack */}
              <div style={{ position: 'absolute', top: 18, right: 0, width: 8, height: 12, background: '#0891b2', border: '2px solid #164e63' }} />
            </div>

            {/* Loading text */}
            <div style={{ textAlign: 'center' }}>
              <div style={{
                color: '#22d3ee',
                fontSize: 11,
                letterSpacing: 3,
                textShadow: '0 0 12px #22d3ee, 0 0 24px #22d3ee88',
                marginBottom: 8,
              }}>
                IMPOSTOR.IO
              </div>
              <div style={{ color: '#0891b2', fontSize: 7, letterSpacing: 2 }}>
                RUNABLE APP LOADING
              </div>
            </div>

            {/* Dot progress */}
            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              {[0, 1, 2, 3, 4, 5, 6].map((i) => (
                <div
                  key={i}
                  className={`dot-${(i % 3) + 1}`}
                  style={{
                    width: 6,
                    height: 6,
                    background: '#22d3ee',
                    imageRendering: 'pixelated',
                  }}
                />
              ))}
            </div>

            {/* Pixel progress bar */}
            <div style={{
              width: 200,
              height: 8,
              border: '2px solid #164e63',
              background: '#03050f',
              position: 'relative',
              overflow: 'hidden',
              imageRendering: 'pixelated',
            }}>
              <div style={{
                position: 'absolute',
                inset: 0,
                background: 'repeating-linear-gradient(90deg, #22d3ee 0px, #22d3ee 8px, transparent 8px, transparent 16px)',
                backgroundSize: '200% 100%',
                animation: 'scanline-arcade 1.5s linear infinite',
              }} />
            </div>

            <div style={{ color: '#164e63', fontSize: 6, letterSpacing: 1, animation: 'menu-blink 1.5s infinite' }}>
              PLEASE WAIT . . .
            </div>
          </div>
        )}

        {/* The actual iframe — always mounted so it loads in background */}
        <iframe
          src="https://zjhlsr5qf4eugp0y2jovu-preview-4200.runable.site"
          onLoad={handleLoad}
          className={fadingIn ? 'impostor-iframe-loaded' : ''}
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            border: 'none',
            display: 'block',
            opacity: loaded ? 1 : 0,
          }}
          allow="fullscreen"
          title="Impostor.io"
        />
      </div>

      {/* Back bar */}
      <div style={{
        display: 'flex',
        justifyContent: 'flex-start',
        padding: '6px 12px',
        background: '#070414cc',
        borderTop: '2px solid #22d3ee22',
        flexShrink: 0,
      }}>
        <button
          className="arcade-btn arcade-btn-ghost pixel-font"
          style={{ fontSize: 8, padding: '5px 10px' }}
          onClick={onExit}
        >
          ◀ BACK
        </button>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Game Picker Menu
// ─────────────────────────────────────────────────────────────────────────────

const GAMES = [
  {
    id: 'flappy' as const,
    name: 'FLAPPY BIRD',
    emoji: '🐦',
    desc: 'DODGE THE PIPES!',
    color: '#facc15',
    border: '#a16207',
    shadow: '#78350f',
  },
  {
    id: 'snake' as const,
    name: 'SNAKE',
    emoji: '🐍',
    desc: 'EAT & GROW!',
    color: '#22c55e',
    border: '#14532d',
    shadow: '#052e16',
  },
  {
    id: 'impostor' as const,
    name: 'IMPOSTOR.IO',
    emoji: '🔴',
    desc: 'FIND THE IMPOSTOR!',
    color: '#22d3ee',
    border: '#164e63',
    shadow: '#083344',
  },
];

function GameMenu({ onSelect }: { onSelect: (g: 'flappy' | 'snake' | 'impostor') => void }) {
  const [hovered, setHovered] = useState<string | null>(null);

  return (
    <div className="pixel-font" style={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      gap: 24,
      padding: '32px 24px',
      position: 'relative',
      zIndex: 20,
    }}>
      {/* Title */}
      <div style={{ textAlign: 'center' }}>
        <div style={{
          color: '#7c3aed',
          fontSize: 14,
          letterSpacing: 3,
          textShadow: '0 0 16px #7c3aed, 0 0 32px #7c3aed88',
          marginBottom: 8,
        }}>
          ARCADE ROOM
        </div>
        <div style={{ color: '#a78bfa', fontSize: 7, letterSpacing: 2 }}>
          INSERT COIN TO PLAY
        </div>
        <div style={{ color: '#7c3aed', fontSize: 20, marginTop: 8, animation: 'coin-bounce 1.2s infinite' }}>🪙</div>
      </div>

      {/* Game cards */}
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', justifyContent: 'center' }}>
        {GAMES.map(g => (
          <div
            key={g.id}
            className="game-card"
            style={{
              width: 160,
              padding: '20px 16px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 12,
              border: `3px solid ${hovered === g.id ? g.color : g.border + '66'}`,
              boxShadow: hovered === g.id ? `0 0 16px ${g.color}88, 0 0 32px ${g.color}44, 6px 6px 0 ${g.shadow}` : `4px 4px 0 ${g.shadow}`,
            }}
            onMouseEnter={() => setHovered(g.id)}
            onMouseLeave={() => setHovered(null)}
            onClick={() => onSelect(g.id)}
          >
            <div style={{ fontSize: 36, lineHeight: 1, filter: `drop-shadow(0 0 8px ${g.color})` }}>
              {g.emoji}
            </div>
            <div style={{ color: g.color, fontSize: 9, letterSpacing: 1, textShadow: `0 0 8px ${g.color}88`, textAlign: 'center' }}>
              {g.name}
            </div>
            <div style={{ color: '#64748b', fontSize: 6, letterSpacing: 0.5, textAlign: 'center' }}>
              {g.desc}
            </div>
            <div style={{
              background: g.color,
              color: '#000',
              fontSize: 7,
              padding: '5px 10px',
              border: `2px solid ${g.border}`,
              letterSpacing: 1,
              marginTop: 4,
              boxShadow: `3px 3px 0 ${g.shadow}`,
            }}>
              ▶ PLAY
            </div>
          </div>
        ))}
      </div>

      <div style={{ color: '#3b1a6b', fontSize: 6, letterSpacing: 1, animation: 'menu-blink 2s infinite' }}>
        MORE GAMES COMING SOON . . .
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// ARCADE OVERLAY
// ─────────────────────────────────────────────────────────────────────────────

export function ArcadeOverlay({ active, onClose }: ArcadeOverlayProps) {
  const [open, setOpen] = useState(false);
  const [game, setGame] = useState<Game>(null);

  useEffect(() => {
    if (active) setOpen(true);
    else { setOpen(false); setGame(null); }
  }, [active]);

  // ESC closes
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (game) { setGame(null); return; }
        setOpen(false);
        onClose();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, game, onClose]);

  if (!open) return null;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 50,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(0,0,0,0.92)',
        backdropFilter: 'blur(3px)',
      }}
    >
      <div
        className="arcade-panel arcade-crt pixel-font"
        style={{
          background: '#070414',
          border: game === 'impostor' ? '4px solid #22d3ee' : '4px solid #7c3aed',
          boxShadow: game === 'impostor'
            ? '0 0 32px rgba(34,211,238,0.4), 0 0 64px rgba(34,211,238,0.1), 8px 8px 0 #083344'
            : '0 0 32px rgba(124,58,237,0.5), 0 0 64px rgba(124,58,237,0.15), 8px 8px 0 #2e1065',
          position: 'relative',
          overflow: 'hidden',
          width: game === 'impostor' ? '96vw' : undefined,
          height: game === 'impostor' ? '96vh' : undefined,
          maxWidth: game === 'impostor' ? '96vw' : '96vw',
          maxHeight: game === 'impostor' ? '96vh' : '96vh',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {/* Scanline */}
        <div className="arcade-scanline" />

        {/* Header */}
        <div style={{
          background: 'linear-gradient(90deg, #2e1065, #1e0a4a, #2e1065)',
          borderBottom: '4px solid #7c3aed',
          padding: '10px 16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          position: 'relative',
          zIndex: 20,
          flexShrink: 0,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 16, filter: 'drop-shadow(0 0 6px #7c3aed)' }}>🕹️</span>
            <div>
              <div style={{ color: '#a78bfa', fontSize: 10, letterSpacing: 2, textShadow: '0 0 8px #7c3aed' }}>
                {game === 'flappy' ? 'FLAPPY BIRD' : game === 'snake' ? 'SNAKE' : game === 'impostor' ? 'IMPOSTOR.IO' : 'ARCADE'}
              </div>
              <div style={{ color: '#4c1d95', fontSize: 6, letterSpacing: 1, marginTop: 2 }}>CHILLING ROOM</div>
            </div>
          </div>
          <button
            className="arcade-btn arcade-btn-red"
            style={{ fontSize: 9, padding: '4px 8px' }}
            onClick={() => {
              if (game) { setGame(null); return; }
              setOpen(false);
              onClose();
            }}
          >
            {game ? '◀ MENU' : '✕ EXIT'}
          </button>
        </div>

        {/* Body */}
        <div style={{
          flex: 1,
          overflow: game === 'impostor' ? 'hidden' : 'auto',
          position: 'relative',
          zIndex: 15,
          display: 'flex',
          flexDirection: 'column',
          minHeight: 0,
        }}>
          {!game && <GameMenu onSelect={g => setGame(g)} />}
          {game === 'flappy' && <FlappyBird onExit={() => setGame(null)} />}
          {game === 'snake' && <SnakeGame onExit={() => setGame(null)} />}
          {game === 'impostor' && <ImpostorGame onExit={() => setGame(null)} />}
        </div>
      </div>
    </div>
  );
}
