/** HTTP client for the editor server, used by the MCP tools. */
import type { Job, LibraryEntry, ProjectList, ProjectSummary, SceneMeta } from "../shared/messages";
import type { Project } from "../shared/project";

/** An error answer from the editor server; the message is meant for the agent. */
export class EditorApiError extends Error {}

export class EditorApi {
  constructor(
    private readonly baseUrl: string,
    /** Who the edits are made by, e.g. "agent". */
    private readonly actor: string,
  ) {}

  getProject(): Promise<Project> {
    return this.request("GET", "/api/project");
  }

  applyOperations(operations: unknown[], baseVersion?: number): Promise<Project> {
    return this.request("POST", "/api/project/operations", { operations, baseVersion });
  }

  listProjects(): Promise<ProjectList> {
    return this.request("GET", "/api/projects");
  }

  openProject(projectId: string): Promise<ProjectSummary> {
    return this.request("POST", `/api/projects/${encodeURIComponent(projectId)}/open`, {});
  }

  listMediaLibrary(): Promise<LibraryEntry[]> {
    return this.request("GET", "/api/media");
  }

  undo(): Promise<Project> {
    return this.request("POST", "/api/project/undo", {});
  }

  redo(): Promise<Project> {
    return this.request("POST", "/api/project/redo", {});
  }

  autoCaptions(clipId: string, maxWords?: number, trackId?: string): Promise<Project> {
    return this.request("POST", "/api/captions/auto", { clipId, maxWords, trackId });
  }

  listScenes(): Promise<SceneMeta[]> {
    return this.request("GET", "/api/scenes");
  }

  getScene(id: string): Promise<SceneMeta & { code: string }> {
    return this.request("GET", `/api/scenes/${encodeURIComponent(id)}`);
  }

  saveScene(scene: unknown): Promise<SceneMeta> {
    return this.request("POST", "/api/scenes", scene);
  }

  deleteScene(id: string): Promise<void> {
    return this.request("DELETE", `/api/scenes/${encodeURIComponent(id)}`);
  }

  startExport(): Promise<Job> {
    return this.request("POST", "/api/export", {});
  }

  async frame(timeSeconds: number): Promise<Buffer> {
    const response = await fetch(`${this.baseUrl}/api/frame?time=${timeSeconds}`);
    if (!response.ok) throw new EditorApiError(await errorText(response));
    return Buffer.from(await response.arrayBuffer());
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}${path}`, {
        method,
        headers: { "content-type": "application/json", "x-actor": this.actor },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (error) {
      throw new EditorApiError(
        `Can not reach the video editor at ${this.baseUrl}. Is it running (npm run dev)? ${(error as Error).message}`,
      );
    }
    if (!response.ok) throw new EditorApiError(await errorText(response));
    return (await response.json()) as T;
  }
}

async function errorText(response: Response): Promise<string> {
  const text = await response.text();
  try {
    return (JSON.parse(text) as { error?: string }).error ?? text;
  } catch {
    return text || `HTTP ${response.status}`;
  }
}
