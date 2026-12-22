/**
 * Holds the live project state, applies edits, keeps undo/redo history,
 * saves every change to disk, and tells subscribers about each change.
 */
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { applyOperations, OperationError } from "../shared/operations";
import { createEmptyProject, ProjectSchema, type Project } from "../shared/project";

/** Who made a change, e.g. "human" or "agent". */
export type Actor = string;

export interface ProjectChange {
  project: Project;
  actor: Actor;
  /** Short text that says what changed. */
  summary: string;
}

export type ChangeListener = (change: ProjectChange) => void;

export interface ApplyChangeOptions {
  /** If given, the change is refused unless the project is still at this version. */
  baseVersion?: number;
}

/** Thrown when a change was based on an older version of the project. */
export class VersionConflictError extends OperationError {
  constructor(baseVersion: number, currentVersion: number) {
    super(
      `The project changed: your change is based on version ${baseVersion}, but it is now at version ${currentVersion}. ` +
        `Read the project again and retry.`,
    );
    this.name = "VersionConflictError";
  }
}

const HISTORY_LIMIT = 200;

export class ProjectStore {
  private project: Project;
  private readonly undoStack: Project[] = [];
  private readonly redoStack: Project[] = [];
  private readonly listeners = new Set<ChangeListener>();
  /** Serialises writes so changes reach the disk in order. */
  private writeQueue: Promise<void> = Promise.resolve();

  private constructor(
    private readonly filePath: string,
    initial: Project,
  ) {
    this.project = initial;
  }

  /** Loads the project file, or makes an empty project if there is none. */
  static async open(filePath: string, projectId: string, name?: string): Promise<ProjectStore> {
    let initial: Project;
    try {
      initial = ProjectSchema.parse(JSON.parse(await readFile(filePath, "utf8")));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      initial = createEmptyProject(projectId, name);
    }
    const store = new ProjectStore(filePath, initial);
    await store.persist();
    return store;
  }

  get(): Project {
    return this.project;
  }

  /** Media ids the project holds now or in its undo / redo history. */
  referencedMediaIds(): Set<string> {
    const ids = new Set<string>();
    for (const state of [this.project, ...this.undoStack, ...this.redoStack]) {
      for (const media of state.media) ids.add(media.id);
    }
    return ids;
  }

  /** Resolves when every change so far is on disk. */
  whenSaved(): Promise<void> {
    return this.writeQueue;
  }

  subscribe(listener: ChangeListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Applies a batch of operations atomically. Throws OperationError if any is invalid. */
  async apply(operations: unknown[], actor: Actor, options: ApplyChangeOptions = {}): Promise<Project> {
    if (options.baseVersion !== undefined && options.baseVersion !== this.project.version) {
      throw new VersionConflictError(options.baseVersion, this.project.version);
    }
    const next = applyOperations(this.project, operations, { newId: () => randomUUID().slice(0, 8) });
    this.pushHistory(this.undoStack, this.project);
    this.redoStack.length = 0;
    await this.commit(next, actor, describeOperations(operations));
    return next;
  }

  async undo(actor: Actor): Promise<Project> {
    const previous = this.undoStack.pop();
    if (!previous) throw new OperationError("Nothing to undo.");
    this.pushHistory(this.redoStack, this.project);
    await this.commit({ ...previous, version: this.project.version + 1 }, actor, "undo");
    return this.project;
  }

  async redo(actor: Actor): Promise<Project> {
    const next = this.redoStack.pop();
    if (!next) throw new OperationError("Nothing to redo.");
    this.pushHistory(this.undoStack, this.project);
    await this.commit({ ...next, version: this.project.version + 1 }, actor, "redo");
    return this.project;
  }

  private pushHistory(stack: Project[], project: Project): void {
    stack.push(project);
    if (stack.length > HISTORY_LIMIT) stack.shift();
  }

  private async commit(project: Project, actor: Actor, summary: string): Promise<void> {
    this.project = project;
    await this.persist();
    for (const listener of this.listeners) listener({ project, actor, summary });
  }

  /** Writes the current state to disk through a temp file, so a crash never leaves half a file. */
  private persist(): Promise<void> {
    const snapshot = JSON.stringify(this.project, null, 2);
    this.writeQueue = this.writeQueue.then(async () => {
      await mkdir(dirname(this.filePath), { recursive: true });
      const temp = `${this.filePath}.${process.pid}.tmp`;
      await writeFile(temp, snapshot);
      await rename(temp, this.filePath);
    });
    return this.writeQueue;
  }
}

function describeOperations(operations: unknown[]): string {
  const types = operations.map((op) => (op as { type?: unknown })?.type ?? "unknown");
  return types.join(", ");
}
