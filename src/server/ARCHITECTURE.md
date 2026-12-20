# src/server

## How it works

- `main.ts`: builds the real services and starts the server with Vite in middleware mode.
- `app.ts`: `createEditorServer(config)`. Express routes, the `/ws` WebSocket and job broadcasts. It depends only on the interfaces in `services.ts` and `agents/types.ts`, so tests pass in fakes.
- `projectStore.ts`: the live project, undo/redo stacks, atomic save (temp file + rename) and change subscribers.
- `sceneLibrary.ts`: scene files, `manifest.json` and the generated `scenes/index.ts`.
- `transcriptCache.ts`: one transcript per media file in `data/transcripts`.
- `chatService.ts`: one chat turn at a time. Keeps a session id per provider and broadcasts each agent event.
- `agents/`: `AgentProvider` interface, the Claude CLI adapter, its stream-json parser, and how to start the MCP server.
- `media/`: ffprobe probe, whisper.cpp transcriber, Remotion renderer.

## Decisions

- **The server fills scene defaults.** `add_scene_clip` without duration or props gets the scene's `defaultDuration` and `defaultProps` from the manifest. Pure operations cannot read the scene library.
- **The WebSocket uses `noServer` with its own upgrade routing.** With `server` + `path`, `ws` stops every other upgrade with an error, which breaks Vite's HMR socket on the same HTTP server.
- **The MCP launch uses an absolute tsx loader URL.** The Claude CLI runs in `data/`, where `--import tsx` does not resolve, and the agent then starts with no tools.
- **The Remotion bundle is cached by scene file mtimes.** Bundling takes seconds. Scenes are the only source that changes while the server runs.
