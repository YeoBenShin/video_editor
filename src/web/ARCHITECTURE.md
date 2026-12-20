# src/web

## How it works

- `useEditor.ts`: WebSocket connection with reconnect. It keeps the project, the last change, scenes, jobs and chat. It works out which clips an agent changed, so they flash.
- `App.tsx`: the workbench, selection, playhead, timeline zoom, snapping on/off, error toast, and one handler per command. `edit(ops)` posts operations as the `human` actor.
- **Layout** (VS Code style):

  ```
  ┌ Toolbar: undo redo │ split delete │ magnet ······ version ● │ [side][timeline][inspector] Export ┐
  ├──┬────────────┬┬─────────────────────────┬┬───────────┤
  │R │ Side panel ││ Preview                 ││ Inspector │
  │a │ (Media |   ││                         ││ (clip     │
  │i │  Scenes |  │├─────────────────────────┴┴───────────┤
  │l │  AI chat)  ││ Timeline                              │
  └──┴────────────┴┴───────────────────────────────────────┘
  ```

  - `layout.ts` (pure): `LayoutState` (side panel open/section/width, inspector open/width, timeline open/height), `layoutReducer` (toggle, `clickSection`, `showSection`, resize with min/max clamps), `parseLayout` (stored JSON to state; bad fields take defaults).
  - `useLayout.ts`: the reducer, saved to localStorage `videoEditor.layout` on each change.
  - `components/ActivityRail`: section icons and the keyboard shortcuts button. `components/Splitter`: drag handle with pointer capture; it reports the new size, the reducer clamps it.
  - Side panel sections: `MediaSection` and `ScenesSection` (`components/MediaBin.tsx`), `ChatPanel`. All three stay mounted; the inactive ones are `hidden`.
- **Commands and keys**:
  - `commands.ts`: the command registry. Data only: id, title, category, default bindings, `allowInTextInput`, `repeat`.
  - `keybindings.ts` (pure): chord from a key event (`event.code` for letters and digits; modifiers in the order Cmd, Ctrl, Alt, Shift; Cmd = Meta on a Mac, Ctrl elsewhere), defaults merged with overrides, chord to command lookup, conflicts, display (⌘ ⇧ ⌥ glyphs on a Mac), stored overrides parsing.
  - `useKeybindings.ts`: overrides saved to localStorage `videoEditor.keybindings`; `useShortcutDispatch` is the window `keydown` handler: chord, command, text field check, then `handlers[id]()`. A pointerdown outside text fields blurs the focused text field.
  - `components/KeyboardShortcuts`: the dialog. It listens to `keydown` in the capture phase while open; App turns the dispatcher off while it is open.
- `editPoints.ts` (pure): time 0 and every clip start and end, and the next or previous one from a time.
- `components/`: `Timeline` (move, trim, drop and snap with pointer events; zoom and snapping come from App), `Preview` (Remotion Player), `PropertiesPanel` (shown in the inspector), `Toolbar`, `icons` (inline SVG).

## Decisions

### Editing

- **No optimistic updates.** On localhost the server answers in milliseconds. Waiting for the pushed state keeps one source of truth. During a drag only a local ghost moves, and one operation goes out on release.
- **Sliders send on release.** One undo step and one version per adjustment, not dozens.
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
