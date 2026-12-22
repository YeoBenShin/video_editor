# Architecture

## How it works

```
 Browser (src/web)                Editor server (src/server)                Agents
 ┌───────────────────┐  HTTP ops  ┌─────────────────────────────┐  HTTP ops  ┌──────────────────┐
 │ timeline, props,  │──────────▶│ ProjectStore                 │◀──────────│ MCP server       │◀── Claude Code /
 │ bin, chat         │            │  applyOperations (src/shared)│            │ (src/mcp, stdio) │    Desktop / any
 │ Remotion Player ◀─┼── WS push ─│  version++, undo, save, push │            └──────────────────┘    MCP client
 └───────────────────┘            │ SceneLibrary → scenes/*.tsx  │                     ▲
          ▲                       │ Whisper, Remotion renderer   │   spawns claude -p  │
          │ Vite HMR              │ ChatService → AgentProvider ─┼─────────────────────┘
          └── scenes/index.ts ────┘
```

1. **One open project state.** Each project is a file in `data/projects/`: name, media, tracks and clips, with a `version`. One `ProjectStore` per project changes it. `ProjectManager` holds all stores and which project is *open*. `/api/project` and every edit route act on the open project, for every browser and agent.
1. **Shared media library.** `MediaLibrary` lists every uploaded file (`data/library.json`, files in `data/media/`). A project's `media` list holds copies of library entries, not files. The manager tells the library which media ids each project uses after every change. A file's counter is the number of projects that use it. When it goes to 0, the library deletes the file and its transcript.
2. **One way to edit.** The browser and agents send batches of *operations* (`move_clip`, `trim_clip`, `set_color`, `add_scene_clip`, ...) to `POST /api/project/operations`. `applyOperations` in `src/shared` checks and applies a batch as one step. The version goes up by one, and the batch becomes one undo step.
3. **Live push.** After each change the server sends the new project, with who made it, to every browser over `/ws`. The preview, timeline and panels redraw. Clips the agent changed flash.
4. **Agents.** The MCP server (`src/mcp`) turns the operations into tools and calls the same HTTP API, so an agent edit is the same as a human edit. The in-app chat runs an `AgentProvider`. The Claude provider spawns `claude -p`, which starts the MCP server. An external MCP client starts the MCP server in the same way.
5. **Rendering.** `src/remotion/ProjectVideo` draws the project. The browser preview uses it in the Remotion Player. Export (`renderMedia`) and the agent's `preview_frame` (`renderStill`) use it in headless Chrome. Colour grading is one 4x5 colour matrix (`src/shared/colorMatrix`). The export applies it as an SVG `feColorMatrix` filter. The browser preview applies the same matrix with a WebGL canvas over the video, because Safari does not reliably apply SVG filters to video. A clip transform (position, scale, opacity) is plain CSS. So the preview and the export look the same in every browser.
6. **Scenes as code.** `save_scene` writes `scenes/<id>.tsx` after esbuild checks that it compiles, and writes `scenes/index.ts` again, which imports every scene. Vite hot-reloads it into the preview. The renderer bundles again when a scene file changes.
7. **Captions.** `POST /api/captions/auto` transcribes the clip's media with local whisper.cpp (cached per media file). It maps the words that the clip plays to timeline time and replaces the captions in the clip's time range.

## Decisions

### State and concurrency

- **Server-side operations, not state diffs.** Both sides send intent ("move clip X to 13 s"), not whole states. Two editors can then touch different clips without overwriting each other. No CRDT is needed for one human and one agent.
- **Batches are atomic and checked on the final state.** Overlap is checked after the whole batch. An agent can then reorder clips (move A out, move B in) in one step.
- **`baseVersion` is optional.** If it is given, a stale edit gets a 409 error. The agent tools offer it so an agent can refuse to act on a project it has not seen. The UI does not send it: drags name clips by id and are safe to apply on the newest state.
- **Undo is a new version.** Undo and redo add a version, so the version only goes up, and agents and clients never see time go backwards.
- **Clips on a track never overlap.** Layers are separate tracks. This keeps the timeline simple for humans and gives the agent clear error messages.

### Projects and media

- **One open project for all clients, not one per tab.** The human and the agent edit one shared state; a per-tab project would let the agent edit a project the human does not see. Opening a project switches every browser.
- **"Uses" includes undo and redo history.** Removing a file and then undoing must work. So a file stays while a project's history holds it. History is in memory, so it ends at restart or when the project is deleted.
- **Counters are derived, not stored.** The library keeps a set of media ids per project and counts. A stored number could drift after a crash between two writes. On start, every project's current media is counted again and unused files are deleted.
- **Only a drop to 0 deletes.** A new upload is in the library with 0 users until the add to the project lands. Only files whose counter falls from 1 to 0 in a change are deleted, so a recount of another project can not delete it. A failed add deletes the upload at once.
- **`add_media` takes a library id.** The server replaces it with the library's entry, so a client can not add a file that is not in the library.
- **All stores stay loaded.** Projects are small JSON files. Keeping each store keeps its undo history across switches and makes counting simple.

### Agents

- **MCP is the provider-neutral interface.** Any LLM that speaks MCP can edit. The in-app chat uses an `AgentProvider` interface. Claude CLI is the first adapter. Others (Codex, Gemini CLIs, API-based agents) are one new file each.
- **The Claude CLI, not the API.** It uses the user's subscription login, not an API key. The in-app agent runs with `--tools ""` and `--strict-mcp-config`, so it can only use the editor tools.
- **The MCP server calls HTTP, not the store.** One source of truth, one validation path, and the "agent" actor label on changes.
- **One tool per operation, made from the zod schemas.** A new operation becomes a tool by itself. `apply_operations` covers multi-step edits.
- **Agents are told scenes are overlays.** The same guidance is in three places: the Claude CLI system prompt (`src/server/agents/mcpLaunch.ts`), the MCP server instructions and the `save_scene` / `set_transform` tool descriptions (`src/mcp/tools.ts`). External MCP clients see only the last two.

### Rendering and UI

- **Vite always serves the UI (no production build).** Agent-written scenes must appear without a rebuild. A static build would fix the scene list at build time.
- **Seconds in the state, frames only in Remotion.** Seconds are easier for LLMs and humans. Frames depend on fps, which can change.
- **whisper.cpp 1.5.5 by default.** Later versions need cmake. 1.5.5 builds with `make`, which macOS has.
