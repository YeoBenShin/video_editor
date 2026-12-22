# src/server

## How it works

- `main.ts`: builds the real services and starts the server with Vite in middleware mode.
- `app.ts`: `createEditorServer(config)`. Express routes, the `/ws` WebSocket and job broadcasts. It depends only on the interfaces in `services.ts` and `agents/types.ts`, so tests pass in fakes.
- `projectManager.ts`: loads every project in `data/projects/`, remembers the open one in `workspace.json`, creates, opens, renames and deletes projects, moves an old `data/project.json` in, and sends each store's referenced media ids to the library. Events: `change` (open project), `switch`, `list`.
- `projectStore.ts`: one project: undo/redo stacks, atomic save (temp file + rename), change subscribers, and `referencedMediaIds()` (current state plus history).
- `mediaLibrary.ts`: the global media library: entries in `library.json`, files in `data/media`, a set of used media ids per project, and the delete when a file's counter drops to 0.
- `sceneLibrary.ts`: scene files, `manifest.json` and the generated `scenes/index.ts`.
- `transcriptCache.ts`: one transcript per media file in `data/transcripts`. The library removes it with its file.
- `chatService.ts`: one chat turn at a time. Keeps a session id per provider and broadcasts each agent event.
- `agents/`: `AgentProvider` interface, the Claude CLI adapter, its stream-json parser, and how to start the MCP server.
- `media/`: ffprobe probe, whisper.cpp transcriber, Remotion renderer.

## Decisions

- **Routes read the open store on each request.** `active()` is called inside each handler, never kept, because the open project can change between requests.
- **The scene delete check covers all projects.** A scene used only in a project that is not open must not disappear from under it.

- **The server fills scene defaults.** `add_scene_clip` without duration or props gets the scene's `defaultDuration` and `defaultProps` from the manifest. Pure operations cannot read the scene library.
- **The WebSocket uses `noServer` with its own upgrade routing.** With `server` + `path`, `ws` stops every other upgrade with an error, which breaks Vite's HMR socket on the same HTTP server.
- **The MCP launch uses an absolute tsx loader URL.** The Claude CLI runs in `data/`, where `--import tsx` does not resolve, and the agent then starts with no tools.
- **The Remotion bundle is cached by scene file mtimes.** Bundling takes seconds. Scenes are the only source that changes while the server runs.
