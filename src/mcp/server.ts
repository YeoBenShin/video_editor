/** Builds the MCP server that exposes the editing tools over any MCP transport. */
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import type { EditorApi } from "./editorApi";
import { SERVER_INSTRUCTIONS, TOOLS } from "./tools";

export function createMcpServer(api: EditorApi): Server {
  const server = new Server(
    { name: "video-editor", version: "0.1.0" },
    { capabilities: { tools: {} }, instructions: SERVER_INSTRUCTIONS },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const tool = TOOLS.find((candidate) => candidate.name === request.params.name);
    if (!tool) return { isError: true, content: [{ type: "text", text: `No tool "${request.params.name}".` }] };
    try {
      return { content: await tool.run(request.params.arguments ?? {}, api) };
    } catch (error) {
      return { isError: true, content: [{ type: "text", text: (error as Error).message }] };
    }
  });

  return server;
}
