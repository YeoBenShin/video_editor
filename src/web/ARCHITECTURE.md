# src/web

## How it works

- `useEditor.ts`: WebSocket connection with reconnect. It keeps the project, the last change, scenes, jobs and chat. It works out which clips an agent changed, so they flash.
- `App.tsx`: layout, selection, playhead, error toast, keyboard shortcuts. `edit(ops)` posts operations as the `human` actor.
- `components/`: `Timeline` (move, trim, drop and snap with pointer events), `Preview` (Remotion Player), `MediaBin` (upload, scenes), `PropertiesPanel`, `ChatPanel`, `Toolbar`.

## Decisions

- **No optimistic updates.** On localhost the server answers in milliseconds. Waiting for the pushed state keeps one source of truth. During a drag only a local ghost moves, and one operation goes out on release.
- **Sliders send on release.** One undo step and one version per adjustment, not dozens.
- **A clip dragged to another track stays mounted (faded).** It keeps the pointer capture, so the drag does not stop when the ghost moves to the other row.
