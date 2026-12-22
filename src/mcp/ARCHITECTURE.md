# src/mcp

## How it works

- `main.ts`: stdio entry. `EDITOR_URL` selects the editor, `EDITOR_ACTOR` labels the changes.
- `server.ts`: MCP `Server` with list/call handlers. A tool error becomes `isError: true` with the server's message.
- `tools.ts`: the tool list. There is one tool per operation in `OperationSchema` (JSON schema made with `z.toJSONSchema`, without the `type` key), plus `get_project`, `list_projects`, `open_project`, `list_media_library`, `add_media_from_library`, `apply_operations`, undo/redo, `auto_captions`, scene tools, `preview_frame` (PNG image) and `export_video`. Edit tools answer with the new version and the ids of new clips.
- `editorApi.ts`: small HTTP client for the editor server.

## Decisions

- **Low-level `Server`, not `McpServer.registerTool`.** The tool schemas already exist as JSON schema made from zod 4. The low-level API takes them directly.
- **Tool descriptions say scenes are overlays.** `save_scene`, `set_transform` and the server instructions tell the agent to keep scene backgrounds transparent unless the user asks for a full-screen card, and to place, shrink or fade clips with `set_transform`. Without this, agents wrote full-frame opaque scenes that hid the video.
- **`add_media` is not a tool; `add_media_from_library` is.** Files come in through upload, with ffprobe on the server. The agent adds a library file by id; the server fills in its details.
