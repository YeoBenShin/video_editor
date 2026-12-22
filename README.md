# AI Video Editor

A local video editor where you and an LLM agent edit the same project at the same time. You drag, trim and grade clips in the browser. The agent does the same through MCP tools: trims, captions, colour, and new Remotion scenes written as code. Each change shows in both places at once.

## Requirements

- Node.js 22 or later
- `ffmpeg` and `ffprobe` on the PATH
- `make` and a C compiler (Xcode command line tools on macOS), to build whisper.cpp for auto captions
- For the in-app chat: the [Claude Code CLI](https://docs.claude.com/en/docs/claude-code) (`claude`), signed in with your Claude subscription

## Run

```sh
npm install
npm run dev        # restarts the server when server code changes
# or
npm start          # no restart on change
```

Open http://127.0.0.1:5280.

On first use some parts download what they need:

- **Auto captions** builds whisper.cpp and downloads the Whisper model into `.whisper/`. This takes about a minute.
- **Export** and **preview frames** download Chrome Headless Shell for Remotion.

### Settings (environment variables)

| Variable | Default | Use |
| --- | --- | --- |
| `PORT` / `HOST` | `5280` / `127.0.0.1` | Server address |
| `DATA_DIR` | `./data` | Projects, media library, exports, transcripts |
| `WHISPER_MODEL` | `base.en` | Whisper model, e.g. `small.en`, `medium` |
| `WHISPER_CPP_VERSION` | `1.5.5` | whisper.cpp release to build |
| `CLAUDE_COMMAND` | `claude` | Claude Code executable for the in-app chat |
| `CLAUDE_MODEL` | CLI default | Model for the in-app chat, e.g. `sonnet` |

## Use an agent

**In the app:** type in the *AI assistant* panel. The server runs `claude -p` on your subscription. That agent gets only the editor tools.

**From any MCP client** (Claude Code, Claude Desktop, other agents): start the editor, then add the MCP server.

- Claude Code in this folder picks up `.mcp.json` by itself.
- Anywhere else:

  ```sh
  claude mcp add video-editor -e EDITOR_URL=http://127.0.0.1:5280 -- npm --prefix /path/to/video_editor run --silent mcp
  ```

- Claude Desktop or another client: run `npm run --silent mcp` with `EDITOR_URL` set, over stdio.

## Keyboard

Defaults below. `Cmd` is `Ctrl` outside macOS. Change them in **Keyboard Shortcuts** (keyboard icon at the bottom of the left rail, or `Cmd+/`). Changes are kept in the browser (localStorage).

| Key | Action |
| --- | --- |
| Space | Play / pause |
| Left / Right | Step back / forward one frame |
| Shift+Left / Shift+Right | Step back / forward one second |
| Home / End | Go to start / end |
| Up / Down | Previous / next edit point (clip start or end) |
| S | Split the selected clip at the playhead |
| Delete, Backspace | Delete the selected clip |
| Cmd+Z / Cmd+Shift+Z | Undo / redo |
| Escape | Deselect |
| N | Snapping on / off |
| = / - | Timeline zoom in / out |
| Cmd+B | Show / hide the side panel |
| Cmd+Alt+B | Show / hide the inspector |
| Cmd+J | Show / hide the timeline |
| Alt+1 / Alt+2 / Alt+3 / Alt+4 | Side panel: Media / Scenes / AI Assistant / Projects |
| Cmd+/ | Keyboard shortcuts |

Keys without `Cmd` do nothing while you type in a text field. Undo and redo in a text field undo the text.

## Layout

The left rail picks the side panel section: Projects, Media, Scenes, AI Assistant. Click the active icon to close the side panel. The toolbar buttons at the top right show and hide the side panel, timeline and inspector. Drag the lines between panels to resize them. The layout is kept in the browser.

## Projects and media

- **Projects** (folder icon, top of the left rail): click a project to open it, **New project**, rename (pencil or double-click), delete (bin). One project is open at a time, for every browser and the agent.
- **Media library**: an upload goes into one shared library and into the open project. In **Media**, the **Library** list shows files of other projects; **Add** uses the same file, with no copy. Each file shows how many projects use it. **×** removes a file from the project. When no project uses a file, the server deletes it.

Data folder:

| Path | Holds |
| --- | --- |
| `data/projects/<id>.json` | One file per project |
| `data/workspace.json` | The open project |
| `data/library.json`, `data/media/` | The media library and its files |
| `data/transcripts/` | Whisper words per media file |
| `data/exports/` | Exported MP4 files |

An old `data/project.json` moves to `data/projects/` on start.

## Editing

- **Snapping**: a clip you move or trim, or drop from the media or scene list, snaps to time 0, the playhead and the start and end of other clips when it is within 8 px. A blue line shows the snap point. Toggle with the magnet button or `N`.
- **Inspector**: colour sliders and Transform sliders (position, scale, opacity) change the preview while you drag. Release sends one edit (one undo step). Each section has a Reset button.

## Moving parts

- `src/shared`: project schema and edit operations. Both you and the agent change the project only through these.
- `src/server`: HTTP + WebSocket server. Holds the projects and the media library, saves them, pushes each change to the browser, runs Whisper, Remotion renders and the in-app agent.
- `src/mcp`: MCP server. Gives an agent the editing tools.
- `src/remotion`: the Remotion composition that draws the project. The preview and the export both use it.
- `src/web`: the browser editor (activity rail, side panel with projects, media, scenes and chat; preview; inspector; timeline; keyboard shortcuts).
- `scenes`: Remotion scene files, written by you or the agent.

## Test

```sh
npm test
npm run typecheck
```
