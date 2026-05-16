import { useEffect, useCallback, useRef } from 'react';
import { Tldraw, type Editor, exportAs } from 'tldraw';
import 'tldraw/tldraw.css';

interface WhiteboardOverlayProps {
  open: boolean;
  onClose: () => void;
  whiteboardState: any;
  onWhiteboardUpdate: (state: any) => void;
}

export function WhiteboardOverlay({
  open,
  onClose,
  whiteboardState,
  onWhiteboardUpdate,
}: WhiteboardOverlayProps) {
  const editorRef = useRef<Editor | null>(null);
  const debounceRef = useRef<any>(null);
  const isExternalUpdate = useRef(false);
  // Track whether we've loaded the initial snapshot already
  const initialLoadDone = useRef(false);

  const handleMount = useCallback(
    (editor: Editor) => {
      editorRef.current = editor;

      if (whiteboardState && !initialLoadDone.current) {
        try {
          isExternalUpdate.current = true;
          editor.store.loadStoreSnapshot(whiteboardState);
          initialLoadDone.current = true;
        } catch (e) {
          console.warn('Failed to load whiteboard state', e);
        } finally {
          isExternalUpdate.current = false;
        }
      }

      const unsub = editor.store.listen(
        () => {
          if (isExternalUpdate.current) return;
          if (debounceRef.current) clearTimeout(debounceRef.current);
          debounceRef.current = setTimeout(() => {
            try {
              const snapshot = editor.store.getStoreSnapshot();
              onWhiteboardUpdate(snapshot);
            } catch (e) {
              console.warn('Failed to serialize whiteboard state', e);
            }
          }, 150);
        },
        { scope: 'document', source: 'user' }
      );

      return () => unsub();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  // Sync incoming remote updates while open
  useEffect(() => {
    if (!editorRef.current || !whiteboardState || !open) return;
    // Skip if it was us who triggered it (debounced local save)
    try {
      isExternalUpdate.current = true;
      editorRef.current.store.loadStoreSnapshot(whiteboardState);
    } catch (e) {
      console.warn('Failed to apply remote whiteboard update', e);
    } finally {
      isExternalUpdate.current = false;
    }
  }, [whiteboardState, open]);

  // On first open, load snapshot if editor already mounted but hadn't received state yet
  useEffect(() => {
    if (!open || initialLoadDone.current || !editorRef.current || !whiteboardState) return;
    try {
      isExternalUpdate.current = true;
      editorRef.current.store.loadStoreSnapshot(whiteboardState);
      initialLoadDone.current = true;
    } catch (e) {
      console.warn('Failed to load whiteboard state on open', e);
    } finally {
      isExternalUpdate.current = false;
    }
  }, [open, whiteboardState]);

  // Escape key to close
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, onClose]);

  const handleExportPNG = useCallback(async () => {
    const editor = editorRef.current;
    if (!editor) return;
    try {
      const allShapeIds = editor.getCurrentPageShapeIds();
      const ids = allShapeIds.size > 0
        ? Array.from(allShapeIds)
        : editor.getSortedChildIdsForParent(editor.getCurrentPageId());
      if (ids.length === 0) {
        alert('Nothing to export — draw something first!');
        return;
      }
      await exportAs(editor, ids as any, { format: 'png', name: 'whiteboard' });
    } catch (e) {
      console.warn('Export failed', e);
    }
  }, []);

  // Always render — keep tldraw mounted so state is never lost
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{
        backgroundColor: 'rgba(0,0,0,0.65)',
        display: open ? 'flex' : 'none',
        pointerEvents: open ? 'all' : 'none',
      }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        style={{
          background: '#fdf6e3',
          border: '4px solid #92400e',
          boxShadow: '6px 6px 0 #78350f',
          width: 'min(1100px, 96vw)',
          height: '90vh',
          display: 'flex',
          flexDirection: 'column',
          fontFamily: "'Press Start 2P', monospace",
          imageRendering: 'pixelated',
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
            gap: '10px',
          }}
        >
          <span style={{ color: '#fef3c7', fontSize: '11px', letterSpacing: '1px' }}>
            ✏️ COLLABORATIVE WHITEBOARD
          </span>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <button
              onClick={handleExportPNG}
              style={{
                background: '#1e3a5f',
                border: '2px solid #60a5fa',
                color: '#bfdbfe',
                fontFamily: 'inherit',
                fontSize: '7px',
                padding: '6px 12px',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.background = '#1e40af')}
              onMouseLeave={(e) => (e.currentTarget.style.background = '#1e3a5f')}
            >
              ⬇ PNG
            </button>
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

        {/* ── Canvas area — always rendered, tldraw never unmounts ── */}
        <div style={{ flex: 1, minHeight: 0, position: 'relative', background: '#fff' }}>
          <Tldraw onMount={handleMount} />
        </div>
      </div>
    </div>
  );
}
