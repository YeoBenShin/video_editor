/**
 * The interface every LLM agent backend implements. A provider runs one user
 * message through its agent, which edits the project through the editor's
 * MCP tools, and reports each step as an AgentEvent.
 */
import type { AgentEvent } from "../../shared/messages";

export interface AgentRunRequest {
  prompt: string;
  /** Continue this earlier conversation, if the provider supports it. */
  sessionId?: string;
  signal: AbortSignal;
}

export interface AgentProvider {
  /** Stable id, e.g. "claude". */
  readonly id: string;
  readonly displayName: string;
  /** Runs one turn. Must end with exactly one "done" event, also on error or cancel. */
  run(request: AgentRunRequest, onEvent: (event: AgentEvent) => void): Promise<void>;
}
