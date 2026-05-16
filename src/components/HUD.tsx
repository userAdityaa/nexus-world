import { useState } from 'react';
import { Copy, Check } from 'lucide-react';
import Phaser from 'phaser';
import { SoundSettingsButton } from './SoundSettings';

interface HUDProps {
  roomCode: string;
  gameRef: React.MutableRefObject<Phaser.Game | null>;
  muted: boolean;
  volume: number;
  onMute: (m: boolean) => void;
  onVolume: (v: number) => void;
}

export function HUD({ roomCode, muted, volume, onMute, onVolume }: HUDProps) {
  const [copied, setCopied] = useState(false);

  const copyRoomCode = async () => {
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // fallback
    }
  };

  return (
    <div className="flex items-center justify-between gap-3 h-14 bg-[#1a1a2e]/90 backdrop-blur-sm border-t border-[#2d2d4a] px-4">
      {/* Left side — sound settings */}
      <div className="flex-1 flex justify-start">
        <SoundSettingsButton muted={muted} volume={volume} onMute={onMute} onVolume={onVolume} />
      </div>

      {/* Room code copy — centered */}
      <button
        onClick={copyRoomCode}
        className="flex items-center gap-2 px-3 py-2 rounded-full bg-[#2d2d4a]
          hover:bg-[#16213e] text-[#f1f5f9] text-sm transition-colors"
        title="Click to copy room code"
      >
        <span className="font-mono font-bold tracking-wider">{roomCode}</span>
        {copied ? (
          <Check className="w-3.5 h-3.5 text-[#22c55e]" />
        ) : (
          <Copy className="w-3.5 h-3.5 text-[#94a3b8]" />
        )}
      </button>

      {/* Right spacer */}
      <div className="flex-1" />
    </div>
  );
}
