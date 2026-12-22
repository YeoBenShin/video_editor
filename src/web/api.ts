/** HTTP calls from the web UI to the editor server. Edits are made as the "human" actor. */
import type { Job, ProjectList, ProjectSummary } from "../shared/messages";
import type { MediaAsset, Project } from "../shared/project";

export class ApiError extends Error {}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(path, {
    method,
    headers: { "content-type": "application/json", "x-actor": "human" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError((data as { error?: string }).error ?? `HTTP ${response.status}`);
  return data as T;
}

export const api = {
  applyOperations: (operations: unknown[]) => request<Project>("POST", "/api/project/operations", { operations }),
  undo: () => request<Project>("POST", "/api/project/undo", {}),
  redo: () => request<Project>("POST", "/api/project/redo", {}),
  createProject: (name?: string) => request<ProjectSummary>("POST", "/api/projects", { name }),
  openProject: (id: string) => request<ProjectSummary>("POST", `/api/projects/${encodeURIComponent(id)}/open`, {}),
  renameProject: (id: string, name: string) =>
    request<ProjectSummary>("PATCH", `/api/projects/${encodeURIComponent(id)}`, { name }),
  deleteProject: (id: string) => request<ProjectList>("DELETE", `/api/projects/${encodeURIComponent(id)}`),
  autoCaptions: (clipId: string) => request<Project>("POST", "/api/captions/auto", { clipId }),
  startExport: () => request<Job>("POST", "/api/export", {}),
  listAgents: () => request<{ providers: { id: string; displayName: string }[]; busy: boolean }>("GET", "/api/agents"),
  sendChat: (providerId: string, text: string) => request<{ turnId: string }>("POST", "/api/chat", { providerId, text }),
  cancelChat: () => request<{ ok: boolean }>("POST", "/api/chat/cancel", {}),
  resetChat: () => request<{ ok: boolean }>("POST", "/api/chat/reset", {}),
  async uploadMedia(file: File): Promise<MediaAsset> {
    const form = new FormData();
    form.append("file", file);
    const response = await fetch("/api/media", { method: "POST", body: form, headers: { "x-actor": "human" } });
    const data = await response.json();
    if (!response.ok) throw new ApiError(data.error ?? `HTTP ${response.status}`);
    return data as MediaAsset;
  },
};
