import { useState, useRef, useEffect } from 'react';
import { Send, Users, MessageSquare } from 'lucide-react';

interface ChatMessage {
  id: string;
  sender: string;
  text: string;
  timestamp: number;
}

interface PlayerState {
  id: string;
  name: string;
  x: number;
  y: number;
  direction: string;
  inMeetingZone: boolean;
}

interface SidebarProps {
  players: Record<string, PlayerState>;
  chatMessages: ChatMessage[];
  myId: string | undefined;
  onSendMessage: (text: string) => void;
}

export function Sidebar({
  players,
  chatMessages,
  myId,
  onSendMessage,
}: SidebarProps) {
  const [chatInput, setChatInput] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages]);

  const handleSend = () => {
    if (!chatInput.trim()) return;
    onSendMessage(chatInput.trim());
    setChatInput('');
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
    e.stopPropagation();
  };

  const playerList = Object.values(players);

  return (
    // Always-open sidebar — no collapse toggle
    <div className="flex flex-col h-full w-80 flex-shrink-0 bg-[#1a1a2e] border-l border-[#2d2d4a]">
      {/* Online section */}
      <div className="p-3 border-b border-[#2d2d4a]">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#94a3b8] uppercase tracking-wider mb-2">
          <Users className="w-3.5 h-3.5" />
          Online ({playerList.length})
        </div>
        <div className="space-y-1 max-h-32 overflow-y-auto">
          {playerList.map((p) => (
            <div key={p.id} className="flex items-center gap-2 px-2 py-1 rounded text-sm">
              <span className={`w-2 h-2 rounded-full ${p.id === myId ? 'bg-[#22c55e]' : 'bg-[#94a3b8]'}`} />
              <span className="text-[#f1f5f9] truncate">
                {p.name}
                {p.id === myId && <span className="text-[#22c55e] text-xs ml-1">(you)</span>}
              </span>
            </div>
          ))}
          {playerList.length === 0 && (
            <p className="text-xs text-[#94a3b8] px-2">No one here yet...</p>
          )}
        </div>
      </div>

      {/* Chat section */}
      <div className="flex-1 flex flex-col min-h-0">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#94a3b8] uppercase tracking-wider p-3 pb-2">
          <MessageSquare className="w-3.5 h-3.5" />
          Chat
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-3 space-y-2">
          {chatMessages.map((msg) => (
            <div key={msg.id} className="text-sm">
              <span className="text-[#7c3aed] font-medium text-xs">{msg.sender}</span>
              <span className="text-[#94a3b8] text-xs ml-1">
                {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
              <p className="text-[#f1f5f9] text-sm leading-tight mt-0.5">{msg.text}</p>
            </div>
          ))}
          <div ref={messagesEndRef} />
        </div>

        {/* Input */}
        <div className="p-3 border-t border-[#2d2d4a]">
          <div className="flex gap-2">
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Type a message..."
              className="flex-1 bg-[#0f0f23] border border-[#2d2d4a] rounded-lg px-3 py-2 text-sm
                text-[#f1f5f9] placeholder-[#94a3b8] outline-none focus:border-[#7c3aed] transition-colors"
            />
            <button
              onClick={handleSend}
              disabled={!chatInput.trim()}
              className="bg-[#7c3aed] hover:bg-[#6d28d9] disabled:opacity-40 disabled:hover:bg-[#7c3aed]
                text-white rounded-lg px-3 py-2 transition-colors"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
