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
| `DATA_DIR` | `./data` | Project file, uploaded media, exports, transcripts |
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

| Key | Action |
| --- | --- |
| Space | Play / pause |
| S | Split the selected clip at the playhead |
| Delete | Delete the selected clip |
| Cmd/Ctrl+Z, Cmd/Ctrl+Shift+Z | Undo, redo |

## Moving parts

- `src/shared`: project schema and edit operations. Both you and the agent change the project only through these.
- `src/server`: HTTP + WebSocket server. Holds the versioned project, saves it, pushes each change to the browser, runs Whisper, Remotion renders and the in-app agent.
- `src/mcp`: MCP server. Gives an agent the editing tools.
- `src/remotion`: the Remotion composition that draws the project. The preview and the export both use it.
- `src/web`: the browser editor (preview, timeline, media bin, properties, chat).
- `scenes`: Remotion scene files, written by you or the agent.

## Test

```sh
npm test
npm run typecheck
```
