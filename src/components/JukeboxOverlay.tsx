import { useState, useEffect, useRef, useCallback } from 'react';
import type { JukeboxTrack, JukeboxState } from '../hooks/useSocket';

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

interface JukeboxOverlayProps {
  active: boolean;
  onClose: () => void;
  onInputFocus: () => void;
  onInputBlur: () => void;
  jukeboxState: JukeboxState;
  playerName: string;
  onEnqueue: (track: JukeboxTrack) => void;
  onPlayPause: (playing: boolean) => void;
  onSkip: () => void;
  onSelect: (index: number) => void;
  onRemove: (index: number) => void;
  onTrackEnded: () => void;
}

interface SearchResult {
  videoId: string;
  title: string;
  channel: string;
  thumbnail: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// YouTube search via server-side yt-dlp endpoint
// ─────────────────────────────────────────────────────────────────────────────

async function searchYouTube(query: string): Promise<SearchResult[]> {
  try {
    const res = await fetch(`/music-search?q=${encodeURIComponent(query)}`, {
      signal: AbortSignal.timeout(25000),
    });
    if (!res.ok) return [];
    const data = await res.json();
    if (!Array.isArray(data)) return [];
    return data as SearchResult[];
  } catch {
    return [];
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// YouTube IFrame Player (hidden, persistent — mounted once, never unmounted)
// Lives outside the overlay so music continues when overlay closes
// ─────────────────────────────────────────────────────────────────────────────

declare global {
  interface Window {
    YT: any;
    onYouTubeIframeAPIReady: () => void;
    _ytPlayerInstance: any;
  }
}

let ytApiLoaded = false;
let ytApiReady = false;
const ytReadyCallbacks: (() => void)[] = [];

function loadYTApi(): Promise<void> {
  return new Promise((resolve) => {
    if (ytApiReady) { resolve(); return; }
    ytReadyCallbacks.push(resolve);
    if (ytApiLoaded) return;
    ytApiLoaded = true;
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    document.head.appendChild(script);
    window.onYouTubeIframeAPIReady = () => {
      ytApiReady = true;
      ytReadyCallbacks.forEach(cb => cb());
      ytReadyCallbacks.length = 0;
    };
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Pixel / CRT Styles (injected once)
// ─────────────────────────────────────────────────────────────────────────────

const PIXEL_STYLES = `
@import url('https://fonts.googleapis.com/css2?family=Press+Start+2P&display=swap');

.pixel-font { font-family: 'Press Start 2P', monospace; }

.crt-overlay::before {
  content: '';
  position: absolute;
  inset: 0;
  background: repeating-linear-gradient(0deg, transparent, transparent 2px, rgba(0,0,0,0.06) 2px, rgba(0,0,0,0.06) 4px);
  pointer-events: none;
  z-index: 10;
  border-radius: inherit;
}

.crt-overlay::after {
  content: '';
  position: absolute;
  inset: 0;
  background: radial-gradient(ellipse at center, transparent 60%, rgba(0,0,0,0.5) 100%);
  pointer-events: none;
  z-index: 11;
  border-radius: inherit;
}

@keyframes pixel-blink {
  0%, 100% { opacity: 1; }
  50% { opacity: 0; }
}

@keyframes scanline {
  0% { transform: translateY(-100%); }
  100% { transform: translateY(100vh); }
}

@keyframes crt-flicker {
  0%, 19%, 21%, 23%, 25%, 54%, 56%, 100% { opacity: 1; }
  20%, 24%, 55% { opacity: 0.97; }
}

@keyframes pixel-glow-pulse {
  0%, 100% { box-shadow: 0 0 8px #facc15, 0 0 16px #facc1588; }
  50% { box-shadow: 0 0 16px #facc15, 0 0 32px #facc15aa, 0 0 48px #facc1544; }
}

@keyframes pixel-slide-in {
  from { transform: translateY(-12px) scale(0.97); opacity: 0; }
  to { transform: translateY(0) scale(1); opacity: 1; }
}

@keyframes equalizer-bar {
  0%, 100% { height: 4px; }
  50% { height: 20px; }
}

.jukebox-panel {
  animation: pixel-slide-in 0.15s steps(4) forwards, crt-flicker 8s infinite;
}

.pixel-btn {
  font-family: 'Press Start 2P', monospace;
  font-size: 9px;
  cursor: pointer;
  image-rendering: pixelated;
  transition: none;
  position: relative;
  border: 3px solid;
  padding: 6px 10px;
  letter-spacing: 0.5px;
}

.pixel-btn:active { transform: translate(2px, 2px); }

.pixel-btn-primary {
  background: #facc15;
  color: #1a0a00;
  border-color: #fef08a #a16207 #a16207 #fef08a;
  box-shadow: 4px 4px 0 #78350f;
  text-shadow: none;
}
.pixel-btn-primary:hover { background: #fde047; }
.pixel-btn-primary:active { box-shadow: 0 0 0 #78350f; }

.pixel-btn-red {
  background: #ef4444;
  color: #fff;
  border-color: #fca5a5 #7f1d1d #7f1d1d #fca5a5;
  box-shadow: 4px 4px 0 #450a0a;
}
.pixel-btn-red:hover { background: #f87171; }

.pixel-btn-green {
  background: #22c55e;
  color: #052e16;
  border-color: #86efac #14532d #14532d #86efac;
  box-shadow: 4px 4px 0 #052e16;
}
.pixel-btn-green:hover { background: #4ade80; }

.pixel-btn-ghost {
  background: #1c1207;
  color: #facc15;
  border-color: #facc1588 #78350f #78350f #facc1588;
  box-shadow: 3px 3px 0 #0a0500;
}
.pixel-btn-ghost:hover { background: #2d1e08; color: #fef08a; }

.pixel-input {
  font-family: 'Press Start 2P', monospace;
  font-size: 9px;
  background: #0a0600;
  color: #facc15;
  border: 3px solid #facc15;
  padding: 8px 10px;
  outline: none;
  caret-color: #facc15;
  box-shadow: inset 0 0 12px rgba(250,204,21,0.08), 4px 4px 0 #0a0500;
  letter-spacing: 0.5px;
}
.pixel-input:focus { border-color: #fef08a; box-shadow: inset 0 0 12px rgba(250,204,21,0.15), 0 0 16px rgba(250,204,21,0.3), 4px 4px 0 #0a0500; }
.pixel-input::placeholder { color: #78350f; opacity: 1; }

.pixel-track-row {
  border: 2px solid transparent;
  cursor: pointer;
  transition: none;
  position: relative;
}
.pixel-track-row:hover { border-color: #facc1544; background: #1c1207; }
.pixel-track-row.active { border-color: #facc15; background: #1c1207; animation: pixel-glow-pulse 1.5s infinite; }

.pixel-scrollbar::-webkit-scrollbar { width: 8px; }
.pixel-scrollbar::-webkit-scrollbar-track { background: #0a0600; border: 1px solid #78350f; }
.pixel-scrollbar::-webkit-scrollbar-thumb { background: #facc15; border: 1px solid #a16207; image-rendering: pixelated; }

.eq-bar {
  width: 3px;
  background: #facc15;
  animation: equalizer-bar 0.4s ease-in-out infinite;
}
.eq-bar:nth-child(2) { animation-delay: 0.1s; }
.eq-bar:nth-child(3) { animation-delay: 0.2s; }
.eq-bar:nth-child(4) { animation-delay: 0.05s; }
.eq-bar:nth-child(5) { animation-delay: 0.15s; }

@keyframes spin {
  to { transform: rotate(360deg); }
}

.scanline-move {
  position: absolute;
  left: 0; right: 0;
  height: 40px;
  background: linear-gradient(transparent, rgba(250,204,21,0.04), transparent);
  animation: scanline 3s linear infinite;
  pointer-events: none;
  z-index: 12;
}
`;

function injectPixelStyles() {
  if (document.getElementById('pixel-jukebox-styles')) return;
  const style = document.createElement('style');
  style.id = 'pixel-jukebox-styles';
  style.textContent = PIXEL_STYLES;
  document.head.appendChild(style);
}

// ─────────────────────────────────────────────────────────────────────────────
// Equalizer bars (playing indicator)
// ─────────────────────────────────────────────────────────────────────────────

function EqBars() {
  return (
    <div className="flex items-end gap-[2px] h-5">
      {[1,2,3,4,5].map(i => (
        <div key={i} className="eq-bar" style={{ animationDelay: `${i * 0.07}s` }} />
      ))}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Persistent YouTube Player Container
// Mounted at root level — music continues when overlay closes
// ─────────────────────────────────────────────────────────────────────────────

interface PersistentPlayerProps {
  jukeboxState: JukeboxState;
  onTrackEnded: () => void;
  playerRef: React.MutableRefObject<any>;
}

export function PersistentJukeboxPlayer({ jukeboxState, onTrackEnded, playerRef }: PersistentPlayerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef(jukeboxState);

  useEffect(() => {
    stateRef.current = jukeboxState;
  });

  // Initialize YT player once
  useEffect(() => {
    injectPixelStyles();
    loadYTApi().then(() => {
      if (playerRef.current) return;
      if (!containerRef.current) return;
      playerRef.current = new window.YT.Player(containerRef.current, {
        height: '1',
        width: '1',
        playerVars: {
          autoplay: 0,
          controls: 0,
          disablekb: 1,
          fs: 0,
          modestbranding: 1,
          rel: 0,
          origin: window.location.origin,
        },
        events: {
          onStateChange: (event: any) => {
            // YT.PlayerState.ENDED = 0
            if (event.data === 0) {
              onTrackEnded();
            }
          },
        },
      });
    });
  }, []);

  // React to jukeboxState changes
  useEffect(() => {
    const player = playerRef.current;
    if (!player || typeof player.loadVideoById !== 'function') return;
    const { queue, currentIndex, playing } = jukeboxState;
    if (currentIndex < 0 || currentIndex >= queue.length) {
      player.stopVideo?.();
      return;
    }
    const track = queue[currentIndex]!;
    // Check if same video is already loaded
    try {
      const current = player.getVideoData?.()?.video_id;
      if (current !== track.videoId) {
        player.loadVideoById(track.videoId);
      } else {
        playing ? player.playVideo() : player.pauseVideo();
      }
    } catch {
      player.loadVideoById(track.videoId);
    }
    // play/pause after a tiny delay to let loadVideoById fire
    setTimeout(() => {
      try {
        if (playing) player.playVideo();
        else player.pauseVideo();
      } catch {}
    }, 300);
  }, [jukeboxState]);

  return (
    <div
      style={{ position: 'fixed', bottom: 0, right: 0, width: 1, height: 1, overflow: 'hidden', pointerEvents: 'none', zIndex: -1 }}
    >
      <div ref={containerRef} />
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Mini Now-Playing bar (shows in the room even when overlay is closed)
// ─────────────────────────────────────────────────────────────────────────────

interface NowPlayingBarProps {
  jukeboxState: JukeboxState;
  onOpen: () => void;
  onPlayPause: (playing: boolean) => void;
}

export function NowPlayingBar({ jukeboxState, onOpen, onPlayPause }: NowPlayingBarProps) {
  const { queue, currentIndex, playing } = jukeboxState;
  if (currentIndex < 0 || currentIndex >= queue.length) return null;
  const track = queue[currentIndex]!;

  return (
    <div
      className="pixel-font"
      style={{
        position: 'fixed',
        bottom: 52,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 40,
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        background: '#0a0600',
        border: '3px solid #facc15',
        boxShadow: '0 0 20px rgba(250,204,21,0.4), 6px 6px 0 #78350f',
        padding: '6px 12px',
        cursor: 'pointer',
        maxWidth: 340,
        minWidth: 200,
      }}
      onClick={onOpen}
    >
      {playing && <EqBars />}
      {!playing && (
        <div style={{ color: '#facc15', fontSize: 10 }}>▐▐</div>
      )}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ color: '#facc15', fontSize: 7, letterSpacing: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {track.title}
        </div>
        <div style={{ color: '#a16207', fontSize: 6, marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {track.channel}
        </div>
      </div>
      <button
        onClick={e => { e.stopPropagation(); onPlayPause(!playing); }}
        className="pixel-btn pixel-btn-ghost"
        style={{ fontSize: 8, padding: '4px 8px' }}
      >
        {playing ? '▐▐' : '▶'}
      </button>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Main Jukebox Panel UI
// ─────────────────────────────────────────────────────────────────────────────

function JukeboxPanel({
  jukeboxState,
  playerName,
  onEnqueue,
  onPlayPause,
  onSkip,
  onSelect,
  onRemove,
  onInputFocus,
  onInputBlur,
  onClose,
}: {
  jukeboxState: JukeboxState;
  playerName: string;
  onEnqueue: (track: JukeboxTrack) => void;
  onPlayPause: (playing: boolean) => void;
  onSkip: () => void;
  onSelect: (index: number) => void;
  onRemove: (index: number) => void;
  onInputFocus: () => void;
  onInputBlur: () => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [tab, setTab] = useState<'queue' | 'search'>('queue');

  const { queue, currentIndex, playing } = jukeboxState;
  const nowPlaying = currentIndex >= 0 && currentIndex < queue.length ? queue[currentIndex] : null;

  const doSearch = useCallback(async () => {
    if (!query.trim()) return;
    setLoading(true);
    setSearchError('');
    const res = await searchYouTube(query.trim());
    setResults(res);
    if (res.length === 0) setSearchError('NO RESULTS FOUND. TRY AGAIN.');
    setLoading(false);
  }, [query]);

  const addToQueue = useCallback((r: SearchResult) => {
    const track: JukeboxTrack = {
      videoId: r.videoId,
      title: r.title,
      channel: r.channel,
      thumbnail: r.thumbnail,
      addedBy: playerName,
    };
    onEnqueue(track);
    setTab('queue');
  }, [playerName, onEnqueue]);

  const PRESETS = ['lofi hip hop', 'chill beats', 'synthwave', 'jazz', 'rock classics', 'phonk', 'indie pop'];

  return (
    <div
      className="jukebox-panel crt-overlay pixel-font"
      style={{
        width: 'min(700px, 96vw)',
        height: 'min(800px, 94vh)',
        background: '#0a0600',
        border: '4px solid #facc15',
        boxShadow: '0 0 32px rgba(250,204,21,0.5), 0 0 64px rgba(250,204,21,0.15), 8px 8px 0 #78350f',
        display: 'flex',
        flexDirection: 'column',
        position: 'relative',
        overflow: 'hidden',
        imageRendering: 'pixelated',
      }}
    >
      {/* Scanline moving highlight */}
      <div className="scanline-move" />

      {/* ── Header ── */}
      <div style={{
        background: 'linear-gradient(90deg, #78350f, #451a03, #78350f)',
        borderBottom: '4px solid #facc15',
        padding: '10px 14px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexShrink: 0,
        position: 'relative',
        zIndex: 20,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {/* Pixel jukebox icon */}
          <div style={{ fontSize: 18, lineHeight: 1, filter: 'drop-shadow(0 0 6px #facc15)' }}>🎵</div>
          <div>
            <div style={{ color: '#facc15', fontSize: 11, letterSpacing: 2, textShadow: '0 0 8px #facc15' }}>
              JUKEBOX
            </div>
            <div style={{ color: '#a16207', fontSize: 7, marginTop: 2, letterSpacing: 1 }}>
              CHILLING ROOM
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          {nowPlaying && playing && <EqBars />}
          <button
            className="pixel-btn pixel-btn-red"
            style={{ fontSize: 9, padding: '4px 8px' }}
            onClick={onClose}
          >
            ✕ CLOSE
          </button>
        </div>
      </div>

      {/* ── Now Playing ── */}
      {nowPlaying && (
        <div style={{
          background: '#12090a',
          borderBottom: '3px solid #facc1555',
          padding: '10px 14px',
          display: 'flex',
          gap: 10,
          alignItems: 'center',
          flexShrink: 0,
          position: 'relative',
          zIndex: 15,
        }}>
          {/* Thumbnail */}
          <div style={{ position: 'relative', flexShrink: 0 }}>
            <img
              src={nowPlaying.thumbnail}
              alt=""
              style={{
                width: 52,
                height: 40,
                objectFit: 'cover',
                border: '3px solid #facc15',
                imageRendering: 'pixelated',
                display: 'block',
              }}
              onError={e => { (e.target as HTMLImageElement).style.display = 'none'; }}
            />
            {playing && (
              <div style={{
                position: 'absolute',
                inset: 0,
                background: 'rgba(0,0,0,0.5)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}>
                <EqBars />
              </div>
            )}
          </div>

          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ color: '#facc15', fontSize: 7, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', letterSpacing: 0.5 }}>
              NOW PLAYING
            </div>
            <div style={{ color: '#fef08a', fontSize: 8, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginTop: 3, letterSpacing: 0.3 }}>
              {nowPlaying.title}
            </div>
            <div style={{ color: '#78350f', fontSize: 7, marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {nowPlaying.channel}
            </div>
          </div>

          {/* Controls */}
          <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
            <button
              className="pixel-btn pixel-btn-primary"
              style={{ fontSize: 10, padding: '6px 10px', minWidth: 36 }}
              onClick={() => onPlayPause(!playing)}
            >
              {playing ? '▐▐' : '▶'}
            </button>
            <button
              className="pixel-btn pixel-btn-ghost"
              style={{ fontSize: 8, padding: '6px 8px' }}
              onClick={onSkip}
            >
              ▶▶
            </button>
          </div>
        </div>
      )}

      {/* ── Tabs ── */}
      <div style={{
        display: 'flex',
        borderBottom: '3px solid #facc15',
        flexShrink: 0,
        position: 'relative',
        zIndex: 15,
      }}>
        {(['queue', 'search'] as const).map(t => (
          <button
            key={t}
            onClick={() => setTab(t)}
            style={{
              flex: 1,
              padding: '8px 0',
              background: tab === t ? '#facc15' : '#0a0600',
              color: tab === t ? '#1a0a00' : '#facc15',
              border: 'none',
              borderRight: t === 'queue' ? '3px solid #facc15' : 'none',
              fontFamily: "'Press Start 2P', monospace",
              fontSize: 8,
              letterSpacing: 1,
              cursor: 'pointer',
              textShadow: tab === t ? 'none' : '0 0 6px #facc1588',
            }}
          >
            {t === 'queue' ? `▶ QUEUE (${queue.length})` : '⌕ SEARCH'}
          </button>
        ))}
      </div>

      {/* ── Content ── */}
      <div style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column', minHeight: 0, position: 'relative', zIndex: 15 }}>

        {/* QUEUE TAB */}
        {tab === 'queue' && (
          <div className="pixel-scrollbar" style={{ flex: 1, overflowY: 'auto', padding: '8px 0' }}>
            {queue.length === 0 && (
              <div style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                height: 200,
                gap: 12,
                color: '#78350f',
              }}>
                <div style={{ fontSize: 32, lineHeight: 1 }}>🎵</div>
                <div style={{ fontSize: 8, letterSpacing: 1, textAlign: 'center', lineHeight: 2 }}>
                  QUEUE IS EMPTY<br />
                  <span style={{ fontSize: 7, color: '#451a03' }}>SEARCH A SONG TO START</span>
                </div>
                <button
                  className="pixel-btn pixel-btn-primary"
                  onClick={() => setTab('search')}
                  style={{ marginTop: 8 }}
                >
                  ⌕ SEARCH MUSIC
                </button>
              </div>
            )}
            {queue.map((track, idx) => (
              <div
                key={`${track.videoId}-${idx}`}
                className={`pixel-track-row${idx === currentIndex ? ' active' : ''}`}
                style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px' }}
              >
                {/* Track number */}
                <div style={{
                  color: idx === currentIndex ? '#facc15' : '#78350f',
                  fontSize: 7,
                  minWidth: 16,
                  textAlign: 'center',
                  fontFamily: "'Press Start 2P', monospace",
                }}>
                  {idx === currentIndex && playing ? <EqBars /> : String(idx + 1).padStart(2, '0')}
                </div>

                {/* Thumbnail */}
                <img
                  src={track.thumbnail}
                  alt=""
                  style={{
                    width: 36,
                    height: 27,
                    objectFit: 'cover',
                    border: `2px solid ${idx === currentIndex ? '#facc15' : '#451a03'}`,
                    flexShrink: 0,
                    imageRendering: 'pixelated',
                  }}
                  onError={e => { (e.target as HTMLImageElement).style.display = 'none'; }}
                />

                {/* Info */}
                <div
                  style={{ flex: 1, minWidth: 0, cursor: 'pointer' }}
                  onClick={() => onSelect(idx)}
                >
                  <div style={{
                    color: idx === currentIndex ? '#fef08a' : '#facc15',
                    fontSize: 7,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    letterSpacing: 0.3,
                  }}>
                    {track.title}
                  </div>
                  <div style={{ color: '#78350f', fontSize: 6, marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {track.channel}
                  </div>
                  <div style={{ color: '#451a03', fontSize: 6, marginTop: 1 }}>
                    added by {track.addedBy}
                  </div>
                </div>

                {/* Remove */}
                <button
                  className="pixel-btn pixel-btn-red"
                  style={{ fontSize: 7, padding: '3px 6px', flexShrink: 0 }}
                  onClick={e => { e.stopPropagation(); onRemove(idx); }}
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        )}

        {/* SEARCH TAB */}
        {tab === 'search' && (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, padding: '10px 12px', gap: 8 }}>
            {/* Search bar */}
            <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
              <input
                type="text"
                className="pixel-input"
                value={query}
                onChange={e => setQuery(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') doSearch(); }}
                onFocus={onInputFocus}
                onBlur={onInputBlur}
                placeholder="SEARCH YOUTUBE..."
                style={{ flex: 1 }}
              />
              <button
                className="pixel-btn pixel-btn-primary"
                onClick={doSearch}
                disabled={loading}
                style={{ flexShrink: 0 }}
              >
                {loading ? '...' : 'GO'}
              </button>
            </div>

            {/* Preset tags */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, flexShrink: 0 }}>
              {PRESETS.map(p => (
                <button
                  key={p}
                  className="pixel-btn pixel-btn-ghost"
                  style={{ fontSize: 7, padding: '4px 7px' }}
                  onClick={() => { setQuery(p); setResults([]); searchYouTube(p).then(r => { setResults(r); if (r.length === 0) setSearchError('NO RESULTS.'); }); }}
                >
                  {p}
                </button>
              ))}
            </div>

            {/* Error */}
            {searchError && (
              <div style={{ color: '#ef4444', fontSize: 7, letterSpacing: 1, flexShrink: 0 }}>
                ▶ {searchError}
              </div>
            )}

            {/* Loading spinner (pixel style) */}
            {loading && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#facc15', fontSize: 8, flexShrink: 0 }}>
                <div style={{
                  width: 12,
                  height: 12,
                  border: '3px solid #78350f',
                  borderTop: '3px solid #facc15',
                  animation: 'spin 0.6s steps(8) infinite',
                }} />
                SEARCHING...
              </div>
            )}

            {/* Results */}
            <div className="pixel-scrollbar" style={{ flex: 1, overflowY: 'auto', minHeight: 0 }}>
              {results.map(r => (
                <div
                  key={r.videoId}
                  className="pixel-track-row"
                  style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 4px' }}
                >
                  <img
                    src={r.thumbnail}
                    alt=""
                    style={{
                      width: 48,
                      height: 36,
                      objectFit: 'cover',
                      border: '2px solid #451a03',
                      flexShrink: 0,
                      imageRendering: 'pixelated',
                    }}
                    onError={e => { (e.target as HTMLImageElement).style.display = 'none'; }}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ color: '#facc15', fontSize: 7, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', letterSpacing: 0.3 }}>
                      {r.title}
                    </div>
                    <div style={{ color: '#78350f', fontSize: 6, marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {r.channel}
                    </div>
                  </div>
                  <button
                    className="pixel-btn pixel-btn-green"
                    style={{ fontSize: 7, padding: '4px 8px', flexShrink: 0 }}
                    onClick={() => addToQueue(r)}
                  >
                    + ADD
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Footer */}
      <div style={{
        borderTop: '3px solid #facc1544',
        padding: '6px 12px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexShrink: 0,
        background: '#050300',
        position: 'relative',
        zIndex: 20,
      }}>
        <div style={{ color: '#451a03', fontSize: 6, letterSpacing: 1 }}>
          POWERED BY YOUTUBE
        </div>
        <div style={{ color: '#451a03', fontSize: 6, letterSpacing: 1 }}>
          MUSIC PLAYS FOR ALL ROOM MEMBERS
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// JUKEBOX OVERLAY — exported component
// ─────────────────────────────────────────────────────────────────────────────

export function JukeboxOverlay({
  active,
  onClose,
  onInputFocus,
  onInputBlur,
  jukeboxState,
  playerName,
  onEnqueue,
  onPlayPause,
  onSkip,
  onSelect,
  onRemove,
  onTrackEnded,
}: JukeboxOverlayProps) {
  const [open, setOpen] = useState(false);
  const ytPlayerRef = useRef<any>(null);

  useEffect(() => {
    if (active) setOpen(true);
    else setOpen(false);
  }, [active]);

  // ESC closes overlay (not music)
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setOpen(false); onClose(); }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, onClose]);

  return (
    <>
      {/* Persistent hidden YouTube player — always mounted */}
      <PersistentJukeboxPlayer
        jukeboxState={jukeboxState}
        onTrackEnded={onTrackEnded}
        playerRef={ytPlayerRef}
      />

      {/* Now-playing mini bar shown when overlay is closed */}
      {!open && (
        <NowPlayingBar
          jukeboxState={jukeboxState}
          onOpen={() => { setOpen(true); }}
          onPlayPause={onPlayPause}
        />
      )}

      {/* Main overlay */}
      {open && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 50,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(0,0,0,0.88)',
            backdropFilter: 'blur(2px)',
          }}
        >
          <JukeboxPanel
            jukeboxState={jukeboxState}
            playerName={playerName}
            onEnqueue={onEnqueue}
            onPlayPause={onPlayPause}
            onSkip={onSkip}
            onSelect={onSelect}
            onRemove={onRemove}
            onInputFocus={onInputFocus}
            onInputBlur={onInputBlur}
            onClose={() => { setOpen(false); onClose(); }}
          />
        </div>
      )}
    </>
  );
}
