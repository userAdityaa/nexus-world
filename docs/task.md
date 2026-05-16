# Tasks

## 1. Whiteboard persistence (fix reset on close)
- Root cause: `WhiteboardOverlay` returns null when `open=false`, so Tldraw unmounts, losing state
- Fix: render overlay always, use CSS visibility/display to hide instead of conditional render
- Server already stores whiteboardState in roomState ✓
- Socket already syncs state on join ✓
- Just need to stop unmounting tldraw on close

## 2. Kanban board in meeting room
- Add `KANBAN_POS = { x: 37, y: 3 }` (right side of meeting room, near wall)
- Add `wasNearKanban` + `_onNearKanban` in MainScene
- Proximity check in update loop
- Add kanban sprite (reuse whiteboard texture or draw new one)
- Add kanban label
- Wire through GameCanvas → room.tsx
- KanbanOverlay component (columns: To Do / In Progress / Done)
- Kanban state in roomState.ts (columns with cards)
- Socket events: kanban-update (broadcast), kanban-init (on join)

## 3. Export buttons
- Whiteboard: "Export PNG" button in header using `editor.exportAs(ids, { format: 'png', name: 'whiteboard' })`
- Kanban: "Export JSON" + "Export CSV" buttons — download client-side

## Status
- [ ] WhiteboardOverlay: always-mounted fix + export PNG button
- [ ] KanbanOverlay: new component
- [ ] roomState: add kanbanState
- [ ] server/index.ts: kanban socket events
- [ ] MainScene: KANBAN_POS, _onNearKanban, proximity
- [ ] GameCanvas: onNearKanban prop
- [ ] room.tsx: wire kanban open/close + socket events
