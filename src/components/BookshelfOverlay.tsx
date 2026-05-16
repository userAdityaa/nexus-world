import { useEffect, useRef, useState, useCallback } from 'react';

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

interface BookshelfOverlayProps {
  open: boolean;
  onClose: () => void;
}

// ─────────────────────────────────────────────────────────────────────────────
// Sticky notes data
// ─────────────────────────────────────────────────────────────────────────────

const STICKY_NOTES = [
  {
    color: '#fef08a',
    rotate: '-2deg',
    quote: '"The secret of getting ahead is getting started."',
    author: '— Mark Twain',
  },
  {
    color: '#bbf7d0',
    rotate: '1.5deg',
    quote: '"Focus on being productive instead of busy."',
    author: '— Tim Ferriss',
  },
  {
    color: '#fecaca',
    rotate: '-1deg',
    quote: '"A reader lives a thousand lives before he dies."',
    author: '— George R.R. Martin',
  },
];

// ─────────────────────────────────────────────────────────────────────────────
// BookshelfOverlay
// ─────────────────────────────────────────────────────────────────────────────

export function BookshelfOverlay({ open, onClose }: BookshelfOverlayProps) {
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [pdfName, setPdfName] = useState<string>('');
  // 'normal' = panel with inline preview, 'expanded' = panel stretches to fill modal
  const [pdfView, setPdfView] = useState<'normal' | 'expanded'>('normal');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const objectUrlRef = useRef<string | null>(null);

  // Revoke object URL on unmount
  useEffect(() => {
    return () => {
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    };
  }, []);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (pdfView === 'expanded') {
          setPdfView('normal');
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, onClose, pdfView]);

  const handleFileChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    const url = URL.createObjectURL(file);
    objectUrlRef.current = url;
    setPdfUrl(url);
    setPdfName(file.name);
    setPdfView('normal');
    e.target.value = '';
  }, []);

  const handleClosePdf = useCallback(() => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    setPdfUrl(null);
    setPdfName('');
    setPdfView('normal');
  }, []);

  if (!open) return null;

  const isExpanded = pdfView === 'expanded';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ backgroundColor: 'rgba(0,0,0,0.65)' }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        style={{
          background: '#fdf6e3',
          border: '4px solid #92400e',
          boxShadow: '6px 6px 0 #78350f',
          // In expanded mode the panel fills most of the viewport
          width: isExpanded ? 'min(1200px, 97vw)' : (pdfUrl ? 'min(1000px, 96vw)' : 'min(820px, 96vw)'),
          height: isExpanded ? '93vh' : undefined,
          maxHeight: isExpanded ? '93vh' : '92vh',
          display: 'flex',
          flexDirection: 'column',
          fontFamily: "'Press Start 2P', monospace",
          imageRendering: 'pixelated',
          transition: 'width 0.15s, height 0.15s',
        }}
      >
        {/* ── Header ── */}
        <div
          style={{
            background: '#78350f',
            padding: '12px 18px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexShrink: 0,
          }}
        >
          <span style={{ color: '#fef3c7', fontSize: '11px', letterSpacing: '1px' }}>
            {isExpanded ? `📄 ${pdfName}` : '📚 BOOKSHELF'}
          </span>
          <div style={{ display: 'flex', gap: '8px' }}>
            {isExpanded && (
              <button
                onClick={() => setPdfView('normal')}
                style={{
                  background: '#92400e',
                  border: '2px solid #fef3c7',
                  color: '#fef3c7',
                  fontFamily: 'inherit',
                  fontSize: '8px',
                  padding: '6px 12px',
                  cursor: 'pointer',
                }}
                onMouseEnter={(e) => (e.currentTarget.style.background = '#b45309')}
                onMouseLeave={(e) => (e.currentTarget.style.background = '#92400e')}
              >
                ⊡ COLLAPSE
              </button>
            )}
            <button
              onClick={onClose}
              style={{
                background: '#92400e',
                border: '2px solid #fef3c7',
                color: '#fef3c7',
                fontFamily: 'inherit',
                fontSize: '8px',
                padding: '6px 12px',
                cursor: 'pointer',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.background = '#b45309')}
              onMouseLeave={(e) => (e.currentTarget.style.background = '#92400e')}
            >
              [ESC]
            </button>
          </div>
        </div>

        {/* ── Body ── */}
        {isExpanded && pdfUrl ? (
          /* EXPANDED: pure PDF viewer, fills everything */
          <iframe
            src={pdfUrl}
            title={pdfName}
            style={{
              flex: 1,
              width: '100%',
              border: 'none',
              background: '#fff',
              display: 'block',
            }}
          />
        ) : (
          /* NORMAL: sticky notes + pdf section */
          <div
            style={{
              flex: 1,
              overflowY: 'auto',
              padding: '24px',
              display: 'flex',
              flexDirection: 'column',
              gap: '24px',
            }}
          >
            {/* Sticky notes */}
            <div>
              <p style={{ color: '#78350f', fontSize: '8px', marginBottom: '16px', letterSpacing: '1px' }}>
                — NOTES ON THE SHELF —
              </p>
              <div style={{ display: 'flex', gap: '20px', flexWrap: 'wrap' }}>
                {STICKY_NOTES.map((note, i) => (
                  <div
                    key={i}
                    style={{
                      background: note.color,
                      border: '2px solid rgba(0,0,0,0.15)',
                      boxShadow: '4px 4px 0 rgba(0,0,0,0.2)',
                      padding: '18px',
                      width: '200px',
                      minHeight: '170px',
                      transform: `rotate(${note.rotate})`,
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: '12px',
                      flexShrink: 0,
                    }}
                  >
                    <div
                      style={{
                        width: '12px', height: '12px', borderRadius: '50%',
                        background: '#ef4444', border: '2px solid #b91c1c',
                        alignSelf: 'center', marginBottom: '4px',
                      }}
                    />
                    <p style={{ fontSize: '7px', lineHeight: '1.8', color: '#1c1917', wordBreak: 'break-word' }}>
                      {note.quote}
                    </p>
                    <p style={{ fontSize: '6px', color: '#57534e', textAlign: 'right' }}>
                      {note.author}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Divider */}
            <div style={{ borderTop: '2px dashed #d97706' }} />

            {/* PDF section */}
            <div>
              <p style={{ color: '#78350f', fontSize: '8px', marginBottom: '14px', letterSpacing: '1px' }}>
                — YOUR READING —
              </p>

              {!pdfUrl ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', alignItems: 'flex-start' }}>
                  <p style={{ fontSize: '7px', color: '#92400e', lineHeight: '2' }}>
                    Upload a PDF to read it here.
                  </p>
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    style={{
                      background: '#d97706',
                      border: '3px solid #92400e',
                      boxShadow: '3px 3px 0 #78350f',
                      color: '#fef3c7',
                      fontFamily: "'Press Start 2P', monospace",
                      fontSize: '8px',
                      padding: '12px 20px',
                      cursor: 'pointer',
                      letterSpacing: '1px',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = '#b45309')}
                    onMouseLeave={(e) => (e.currentTarget.style.background = '#d97706')}
                  >
                    📄 OPEN PDF
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,application/pdf"
                    style={{ display: 'none' }}
                    onChange={handleFileChange}
                  />
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  {/* Toolbar */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    <span
                      style={{
                        fontSize: '7px', color: '#78350f',
                        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                        maxWidth: '340px', flex: 1, minWidth: 0,
                      }}
                    >
                      📄 {pdfName}
                    </span>

                    <div style={{ display: 'flex', gap: '8px', flexShrink: 0 }}>
                      {/* Expand button */}
                      <button
                        onClick={() => setPdfView('expanded')}
                        style={{
                          background: '#065f46',
                          border: '2px solid #047857',
                          boxShadow: '2px 2px 0 #022c22',
                          color: '#d1fae5',
                          fontFamily: "'Press Start 2P', monospace",
                          fontSize: '7px',
                          padding: '8px 12px',
                          cursor: 'pointer',
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.background = '#047857')}
                        onMouseLeave={(e) => (e.currentTarget.style.background = '#065f46')}
                        title="Expand PDF to full view"
                      >
                        ⛶ EXPAND
                      </button>

                      <button
                        onClick={() => fileInputRef.current?.click()}
                        style={{
                          background: '#d97706', border: '2px solid #92400e',
                          color: '#fef3c7', fontFamily: "'Press Start 2P', monospace",
                          fontSize: '7px', padding: '8px 12px', cursor: 'pointer',
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.background = '#b45309')}
                        onMouseLeave={(e) => (e.currentTarget.style.background = '#d97706')}
                      >
                        CHANGE
                      </button>

                      <button
                        onClick={handleClosePdf}
                        style={{
                          background: '#ef4444', border: '2px solid #b91c1c',
                          color: '#fff', fontFamily: "'Press Start 2P', monospace",
                          fontSize: '7px', padding: '8px 12px', cursor: 'pointer',
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.background = '#dc2626')}
                        onMouseLeave={(e) => (e.currentTarget.style.background = '#ef4444')}
                      >
                        REMOVE
                      </button>
                    </div>

                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".pdf,application/pdf"
                      style={{ display: 'none' }}
                      onChange={handleFileChange}
                    />
                  </div>

                  {/* Inline preview */}
                  <iframe
                    src={pdfUrl}
                    title={pdfName}
                    style={{
                      width: '100%',
                      height: '520px',
                      border: '3px solid #92400e',
                      background: '#fff',
                      display: 'block',
                    }}
                  />
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
