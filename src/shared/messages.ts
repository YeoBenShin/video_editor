/** Messages the server pushes to live web clients over the WebSocket. */
import type { MediaAsset, Project } from "./project";

export interface SceneMeta {
  id: string;
  name: string;
  description: string;
  defaultDuration: number;
  defaultProps: Record<string, unknown>;
}

/** A file in the global media library and the number of projects that use it. */
export type LibraryEntry = MediaAsset & { projectCount: number };

/** One project in the project list. */
export interface ProjectSummary {
  id: string;
  name: string;
}

export interface ProjectList {
  /** The project every browser and agent edits. */
  activeProjectId: string;
  projects: ProjectSummary[];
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
  | { type: "projects"; list: ProjectList }
  | { type: "library"; media: LibraryEntry[] }
  | { type: "scenes"; scenes: SceneMeta[] }
  | { type: "job"; job: Job }
  | { type: "chat"; turnId: string; providerId: string; event: AgentEvent }
  | { type: "chat_user"; turnId: string; providerId: string; text: string };
