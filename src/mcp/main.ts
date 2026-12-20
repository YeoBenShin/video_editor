/**
 * Entry point of the MCP server over stdio. Any MCP client (Claude Code,
 * Claude Desktop, other agents) can start it to edit the running editor.
 * EDITOR_URL is the editor server address; EDITOR_ACTOR names who edits.
 */
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { EditorApi } from "./editorApi";
import { createMcpServer } from "./server";

const editorUrl = process.env.EDITOR_URL ?? "http://127.0.0.1:5280";
const actor = process.env.EDITOR_ACTOR ?? "agent";

await createMcpServer(new EditorApi(editorUrl, actor)).connect(new StdioServerTransport());
