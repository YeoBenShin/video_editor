/** How agent providers start the editor's MCP server, and what they tell the agent. */
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

export interface McpServerLaunch {
  command: string;
  args: string[];
  env: Record<string, string>;
}

const repoRoot = resolve(fileURLToPath(import.meta.url), "../../../..");

/** Starts `src/mcp/main.ts` with tsx, pointed at the given editor server. */
export function editorMcpLaunch(editorUrl: string, actor: string): McpServerLaunch {
  return {
    command: process.execPath,
    // tsx is given by absolute URL, so it loads from any working folder.
    args: ["--import", import.meta.resolve("tsx"), resolve(repoRoot, "src/mcp/main.ts")],
    env: { EDITOR_URL: editorUrl, EDITOR_ACTOR: actor, PATH: process.env.PATH ?? "" },
  };
}

export const AGENT_SYSTEM_PROMPT = [
  "You are the AI assistant inside a video editor. The user edits the same project in the editor while you work,",
  "and sees each of your changes at once. Edit only with the video-editor tools.",
  "Always call get_project first in a turn: the user may have changed things since your last look.",
  "Times are in seconds. Group edits that belong together in apply_operations.",
  "To make a new animated scene, write it with save_scene (a Remotion React component), then add_scene_clip.",
  "Scenes are overlays drawn on top of the video: give them a transparent background so the video shows through,",
  "unless the user asks for a full-screen card. Use set_transform to move, scale or fade a scene, text or video clip.",
  "Use preview_frame to check colour or layout when it matters. Reply briefly: say what you changed.",
].join(" ");
