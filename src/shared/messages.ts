/** Messages the server pushes to live web clients over the WebSocket. */
import type { Project } from "./project";

export interface SceneMeta {
  id: string;
  name: string;
  description: string;
  defaultDuration: number;
  defaultProps: Record<string, unknown>;
}

export interface ProjectChangeInfo {
  actor: string;
  version: number;
  summary: string;
}

export type JobKind = "export" | "transcribe";
export type JobStatus = "running" | "done" | "error";

export interface Job {
  id: string;
  kind: JobKind;
  status: JobStatus;
  /** 0 to 1. */
  progress: number;
  message?: string;
  /** Download path when an export is done. */
  url?: string;
}

/** One step of an agent's reply, the same for every agent provider. */
export type AgentEvent =
  | { kind: "text"; text: string }
  | { kind: "tool_call"; id: string; name: string; input: unknown }
  | { kind: "tool_result"; id: string; isError: boolean; text: string }
  | { kind: "done"; sessionId?: string; error?: string };

export interface ChatEntry {
  /** One id per user message and its reply. */
  turnId: string;
  event: AgentEvent;
}

export type ServerMessage =
  | { type: "project"; project: Project; change: ProjectChangeInfo | null }
  | { type: "scenes"; scenes: SceneMeta[] }
  | { type: "job"; job: Job }
  | { type: "chat"; turnId: string; providerId: string; event: AgentEvent }
  | { type: "chat_user"; turnId: string; providerId: string; text: string };
