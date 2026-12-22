# Spec: editor layout, keyboard shortcuts, snapping, overlays, live colour

Source: user feedback after testing PR #1 (2026-12-21). Inspiration: VS Code layout, CapCut / Premiere Pro / DaVinci Resolve editing.

## 1. Keyboard shortcuts editor

- Every editor action is a **command** in one registry (id, title, category, default bindings).
- A **Keyboard Shortcuts** view lists every command with its bindings. The user can search, record a new binding (press the keys), add a second binding, remove a binding, reset one command, reset all.
- A binding already used by another command shows a conflict warning.
- Custom bindings persist across reloads (browser localStorage).
- Open it from the gear/keyboard icon at the bottom of the left rail, or with `Cmd+/`.
- Default commands and bindings (Mac; `Ctrl` replaces `Cmd` elsewhere):

| Command | Default |
| --- | --- |
| Play / pause | Space |
| Step back / forward one frame | Left / Right |
| Step back / forward one second | Shift+Left / Shift+Right |
| Go to start / end | Home / End |
| Previous / next edit point | Up / Down |
| Split selected clip at playhead | S |
| Delete selected clip | Delete, Backspace |
| Undo / Redo | Cmd+Z / Cmd+Shift+Z |
| Deselect | Escape |
| Toggle snapping | N |
| Timeline zoom in / out | = / - |
| Toggle left side panel | Cmd+B |
| Toggle inspector (right panel) | Cmd+Alt+B |
| Toggle timeline (bottom panel) | Cmd+J |
| Show Media / Scenes / AI Assistant section | Alt+1 / Alt+2 / Alt+3 |
| Open keyboard shortcuts | Cmd+/ |

- Shortcuts without Cmd/Ctrl do not fire while typing in a text field. Undo/redo inside a text field stays the browser's text undo.

## 2. VS Code-style layout

- **Activity rail** (far left, icons): Media, Scenes, AI Assistant. Bottom: Keyboard Shortcuts.
- Click an icon: the **side panel** shows that section. Click the active icon again: the side panel closes. `Cmd+B` toggles it.
- The AI assistant chat is a side panel section, not a fixed panel.
- **Inspector** (right panel, clip properties) and **timeline** (bottom panel) can be closed and opened (toolbar toggle buttons and shortcuts).
- Side panel width, inspector width and timeline height are changed by dragging the splitters between panels.
- Layout (open panels, active section, sizes) persists across reloads.

## 3. Snapping (CapCut-like)

- When a clip is moved or trimmed, or media/scenes are dropped from the bin, its start or end snaps to: time 0, the playhead, and the start and end of every other clip, when within a few pixels.
- A vertical snap line shows where it snapped while dragging.
- Snapping can be turned off and on (toolbar magnet button, `N`).
- Result: a clip dragged next to another joins it with no gap and no overlap.

## 4. Overlays: scenes do not hide the video

- Video, scene and text clips have a **transform**: position (x, y), scale, opacity.
- The inspector shows a Transform section with live preview. The agent can set it (`set_transform` operation / MCP tool).
- Agent guidance: scenes are overlays on top of the video. Use a transparent background unless the user asks for a full-screen card.
- Built-in `title-card` default background is transparent.

## 5. Live colour preview

- While a colour slider (and a transform slider) is dragged, the preview shows the change at once in Chrome and Safari. Release commits one operation (one undo step).
- After commit, the preview keeps the new grade (no flash back to the old one).
