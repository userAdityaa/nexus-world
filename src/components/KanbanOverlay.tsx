import { useState, useEffect, useCallback, useRef } from 'react';
import type { Socket } from 'socket.io-client';
import type { PlayerState } from '../hooks/useSocket';

// ── Types ────────────────────────────────────────────────────────────────────

export interface KanbanCard {
  id: string;
  text: string;
  createdBy: string;
  createdAt: number;
  assignedTo?: { socketId: string; name: string; color?: string };
  assignmentStatus?: 'pending' | 'accepted';
}

export interface KanbanColumn {
  id: string;
  title: string;
  cards: KanbanCard[];
}

export type KanbanState = KanbanColumn[];

interface KanbanOverlayProps {
  open: boolean;
  onClose: () => void;
  kanbanState: KanbanState;
  onKanbanUpdate: (state: KanbanState) => void;
  playerName: string;
  socketRef: React.MutableRefObject<Socket | null>;
  mySocketId: string;
  players: Record<string, PlayerState>;
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function uid(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function downloadJSON(state: KanbanState, filename: string) {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

function downloadCSV(state: KanbanState, filename: string) {
  const rows: string[] = ['Column,Card,Created By,Assigned To,Created At'];
  for (const col of state) {
    for (const card of col.cards) {
      const date = new Date(card.createdAt).toISOString();
      const assigned = card.assignedTo ? card.assignedTo.name : '';
      rows.push(`"${col.title}","${card.text.replace(/"/g, '""')}","${card.createdBy}","${assigned}","${date}"`);
    }
  }
  const blob = new Blob([rows.join('\n')], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

// ── Style constants ───────────────────────────────────────────────────────────

const FONT = "'Press Start 2P', monospace";

const COL_COLORS: Record<string, { bg: string; header: string; badge: string; glow: string }> = {
  todo:       { bg: '#1e293b', header: '#ef4444', badge: '#fca5a5', glow: '#ef444430' },
  inprogress: { bg: '#1e293b', header: '#f59e0b', badge: '#fcd34d', glow: '#f59e0b30' },
  done:       { bg: '#1e293b', header: '#22c55e', badge: '#86efac', glow: '#22c55e30' },
};

// ── Component ────────────────────────────────────────────────────────────────

export function KanbanOverlay({
  open, onClose, kanbanState, onKanbanUpdate, playerName,
  socketRef, mySocketId, players,
}: KanbanOverlayProps) {
  const [expanded, setExpanded] = useState(false);
  const [addingIn, setAddingIn] = useState<string | null>(null);
  const [newCardText, setNewCardText] = useState('');
  const [dragging, setDragging] = useState<{ cardId: string; fromCol: string } | null>(null);
  const [dragOver, setDragOver] = useState<string | null>(null);
  const [assignPickerCard, setAssignPickerCard] = useState<{ cardId: string; colId: string } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Reset expand when closed
  useEffect(() => {
    if (!open) setExpanded(false);
  }, [open]);

  // Focus input when adding
  useEffect(() => {
    if (addingIn && inputRef.current) {
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [addingIn]);

  // Escape: close picker → close input → collapse → close
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (assignPickerCard) { setAssignPickerCard(null); }
        else if (addingIn) { setAddingIn(null); setNewCardText(''); }
        else if (expanded) setExpanded(false);
        else onClose();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, onClose, addingIn, expanded, assignPickerCard]);

  // Listen for assignment responses → update card
  useEffect(() => {
    const sock = socketRef.current;
    if (!sock) return;

    const handleResponse = (data: {
      cardId: string;
      colId: string;
      accepted: boolean;
      assigneeSocketId: string;
      assigneeName: string;
      assigneeColor?: string;
      assignerSocketId: string;
    }) => {
      if (data.accepted) {
        const next: KanbanState = kanbanState.map(col =>
          col.id === data.colId ? {
            ...col,
            cards: col.cards.map(card =>
              card.id === data.cardId
                ? { ...card, assignedTo: { socketId: data.assigneeSocketId, name: data.assigneeName, color: data.assigneeColor }, assignmentStatus: 'accepted' as const }
                : card
            ),
          } : col
        );
        onKanbanUpdate(next);
      } else {
        // Declined — strip the pending assignment so card goes back to unassigned
        const next: KanbanState = kanbanState.map(col =>
          col.id === data.colId ? {
            ...col,
            cards: col.cards.map(card =>
              card.id === data.cardId
                ? { ...card, assignedTo: undefined, assignmentStatus: undefined }
                : card
            ),
          } : col
        );
        onKanbanUpdate(next);
      }
    };

    sock.on('kanban-assign-response', handleResponse);
    return () => { sock.off('kanban-assign-response', handleResponse); };
  }, [socketRef, kanbanState, onKanbanUpdate]);

  const addCard = useCallback((colId: string) => {
    const text = newCardText.trim();
    if (!text) { setAddingIn(null); return; }
    const card: KanbanCard = { id: uid(), text, createdBy: playerName, createdAt: Date.now() };
    const next: KanbanState = kanbanState.map(col =>
      col.id === colId ? { ...col, cards: [...col.cards, card] } : col
    );
    onKanbanUpdate(next);
    setNewCardText('');
    setAddingIn(null);
  }, [newCardText, kanbanState, onKanbanUpdate, playerName]);

  const deleteCard = useCallback((colId: string, cardId: string) => {
    const next: KanbanState = kanbanState.map(col =>
      col.id === colId ? { ...col, cards: col.cards.filter(c => c.id !== cardId) } : col
    );
    onKanbanUpdate(next);
  }, [kanbanState, onKanbanUpdate]);

  const unassignCard = useCallback((colId: string, cardId: string) => {
    const next: KanbanState = kanbanState.map(col =>
      col.id === colId ? {
        ...col,
        cards: col.cards.map(c =>
          c.id === cardId ? { ...c, assignedTo: undefined, assignmentStatus: undefined } : c
        ),
      } : col
    );
    onKanbanUpdate(next);
  }, [kanbanState, onKanbanUpdate]);

  const handleAssignPlayer = useCallback((targetSocketId: string, targetName: string, targetColor?: string) => {
    if (!assignPickerCard) return;
    const { cardId, colId } = assignPickerCard;

    // Find card text
    let cardText = '';
    for (const col of kanbanState) {
      const card = col.cards.find(c => c.id === cardId);
      if (card) { cardText = card.text; break; }
    }

    setAssignPickerCard(null);

    // Self-assign: skip socket round-trip, directly mark as accepted
    if (targetSocketId === mySocketId) {
      const next: KanbanState = kanbanState.map(col =>
        col.id === colId ? {
          ...col,
          cards: col.cards.map(c =>
            c.id === cardId
              ? { ...c, assignedTo: { socketId: mySocketId, name: playerName, color: targetColor }, assignmentStatus: 'accepted' as const }
              : c
          ),
        } : col
      );
      onKanbanUpdate(next);
      return;
    }

    // Optimistically mark as pending for remote assign
    const next: KanbanState = kanbanState.map(col =>
      col.id === colId ? {
        ...col,
        cards: col.cards.map(c =>
          c.id === cardId
            ? { ...c, assignedTo: { socketId: targetSocketId, name: targetName }, assignmentStatus: 'pending' as const }
            : c
        ),
      } : col
    );
    onKanbanUpdate(next);

    socketRef.current?.emit('kanban-assign-request', {
      targetSocketId,
      cardId,
      colId,
      cardText,
      assignerName: playerName,
    });
  }, [assignPickerCard, kanbanState, onKanbanUpdate, socketRef, playerName, mySocketId]);

  const handleDragStart = (cardId: string, fromCol: string) => setDragging({ cardId, fromCol });

  const handleDrop = useCallback((toColId: string) => {
    if (!dragging || dragging.fromCol === toColId) { setDragging(null); setDragOver(null); return; }
    let movedCard: KanbanCard | undefined;
    const next: KanbanState = kanbanState.map(col => {
      if (col.id === dragging.fromCol) {
        movedCard = col.cards.find(c => c.id === dragging.cardId);
        return { ...col, cards: col.cards.filter(c => c.id !== dragging.cardId) };
      }
      return col;
    }).map(col => {
      if (col.id === toColId && movedCard) return { ...col, cards: [...col.cards, movedCard] };
      return col;
    });
    onKanbanUpdate(next);
    setDragging(null);
    setDragOver(null);
  }, [dragging, kanbanState, onKanbanUpdate]);

  if (!open) return null;

  const totalCards = kanbanState.reduce((s, c) => s + c.cards.length, 0);
  const otherPlayers = Object.entries(players).filter(([id]) => id !== mySocketId);

  // ── Layout tokens that scale between normal / expanded ──────────────────────
  const colWidth      = expanded ? 'calc(33.333% - 12px)' : '300px';
  const colFlex       = expanded ? '1 1 0' : '0 0 300px';
  const cardFontSize  = expanded ? '11px' : '7px';
  const cardSubFont   = expanded ? '10px' : '6px';
  const headerFont    = expanded ? '13px' : '10px';
  const colHeaderFont = expanded ? '11px' : '8px';
  const footerFont    = expanded ? '10px' : '6px';
  const inputFontSize = expanded ? '11px' : '7px';
  const btnFontSize   = expanded ? '10px' : '7px';
  const colMinHeight  = expanded ? '240px' : '160px';
  const cardPad       = expanded ? '14px 16px' : '8px 10px';

  return (
    <>
    <style>{`
      .kanban-cols-scroll::-webkit-scrollbar { display: none; }
      .kanban-cols-scroll { scrollbar-width: none; -ms-overflow-style: none; }
      .kanban-sidebar-scroll::-webkit-scrollbar { display: none; }
      .kanban-sidebar-scroll { scrollbar-width: none; -ms-overflow-style: none; }
    `}</style>
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 60,
        background: expanded ? 'rgba(0,0,0,0.85)' : 'rgba(0,0,0,0.7)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontFamily: FONT,
        transition: 'background 0.2s',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          if (assignPickerCard) setAssignPickerCard(null);
          else onClose();
        }
      }}
    >
      <div
        style={{
          background: '#0f172a',
          border: '4px solid #22c55e',
          boxShadow: expanded ? '0 0 60px #22c55e22, 8px 8px 0 #166534' : '6px 6px 0 #166534',
          width: expanded ? '100vw' : 'min(1100px, 96vw)',
          height: expanded ? '100vh' : undefined,
          maxHeight: expanded ? '100vh' : '92vh',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          transition: 'width 0.22s cubic-bezier(.4,0,.2,1), height 0.22s cubic-bezier(.4,0,.2,1), max-height 0.22s',
        }}
      >
        {/* ── Header ── */}
        <div style={{
          background: '#166534',
          padding: expanded ? '14px 24px' : '12px 18px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexShrink: 0,
          gap: '10px',
          transition: 'padding 0.2s',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <span style={{ color: '#bbf7d0', fontSize: headerFont, letterSpacing: '1px', transition: 'font-size 0.2s' }}>
              📋 KANBAN BOARD
            </span>
            <span style={{
              background: '#0f172a',
              color: '#86efac',
              fontSize: expanded ? '9px' : '7px',
              padding: '2px 8px',
              border: '1px solid #22c55e44',
            }}>
              {totalCards} card{totalCards !== 1 ? 's' : ''}
            </span>
          </div>

          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <button
              onClick={() => downloadJSON(kanbanState, 'kanban.json')}
              style={btnStyle('#1e3a5f', '#60a5fa', btnFontSize)}
              onMouseEnter={e => (e.currentTarget.style.background = '#1e40af')}
              onMouseLeave={e => (e.currentTarget.style.background = '#1e3a5f')}
            >
              ⬇ JSON
            </button>
            <button
              onClick={() => downloadCSV(kanbanState, 'kanban.csv')}
              style={btnStyle('#1e3a5f', '#60a5fa', btnFontSize)}
              onMouseEnter={e => (e.currentTarget.style.background = '#1e40af')}
              onMouseLeave={e => (e.currentTarget.style.background = '#1e3a5f')}
            >
              ⬇ CSV
            </button>

            <button
              onClick={() => setExpanded(v => !v)}
              title={expanded ? 'Collapse' : 'Expand to fullscreen'}
              style={btnStyle(expanded ? '#14532d' : '#1e293b', '#22c55e', btnFontSize)}
              onMouseEnter={e => (e.currentTarget.style.background = expanded ? '#166534' : '#0f2a1a')}
              onMouseLeave={e => (e.currentTarget.style.background = expanded ? '#14532d' : '#1e293b')}
            >
              {expanded ? '⊡ COLLAPSE' : '⛶ EXPAND'}
            </button>

            <button
              onClick={onClose}
              style={btnStyle('#166534', '#bbf7d0', btnFontSize)}
              onMouseEnter={e => (e.currentTarget.style.background = '#14532d')}
              onMouseLeave={e => (e.currentTarget.style.background = '#166534')}
            >
              [ESC]
            </button>
          </div>
        </div>

        {/* ── Body: sidebar + columns ── */}
        <div style={{ display: 'flex', flex: 1, minHeight: 0, overflow: 'hidden' }}>

          {/* ── Players sidebar ── */}
          <div style={{
            width: expanded ? '180px' : '140px',
            flexShrink: 0,
            background: '#0a1020',
            borderRight: '2px solid #1e293b',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            transition: 'width 0.22s',
          }}>
            <div style={{
              padding: expanded ? '10px 12px' : '8px 10px',
              borderBottom: '1px solid #1e293b',
              color: '#475569',
              fontSize: expanded ? '8px' : '6px',
              letterSpacing: '1px',
              flexShrink: 0,
            }}>
              PLAYERS
            </div>
            <div className="kanban-sidebar-scroll" style={{ flex: 1, overflowY: 'auto', padding: '6px' }}>
              {/* Self */}
              <div style={{
                display: 'flex', alignItems: 'center', gap: '6px',
                padding: expanded ? '6px 8px' : '4px 6px',
                marginBottom: '4px',
                background: '#0f172a',
                border: '1px solid #22c55e44',
              }}>
                <div style={{
                  width: expanded ? '22px' : '18px',
                  height: expanded ? '22px' : '18px',
                  background: '#22c55e',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: expanded ? '8px' : '7px',
                  color: '#000',
                  fontFamily: FONT,
                  flexShrink: 0,
                }}>
                  {playerName.charAt(0).toUpperCase()}
                </div>
                <span style={{
                  color: '#86efac',
                  fontSize: expanded ? '8px' : '6px',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  flex: 1,
                }}>
                  {playerName.length > 8 ? playerName.slice(0, 7) + '…' : playerName}
                </span>
                <span style={{ color: '#22c55e', fontSize: '8px' }}>✦</span>
              </div>
              {/* Other players */}
              {otherPlayers.map(([id, p]) => (
                <div key={id} style={{
                  display: 'flex', alignItems: 'center', gap: '6px',
                  padding: expanded ? '6px 8px' : '4px 6px',
                  marginBottom: '4px',
                  background: '#0d1b2e',
                  border: '1px solid #1e293b',
                }}>
                  <div style={{
                    width: expanded ? '22px' : '18px',
                    height: expanded ? '22px' : '18px',
                    background: (p.color as string) || '#7c3aed',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: expanded ? '8px' : '7px',
                    color: '#fff',
                    fontFamily: FONT,
                    flexShrink: 0,
                  }}>
                    {p.name.charAt(0).toUpperCase()}
                  </div>
                  <span style={{
                    color: '#94a3b8',
                    fontSize: expanded ? '8px' : '6px',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    flex: 1,
                  }}>
                    {p.name.length > 8 ? p.name.slice(0, 7) + '…' : p.name}
                  </span>
                </div>
              ))}
              {otherPlayers.length === 0 && (
                <div style={{ color: '#334155', fontSize: '6px', padding: '8px 4px', textAlign: 'center', lineHeight: 1.8 }}>
                  No other players in room
                </div>
              )}
            </div>
          </div>

          {/* ── Columns ── */}
          <div
            className="kanban-cols-scroll"
            style={{
              display: 'flex',
              gap: expanded ? '16px' : '12px',
              padding: expanded ? '20px 24px' : '16px',
              overflowX: expanded ? 'hidden' : 'auto',
              overflowY: 'hidden',
              flex: 1,
              minHeight: 0,
              alignItems: 'stretch',
              transition: 'padding 0.2s, gap 0.2s',
            }}>
            {kanbanState.map(col => {
              const colors = COL_COLORS[col.id] ?? COL_COLORS['todo']!;
              const isOver = dragOver === col.id;
              return (
                <div
                  key={col.id}
                  style={{
                    flex: colFlex,
                    width: expanded ? undefined : colWidth,
                    minWidth: expanded ? 0 : '260px',
                    background: isOver ? '#1e3a5f' : '#0d1b2e',
                    border: `2px solid ${isOver ? '#60a5fa' : colors.header}`,
                    display: 'flex',
                    flexDirection: 'column',
                    transition: 'border-color 0.15s, background 0.15s, flex 0.22s',
                    boxShadow: isOver
                      ? `0 0 16px ${colors.glow}`
                      : expanded
                        ? `0 0 24px ${colors.glow}`
                        : undefined,
                  }}
                  onDragOver={e => { e.preventDefault(); setDragOver(col.id); }}
                  onDragLeave={() => setDragOver(null)}
                  onDrop={() => handleDrop(col.id)}
                >
                  {/* Column header */}
                  <div style={{
                    background: colors.header,
                    padding: expanded ? '12px 16px' : '8px 12px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexShrink: 0,
                    transition: 'padding 0.2s',
                  }}>
                    <span style={{ color: '#fff', fontSize: colHeaderFont, letterSpacing: '1px', transition: 'font-size 0.2s' }}>
                      {col.title}
                    </span>
                    <span style={{
                      background: 'rgba(0,0,0,0.3)',
                      color: '#fff',
                      fontSize: expanded ? '10px' : '7px',
                      padding: '2px 8px',
                      borderRadius: '2px',
                      minWidth: '24px',
                      textAlign: 'center',
                    }}>
                      {col.cards.length}
                    </span>
                  </div>

                  {/* Cards */}
                  <div style={{
                    flex: 1,
                    overflowY: 'auto',
                    padding: expanded ? '12px' : '8px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: expanded ? '10px' : '6px',
                    minHeight: colMinHeight,
                  }}>
                    {col.cards.map(card => {
                      const isPending = card.assignmentStatus === 'pending';
                      const isAssigned = card.assignmentStatus === 'accepted';
                      const assigneeColor = card.assignedTo?.color || '#7c3aed';
                      const showPicker = assignPickerCard?.cardId === card.id;

                      return (
                        <div
                          key={card.id}
                          draggable
                          onDragStart={() => handleDragStart(card.id, col.id)}
                          style={{
                            background: '#0f172a',
                            border: `1px solid ${isAssigned ? assigneeColor + '88' : isPending ? '#f59e0b44' : colors.header + '55'}`,
                            padding: cardPad,
                            cursor: 'grab',
                            position: 'relative',
                            opacity: dragging?.cardId === card.id ? 0.4 : 1,
                            transition: 'opacity 0.15s, box-shadow 0.15s, border-color 0.15s',
                          }}
                          onMouseEnter={e => {
                            if (expanded) (e.currentTarget as HTMLDivElement).style.boxShadow = `0 2px 12px ${colors.glow}`;
                          }}
                          onMouseLeave={e => {
                            if (expanded) (e.currentTarget as HTMLDivElement).style.boxShadow = 'none';
                          }}
                        >
                          <p style={{
                            color: '#e2e8f0',
                            fontSize: cardFontSize,
                            lineHeight: expanded ? '1.8' : '1.6',
                            margin: 0,
                            paddingRight: '20px',
                            wordBreak: 'break-word',
                            transition: 'font-size 0.2s',
                          }}>
                            {card.text}
                          </p>

                          {/* Created by + date */}
                          <span style={{
                            color: '#64748b',
                            fontSize: cardSubFont,
                            display: 'block',
                            marginTop: expanded ? '6px' : '3px',
                            transition: 'font-size 0.2s',
                          }}>
                            {card.createdBy} · {new Date(card.createdAt).toLocaleDateString()}
                          </span>

                          {/* Assignment badge */}
                          {(isAssigned || isPending) && card.assignedTo && (
                            <div style={{
                              display: 'flex', alignItems: 'center', gap: '4px',
                              marginTop: expanded ? '8px' : '4px',
                              padding: expanded ? '4px 6px' : '2px 4px',
                              background: isPending ? '#1a1400' : '#0a0f1a',
                              border: `1px solid ${isPending ? '#f59e0b44' : assigneeColor + '55'}`,
                            }}>
                              <div style={{
                                width: '14px', height: '14px',
                                background: isPending ? '#f59e0b' : assigneeColor,
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                fontSize: '8px', color: '#000', fontFamily: FONT, flexShrink: 0,
                              }}>
                                {card.assignedTo.name.charAt(0).toUpperCase()}
                              </div>
                              <span style={{
                                color: isPending ? '#fcd34d' : '#94a3b8',
                                fontSize: expanded ? '8px' : '5px',
                                flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                              }}>
                                {isPending ? '⏳ ' : '✓ '}{card.assignedTo.name}
                              </span>
                              {/* Unassign button (only for accepted) */}
                              {isAssigned && (
                                <button
                                  onClick={(e) => { e.stopPropagation(); unassignCard(col.id, card.id); }}
                                  style={{
                                    background: 'none', border: 'none',
                                    color: '#64748b', cursor: 'pointer',
                                    fontFamily: FONT, fontSize: '8px', padding: '0 2px', lineHeight: 1,
                                  }}
                                  onMouseEnter={e => (e.currentTarget.style.color = '#ef4444')}
                                  onMouseLeave={e => (e.currentTarget.style.color = '#64748b')}
                                  title="Unassign"
                                >
                                  ✕
                                </button>
                              )}
                            </div>
                          )}

                          {/* Assign button — always shown when not assigned/pending */}
                          {!isAssigned && !isPending && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setAssignPickerCard(showPicker ? null : { cardId: card.id, colId: col.id });
                              }}
                              style={{
                                background: 'none',
                                border: `1px solid ${colors.header}44`,
                                color: colors.badge,
                                fontFamily: FONT,
                                fontSize: expanded ? '7px' : '5px',
                                padding: expanded ? '3px 6px' : '2px 4px',
                                cursor: 'pointer',
                                marginTop: expanded ? '8px' : '4px',
                                display: 'block',
                                transition: 'border-color 0.15s',
                              }}
                              onMouseEnter={e => { e.currentTarget.style.borderColor = colors.header; }}
                              onMouseLeave={e => { e.currentTarget.style.borderColor = `${colors.header}44`; }}
                            >
                              + Assign
                            </button>
                          )}

                          {/* Player picker dropdown */}
                          {showPicker && (
                            <div
                              onClick={e => e.stopPropagation()}
                              style={{
                                position: 'absolute',
                                top: '100%',
                                left: 0,
                                right: 0,
                                zIndex: 100,
                                background: '#0f172a',
                                border: `2px solid ${colors.header}`,
                                marginTop: '4px',
                                boxShadow: `0 4px 24px rgba(0,0,0,0.7)`,
                              }}
                            >
                              <div style={{
                                padding: '6px 8px',
                                borderBottom: `1px solid ${colors.header}33`,
                                color: '#475569',
                                fontSize: '6px',
                                letterSpacing: '1px',
                              }}>
                                ASSIGN TO
                              </div>
                              {/* Self-assign entry */}
                              <button
                                onClick={() => handleAssignPlayer(mySocketId, playerName, '#22c55e')}
                                style={{
                                  display: 'flex', alignItems: 'center', gap: '6px',
                                  width: '100%', background: 'none',
                                  border: 'none', borderBottom: '1px solid #1e293b',
                                  padding: expanded ? '8px 10px' : '6px 8px',
                                  cursor: 'pointer', fontFamily: FONT,
                                  color: '#86efac', textAlign: 'left',
                                  transition: 'background 0.1s',
                                }}
                                onMouseEnter={e => { e.currentTarget.style.background = '#0f2a1a'; }}
                                onMouseLeave={e => { e.currentTarget.style.background = 'none'; }}
                              >
                                <div style={{
                                  width: '18px', height: '18px', flexShrink: 0,
                                  background: '#22c55e',
                                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                                  fontSize: '8px', color: '#000', fontFamily: FONT,
                                }}>
                                  {playerName.charAt(0).toUpperCase()}
                                </div>
                                <span style={{ fontSize: expanded ? '9px' : '7px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>
                                  {playerName.length > 8 ? playerName.slice(0, 7) + '…' : playerName}
                                </span>
                                <span style={{ fontSize: '6px', color: '#22c55e', flexShrink: 0 }}>YOU</span>
                              </button>
                              {/* Other players */}
                              {otherPlayers.map(([id, p]) => (
                                <button
                                  key={id}
                                  onClick={() => handleAssignPlayer(id, p.name, (p.color as string) || '#7c3aed')}
                                  style={{
                                    display: 'flex', alignItems: 'center', gap: '6px',
                                    width: '100%', background: 'none',
                                    border: 'none', borderBottom: '1px solid #1e293b',
                                    padding: expanded ? '8px 10px' : '6px 8px',
                                    cursor: 'pointer', fontFamily: FONT,
                                    color: '#e2e8f0', textAlign: 'left',
                                    transition: 'background 0.1s',
                                  }}
                                  onMouseEnter={e => { e.currentTarget.style.background = '#1e293b'; }}
                                  onMouseLeave={e => { e.currentTarget.style.background = 'none'; }}
                                >
                                  <div style={{
                                    width: '18px', height: '18px', flexShrink: 0,
                                    background: (p.color as string) || '#7c3aed',
                                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                                    fontSize: '8px', color: '#fff', fontFamily: FONT,
                                  }}>
                                    {p.name.charAt(0).toUpperCase()}
                                  </div>
                                  <span style={{ fontSize: expanded ? '9px' : '7px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                    {p.name}
                                  </span>
                                </button>
                              ))}
                            </div>
                          )}

                          {/* Delete button */}
                          <button
                            onClick={() => deleteCard(col.id, card.id)}
                            style={{
                              position: 'absolute', top: expanded ? '8px' : '4px', right: expanded ? '8px' : '4px',
                              background: 'none', border: 'none',
                              color: '#ef444455', cursor: 'pointer',
                              fontFamily: FONT, fontSize: expanded ? '11px' : '8px', padding: '0 2px',
                              lineHeight: 1, transition: 'color 0.15s',
                            }}
                            onMouseEnter={e => (e.currentTarget.style.color = '#ef4444')}
                            onMouseLeave={e => (e.currentTarget.style.color = '#ef444455')}
                          >
                            ✕
                          </button>
                        </div>
                      );
                    })}

                    {/* Add card input */}
                    {addingIn === col.id ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        <input
                          ref={inputRef}
                          value={newCardText}
                          onChange={e => setNewCardText(e.target.value)}
                          onKeyDown={e => {
                            e.stopPropagation();
                            if (e.key === 'Enter') addCard(col.id);
                            if (e.key === 'Escape') { setAddingIn(null); setNewCardText(''); }
                          }}
                          placeholder="Card text..."
                          maxLength={200}
                          style={{
                            background: '#0f172a',
                            border: `2px solid ${colors.header}`,
                            color: '#e2e8f0',
                            fontFamily: FONT,
                            fontSize: inputFontSize,
                            padding: expanded ? '10px 12px' : '6px 8px',
                            outline: 'none',
                            resize: 'none',
                            transition: 'font-size 0.2s, padding 0.2s',
                          }}
                        />
                        <div style={{ display: 'flex', gap: '6px' }}>
                          <button
                            onClick={() => addCard(col.id)}
                            style={btnStyle(colors.header, '#fff', btnFontSize)}
                          >
                            ADD
                          </button>
                          <button
                            onClick={() => { setAddingIn(null); setNewCardText(''); }}
                            style={btnStyle('#334155', '#94a3b8', btnFontSize)}
                          >
                            CANCEL
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        onClick={() => setAddingIn(col.id)}
                        style={{
                          background: 'transparent',
                          border: `1px dashed ${colors.header}55`,
                          color: colors.badge,
                          fontFamily: FONT,
                          fontSize: expanded ? '9px' : '7px',
                          padding: expanded ? '10px' : '6px',
                          cursor: 'pointer',
                          width: '100%',
                          textAlign: 'center',
                          marginTop: 'auto',
                          transition: 'border-color 0.15s, font-size 0.2s',
                        }}
                        onMouseEnter={e => (e.currentTarget.style.borderColor = colors.header)}
                        onMouseLeave={e => (e.currentTarget.style.borderColor = `${colors.header}55`)}
                      >
                        + Add card
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* ── Footer ── */}
        <div style={{
          background: '#0a1020',
          borderTop: '1px solid #1e293b',
          padding: expanded ? '10px 24px' : '6px 16px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          color: '#475569',
          fontSize: footerFont,
          flexShrink: 0,
          transition: 'padding 0.2s, font-size 0.2s',
        }}>
          <span>Drag cards between columns · Click + Assign to assign tasks · Synced in real-time</span>
          {expanded && (
            <span style={{ color: '#334155' }}>Press ESC to collapse</span>
          )}
        </div>
      </div>
    </div>
    </>
  );
}

function btnStyle(bg: string, color: string, fontSize = '7px'): React.CSSProperties {
  return {
    background: bg,
    border: `2px solid ${color}`,
    color,
    fontFamily: FONT,
    fontSize,
    padding: '5px 10px',
    cursor: 'pointer',
    whiteSpace: 'nowrap',
    transition: 'background 0.15s, font-size 0.2s',
  };
}
