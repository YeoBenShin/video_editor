/**
 * Holds every project, one store each, and which project is open. Keeps the
 * media library's use counters in step with what each project holds.
 */
import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import type { ProjectList } from "../shared/messages";
import { OperationError } from "../shared/operations";
import { DEFAULT_PROJECT_NAME, ProjectSchema, type Project } from "../shared/project";
import type { MediaLibrary } from "./mediaLibrary";
import { ProjectStore, type Actor, type ProjectChange } from "./projectStore";

export interface ProjectManagerPaths {
  /** Folder with one `<project id>.json` per project. */
  projectsDir: string;
  /** JSON file that remembers the open project. */
  workspaceFile: string;
  /** The single project file of older versions. Moved into projectsDir on start. */
  legacyProjectFile: string;
}

export type ProjectManagerEvent =
  /** The open project changed. */
  | { type: "change"; change: ProjectChange }
  /** Another project was opened. */
  | { type: "switch"; project: Project }
  /** A project was added, renamed or deleted, or another one was opened. */
  | { type: "list"; list: ProjectList };

export type ProjectManagerListener = (event: ProjectManagerEvent) => void;

export class ProjectManager {
  private readonly stores = new Map<string, ProjectStore>();
  private readonly unsubscribes = new Map<string, () => void>();
  private readonly listeners = new Set<ProjectManagerListener>();
  private activeId = "";

  private constructor(
    private readonly paths: ProjectManagerPaths,
    private readonly library: MediaLibrary,
  ) {}

  /**
   * Loads every project, moves an old single project file in, adds media the
   * library does not list yet, and deletes library files no project uses.
   */
  static async open(paths: ProjectManagerPaths, library: MediaLibrary): Promise<ProjectManager> {
    const manager = new ProjectManager(paths, library);
    await mkdir(paths.projectsDir, { recursive: true });
    await manager.migrateLegacyProject();
    for (const file of await readdir(paths.projectsDir)) {
      if (!file.endsWith(".json")) continue;
      const store = await ProjectStore.open(join(paths.projectsDir, file), basename(file, ".json"));
      for (const media of store.get().media) await library.add(media);
      manager.track(store);
    }
    await library.deleteUnused();

    const remembered = await readActiveId(paths.workspaceFile);
    const first = manager.list().projects[0]?.id;
    if (remembered && manager.stores.has(remembered)) manager.activeId = remembered;
    else if (first) manager.activeId = first;
    else manager.activeId = (await manager.addStore(DEFAULT_PROJECT_NAME)).get().id;
    await manager.saveWorkspace();
    return manager;
  }

  /** The project every browser and agent edits. */
  active(): ProjectStore {
    return this.stores.get(this.activeId)!;
  }

  get(projectId: string): ProjectStore | undefined {
    return this.stores.get(projectId);
  }

  all(): ProjectStore[] {
    return [...this.stores.values()];
  }

  /** Projects sorted by name, and the open one. */
  list(): ProjectList {
    const projects = this.all()
      .map((store) => ({ id: store.get().id, name: store.get().name }))
      .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
    return { activeProjectId: this.activeId, projects };
  }

  subscribe(listener: ProjectManagerListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Makes an empty project and opens it. */
  async create(name: string = DEFAULT_PROJECT_NAME): Promise<ProjectStore> {
    const store = await this.addStore(name);
    await this.openProject(store.get().id);
    return store;
  }

  async openProject(projectId: string): Promise<void> {
    const store = this.require(projectId);
    this.activeId = projectId;
    await this.saveWorkspace();
    this.emit({ type: "switch", project: store.get() });
    this.emitList();
  }

  rename(projectId: string, name: string, actor: Actor): Promise<Project> {
    return this.require(projectId).apply([{ type: "rename_project", name }], actor);
  }

  /**
   * Deletes a project and its history. Its media files lose one use each.
   * If it was open, another project opens; if it was the last, a new one is made.
   */
  async delete(projectId: string): Promise<void> {
    const store = this.require(projectId);
    this.unsubscribes.get(projectId)?.();
    this.unsubscribes.delete(projectId);
    this.stores.delete(projectId);
    await store.whenSaved();
    await rm(this.projectFile(projectId), { force: true });
    await this.library.removeProject(projectId);

    if (projectId !== this.activeId) return this.emitList();
    const next = this.list().projects[0];
    if (next) await this.openProject(next.id);
    else await this.create();
  }

  private require(projectId: string): ProjectStore {
    const store = this.stores.get(projectId);
    if (!store) {
      const ids = this.list().projects.map((p) => `${p.id} (${p.name})`).join(", ");
      throw new OperationError(`No project "${projectId}". Projects: ${ids}.`);
    }
    return store;
  }

  private async addStore(name: string): Promise<ProjectStore> {
    const id = `proj_${randomUUID().slice(0, 8)}`;
    const store = await ProjectStore.open(this.projectFile(id), id, name);
    this.track(store);
    return store;
  }

  /** Follows a store's changes: updates the library counters and tells listeners. */
  private track(store: ProjectStore): void {
    const projectId = store.get().id;
    this.stores.set(projectId, store);
    void this.library.setUsage(projectId, store.referencedMediaIds());
    let name = store.get().name;
    const unsubscribe = store.subscribe((change) => {
      void this.library.setUsage(projectId, store.referencedMediaIds());
      if (projectId === this.activeId) this.emit({ type: "change", change });
      if (change.project.name !== name) {
        name = change.project.name;
        this.emitList();
      }
    });
    this.unsubscribes.set(projectId, unsubscribe);
  }

  private emit(event: ProjectManagerEvent): void {
    for (const listener of this.listeners) listener(event);
  }

  private emitList(): void {
    this.emit({ type: "list", list: this.list() });
  }

  private projectFile(projectId: string): string {
    return join(this.paths.projectsDir, `${projectId}.json`);
  }

  /** Moves the single project file of older versions into the projects folder. */
  private async migrateLegacyProject(): Promise<void> {
    let text: string;
    try {
      text = await readFile(this.paths.legacyProjectFile, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
      throw error;
    }
    const { id } = ProjectSchema.parse(JSON.parse(text));
    await rename(this.paths.legacyProjectFile, this.projectFile(id));
  }

  private async saveWorkspace(): Promise<void> {
    const file = this.paths.workspaceFile;
    await mkdir(dirname(file), { recursive: true });
    const temp = `${file}.${process.pid}.tmp`;
    await writeFile(temp, JSON.stringify({ activeProjectId: this.activeId }, null, 2));
    await rename(temp, file);
  }
}

async function readActiveId(workspaceFile: string): Promise<string | undefined> {
  try {
    const value = JSON.parse(await readFile(workspaceFile, "utf8")) as { activeProjectId?: unknown };
    return typeof value.activeProjectId === "string" ? value.activeProjectId : undefined;
  } catch {
    return undefined;
  }
}
