/** Turns the Claude CLI's `--output-format stream-json` lines into AgentEvents. */
import type { AgentEvent } from "../../shared/messages";

interface ContentBlock {
  type: string;
  text?: string;
  id?: string;
  name?: string;
  input?: unknown;
  tool_use_id?: string;
  is_error?: boolean;
  content?: string | ContentBlock[];
}

interface StreamLine {
  type?: string;
  subtype?: string;
  mcp_servers?: { name: string; status: string }[];
  session_id?: string;
  is_error?: boolean;
  result?: string;
  message?: { content?: ContentBlock[] };
}

/** MCP tools arrive as `mcp__<server>__<tool>`; the user only needs the tool name. */
function shortToolName(name: string): string {
  const match = /^mcp__[^_]+(?:_[^_]+)*?__(.+)$/.exec(name);
  return match ? match[1]! : name;
}

function resultText(content: ContentBlock["content"]): string {
  if (typeof content === "string") return content;
  return (content ?? []).map((block) => (block.type === "text" ? (block.text ?? "") : `[${block.type}]`)).join("\n");
}

export class ClaudeStreamParser {
  /** Returns the events in one output line; lines that are not JSON give none. */
  parseLine(line: string): AgentEvent[] {
    let parsed: StreamLine;
    try {
      parsed = JSON.parse(line) as StreamLine;
    } catch {
      return [];
    }
    switch (parsed.type) {
      case "system":
        return (parsed.mcp_servers ?? [])
          .filter((server) => server.status !== "connected")
          .map((server) => ({
            kind: "text",
            text: `Warning: the editor tools ("${server.name}") did not connect (${server.status}). The agent can not edit.`,
          }));
      case "assistant":
        return (parsed.message?.content ?? []).flatMap((block): AgentEvent[] => {
          if (block.type === "text" && block.text) return [{ kind: "text", text: block.text }];
          if (block.type === "tool_use") {
            return [{ kind: "tool_call", id: block.id ?? "", name: shortToolName(block.name ?? ""), input: block.input }];
          }
          return [];
        });
      case "user":
        return (parsed.message?.content ?? [])
          .filter((block) => block.type === "tool_result")
          .map((block) => ({
            kind: "tool_result",
            id: block.tool_use_id ?? "",
            isError: Boolean(block.is_error),
            text: resultText(block.content),
          }));
      case "result":
        return [
          parsed.is_error
            ? { kind: "done", sessionId: parsed.session_id, error: parsed.result || "The agent stopped with an error." }
            : { kind: "done", sessionId: parsed.session_id },
        ];
      default:
        return [];
    }
  }
}
