/**
 * Agent provider that runs the Claude Code CLI in print mode on the user's
 * own Claude login (subscription). The agent gets only the editor's MCP tools.
 */
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import type { AgentEvent } from "../../shared/messages";
import { ClaudeStreamParser } from "./claudeStream";
import { AGENT_SYSTEM_PROMPT, type McpServerLaunch } from "./mcpLaunch";
import type { AgentProvider, AgentRunRequest } from "./types";

export interface ClaudeCliOptions {
  mcp: McpServerLaunch;
  /** Path or name of the claude executable. */
  command?: string;
  /** Model alias or name, e.g. "sonnet". Default: the CLI's default. */
  model?: string;
  /** Folder the CLI runs in. */
  cwd: string;
}

const MCP_SERVER_NAME = "video-editor";

export class ClaudeCliProvider implements AgentProvider {
  readonly id = "claude";
  readonly displayName = "Claude (subscription via Claude Code CLI)";

  constructor(private readonly options: ClaudeCliOptions) {}

  run(request: AgentRunRequest, onEvent: (event: AgentEvent) => void): Promise<void> {
    const child = spawn(this.options.command ?? "claude", this.args(request), {
      cwd: this.options.cwd,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const parser = new ClaudeStreamParser();
    let finished = false;
    let stderr = "";
    const finish = (event: Extract<AgentEvent, { kind: "done" }>) => {
      if (finished) return;
      finished = true;
      onEvent(event);
    };

    createInterface({ input: child.stdout }).on("line", (line) => {
      for (const event of parser.parseLine(line)) {
        if (event.kind === "done") finish(event);
        else onEvent(event);
      }
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr = (stderr + chunk.toString()).slice(-4000);
    });
    const abort = () => child.kill("SIGTERM");
    request.signal.addEventListener("abort", abort, { once: true });

    return new Promise((resolve) => {
      child.on("error", (error) => {
        finish({ kind: "done", error: `Can not start "${this.options.command ?? "claude"}": ${error.message}` });
      });
      child.on("close", (code) => {
        request.signal.removeEventListener("abort", abort);
        if (request.signal.aborted) finish({ kind: "done", error: "Stopped." });
        else if (code !== 0) finish({ kind: "done", error: stderr.trim() || `The Claude CLI ended with code ${code}.` });
        else finish({ kind: "done" });
        resolve();
      });
    });
  }

  private args(request: AgentRunRequest): string[] {
    const mcpConfig = {
      mcpServers: {
        [MCP_SERVER_NAME]: { command: this.options.mcp.command, args: this.options.mcp.args, env: this.options.mcp.env },
      },
    };
    const args = [
      "-p",
      request.prompt,
      "--output-format",
      "stream-json",
      "--verbose",
      "--mcp-config",
      JSON.stringify(mcpConfig),
      "--strict-mcp-config",
      "--tools",
      "",
      "--allowedTools",
      `mcp__${MCP_SERVER_NAME}`,
      "--permission-mode",
      "dontAsk",
      "--append-system-prompt",
      AGENT_SYSTEM_PROMPT,
    ];
    if (this.options.model) args.push("--model", this.options.model);
    if (request.sessionId) args.push("--resume", request.sessionId);
    return args;
  }
}
