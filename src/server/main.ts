/**
 * Starts the editor: API, live updates, the in-app agent, and the web UI
 * served by Vite, which hot-reloads scene files when they change.
 */
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ClaudeCliProvider } from "./agents/claudeCliProvider";
import { editorMcpLaunch } from "./agents/mcpLaunch";
import { createEditorServer } from "./app";
import { FfprobeMediaProbe } from "./media/ffprobe";
import { RemotionRenderer } from "./media/remotionRenderer";
import { WhisperTranscriber } from "./media/whisperTranscriber";
import type { WhisperModel } from "@remotion/install-whisper-cpp";

const root = resolve(fileURLToPath(import.meta.url), "../../..");
const port = Number(process.env.PORT ?? 5280);
const host = process.env.HOST ?? "127.0.0.1";
const editorUrl = `http://${host}:${port}`;
const dataDir = resolve(process.env.DATA_DIR ?? resolve(root, "data"));
const scenesDir = resolve(root, "scenes");

const server = await createEditorServer({
  dataDir,
  scenesDir,
  port,
  host,
  probe: new FfprobeMediaProbe(),
  transcriber: new WhisperTranscriber({
    dir: resolve(root, ".whisper"),
    model: (process.env.WHISPER_MODEL ?? "base.en") as WhisperModel,
    version: process.env.WHISPER_CPP_VERSION ?? "1.5.5",
  }),
  renderer: new RemotionRenderer({
    entryPoint: resolve(root, "src/remotion/index.ts"),
    scenesDir,
    editorUrl: () => editorUrl,
  }),
  agents: [
    new ClaudeCliProvider({
      mcp: editorMcpLaunch(editorUrl, "agent:claude"),
      command: process.env.CLAUDE_COMMAND ?? "claude",
      model: process.env.CLAUDE_MODEL,
      cwd: dataDir,
    }),
  ],
  setupFrontend: async (app, httpServer) => {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      configFile: resolve(root, "vite.config.ts"),
      server: { middlewareMode: true, ws: { server: httpServer } },
      appType: "spa",
    });
    app.use(vite.middlewares);
  },
});

console.log(`Video editor running at ${server.url}`);
console.log(`MCP server for other agents: EDITOR_URL=${server.url} npm run mcp`);
