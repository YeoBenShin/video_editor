# src/web

## How it works

- `useEditor.ts`: WebSocket connection with reconnect. It keeps the open project, the project list, the media library, the last change, scenes, jobs and chat. It works out which clips an agent changed, so they flash (not when another project opens).
- `App.tsx` clears the selection and moves the playhead to 0 when another project opens.
- `App.tsx`: the workbench, selection, playhead, timeline zoom, snapping on/off, error toast, and one handler per command. `edit(ops)` posts operations as the `human` actor.
- **Layout** (VS Code style):

  ```
  ┌ Toolbar: undo redo │ split delete │ magnet ······ version ● │ [side][timeline][inspector] Export ┐
  ├──┬────────────┬┬─────────────────────────┬┬───────────┤
  │R │ Side panel ││ Preview                 ││ Inspector │
  │a │ (Projects |││                         ││ (clip     │
  │i │  Media |   │├─────────────────────────┴┴───────────┤
  │l │  AI chat)  ││ Timeline                              │
  └──┴────────────┴┴───────────────────────────────────────┘
  ```

  - `layout.ts` (pure): `LayoutState` (side panel open/section/width, inspector open/width, timeline open/height), `layoutReducer` (toggle, `clickSection`, `showSection`, resize with min/max clamps), `parseLayout` (stored JSON to state; bad fields take defaults).
  - `useLayout.ts`: the reducer, saved to localStorage `videoEditor.layout` on each change.
  - `components/ActivityRail`: section icons and the keyboard shortcuts button. `components/Splitter`: drag handle with pointer capture; it reports the new size, the reducer clamps it.
  - Side panel sections: `ProjectsSection` (open, new, rename, delete with confirm), `MediaSection` (open project's media with add-to-timeline and remove, then the **Library** list of other files with their project counts) and `ScenesSection` (`components/MediaBin.tsx`), `ChatPanel`. All stay mounted; the inactive ones are `hidden`.
- **Commands and keys**:
  - `commands.ts`: the command registry. Data only: id, title, category, default bindings, `allowInTextInput`, `repeat`.
  - `keybindings.ts` (pure): chord from a key event (`event.code` for letters and digits; modifiers in the order Cmd, Ctrl, Alt, Shift; Cmd = Meta on a Mac, Ctrl elsewhere), defaults merged with overrides, chord to command lookup, conflicts, display (⌘ ⇧ ⌥ glyphs on a Mac), stored overrides parsing.
  - `useKeybindings.ts`: overrides saved to localStorage `videoEditor.keybindings`; `useShortcutDispatch` is the window `keydown` handler: chord, command, text field check, then `handlers[id]()`. A pointerdown outside text fields blurs the focused text field.
  - `components/KeyboardShortcuts`: the dialog. It listens to `keydown` in the capture phase while open; App turns the dispatcher off while it is open.
- `editPoints.ts` (pure): time 0 and every clip start and end, and the next or previous one from a time.
- **Snapping**:
  - `snapping.ts` (pure): `snapTargets` (0, playhead, start and end of every other clip) and `snapClip` (candidate start, duration and mode `move` / `trim-start` / `trim-end`, targets, tolerance in seconds, limits). It returns the snapped start and duration and the target it snapped to, or null. In `move` mode the start snap and the end snap compete by their real distance. Snapped values are the exact target time; unsnapped values are rounded to 0.01 s, then clamped to the limits.
  - `components/Timeline`: clip drags (pointer events) and bin drops (`dragover` / `drop`) both call `snapClip` with a tolerance of 8 px at the current zoom. The drop uses the media duration or the scene's default duration. The bin reports the dragged item with `setBinDragItem` on `dragstart`, because `dragover` can not read the drag data. A `.snap-line` spans the tracks at the snapped time while a drag or a bin drag is over the timeline. With snapping off the target list is empty.
- **Live preview of sliders**:
  - `previewOverrides.ts` (pure): override values per clip, group (`color` / `transform`) and key. `withPreviewOverrides(project, overrides)` merges them into a copy of the project. `settleOverrides` removes a committed override once the project holds its value (or the clip is gone).
  - `usePreviewOverrides.ts`: the override state. `preview()` sets a value on each slider change; `commit()` marks it committed and sends the operation; on failure it removes the override. App renders `Preview` with the merged project; the inspector reads the real project.
  - `PropertiesPanel` `Slider`: each change calls `onPreview`; pointer up, key up or blur calls `onCommit` once with the last value. Pointer up also blurs the slider. Colour and Transform sections (video, text and scene clips) use this path and have a Reset button.
- `components/`: `Timeline` (move, trim, drop with pointer events and HTML drag and drop; zoom and snapping come from App), `Preview` (Remotion Player), `PropertiesPanel` (shown in the inspector), `Toolbar`, `icons` (inline SVG).

## Decisions

### Editing

- **No optimistic updates.** On localhost the server answers in milliseconds. Waiting for the pushed state keeps one source of truth. During a drag only a local ghost moves, and one operation goes out on release.
- **Sliders preview locally and send on release.** The preview must follow the slider during the drag, but one adjustment must be one undo step and one version, not dozens. So the drag only changes a local override that the preview merges in; release sends one operation. Arrow keys on a focused slider also commit (on key up).
- **Pointer release blurs the slider.** Chrome keeps focus on a range input after a mouse drag, and a focused input takes Cmd+Z, so undo did nothing. Keyboard users keep focus, so arrow keys still adjust the slider.
- **An override stays until the pushed project holds the committed value.** Clearing it on release or on the HTTP answer showed the old grade for a moment, because the WebSocket push can arrive later.
- **Overrides are a pure merge over the project, not a second project.** The agent can change the project during a drag; the preview shows the agent's change plus the dragged value.

### Snapping

- **One pure snap function for move, both trims and bin drops.** Before, drops never snapped and the move code compared the end snap against the raw start, so a start snap never won.
- **Start snap and end snap compete by real distance.** The nearer one wins, as in CapCut.
- **Snapped times are not rounded.** Media lengths such as 19.667 s are not multiples of 0.01 s; rounding the snapped start to 19.67 left a gap.
- **A few pixels of overlap snap flush instead of failing.** The overlap is inside the tolerance, so the end snaps to the neighbour's start and the server accepts it.
- **Snap targets come from all tracks.** A caption or scene lines up with a cut on the video track.
- **A clip dragged to another track stays mounted (faded).** It keeps the pointer capture, so the drag does not stop when the ghost moves to the other row.

### Layout

- **VS Code layout.** Users know it: activity rail, one side panel section at a time, `Cmd+B`, clicking the active icon closes the panel. The AI chat gets the full height of the side panel instead of a fixed corner.
- **Side panel is full height; the timeline spans only preview and inspector.** As in VS Code. The chat and media list keep their height when the timeline grows.
- **Sections stay mounted when hidden.** Switching sections or closing the panel does not lose a chat draft, the agent list or a running upload.
- **Layout and keybindings in localStorage, not in the project.** They are per user and per browser; the project is shared with the agent.
- **Pure reducer and parser, thin hooks.** The rules (clamps, section click, bad stored JSON) are unit-tested without a DOM.

### Keyboard

- **Registry is data; App owns the handlers.** The shortcuts dialog, tooltips and dispatcher read the same registry. Handlers need App state (playhead, selection, zoom), so App maps id to handler.
- **`event.code` for letters and digits.** On a Mac, `Alt+1` gives `event.key` "¡". The physical key keeps chords stable across Shift, Alt and keyboard layouts for those keys.
- **Overrides store the full binding list per command.** Removing a default binding, adding a second one and replacing one are the same operation. A list equal to the defaults is dropped, so "customised" is exact.
- **Keys without Cmd do not fire in text fields; undo/redo also do not.** Typing "s" in the chat must not split a clip, and `Cmd+Z` in a text field must undo the text, not the project. Panel toggles and `Cmd+/` do fire, as in VS Code.
- **A pointerdown outside text fields blurs the focused text field.** Timeline drags call `preventDefault` on pointerdown, which keeps the focus in the chat box. Without the blur, `S` after clicking a clip typed into the chat.
- **Conflicts warn, not block.** Both commands keep the chord; the first in registry order runs. The dialog names the other command so the user can fix it.
- **Recording: Escape cancels.** So Escape cannot be recorded as a new binding. It stays the default for Deselect.
