/**
 * The global media library: every uploaded file, shared by all projects.
 * Counts how many projects use each file and deletes a file when its
 * counter goes to 0.
 */
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { z } from "zod";
import type { LibraryEntry } from "../shared/messages";
import { MediaAssetSchema, type MediaAsset } from "../shared/project";

export interface MediaLibraryOptions {
  /** JSON file that lists the library's media. */
  libraryFile: string;
  /** Folder that holds the media files. */
  mediaDir: string;
  /** Called after a file is deleted, e.g. to delete its cached transcript. */
  onDeleted?: (asset: MediaAsset) => Promise<void>;
}

export type LibraryListener = (entries: LibraryEntry[]) => void;

const LibraryFileSchema = z.object({ media: z.array(MediaAssetSchema) });

export class MediaLibrary {
  private readonly assets = new Map<string, MediaAsset>();
  /** Media ids each project uses. */
  private readonly usage = new Map<string, Set<string>>();
  private readonly listeners = new Set<LibraryListener>();
  /** Serialises disk work so it happens in order. */
  private diskQueue: Promise<void> = Promise.resolve();

  private constructor(private readonly options: MediaLibraryOptions) {}

  /** Loads the library file, or starts an empty library if there is none. */
  static async open(options: MediaLibraryOptions): Promise<MediaLibrary> {
    const library = new MediaLibrary(options);
    await mkdir(options.mediaDir, { recursive: true });
    try {
      const stored = LibraryFileSchema.parse(JSON.parse(await readFile(options.libraryFile, "utf8")));
      for (const asset of stored.media) library.assets.set(asset.id, asset);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    return library;
  }

  get(mediaId: string): MediaAsset | undefined {
    return this.assets.get(mediaId);
  }

  /** Every file with the number of projects that use it. */
  list(): LibraryEntry[] {
    return [...this.assets.values()].map((asset) => ({ ...asset, projectCount: this.useCount(asset.id) }));
  }

  subscribe(listener: LibraryListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Adds a file that is already in the media folder. No project uses it yet. */
  add(asset: MediaAsset): Promise<void> {
    if (this.assets.has(asset.id)) return this.diskQueue;
    this.assets.set(asset.id, asset);
    this.notify();
    return this.save();
  }

  /**
   * Sets the media ids one project uses. Files whose counter goes from 1 to 0
   * because of this are deleted.
   */
  setUsage(projectId: string, mediaIds: Iterable<string>): Promise<void> {
    const before = this.usage.get(projectId) ?? new Set<string>();
    const after = new Set([...mediaIds].filter((id) => this.assets.has(id)));
    if (sameSet(before, after)) return this.diskQueue;
    if (after.size === 0) this.usage.delete(projectId);
    else this.usage.set(projectId, after);
    const dropped = [...before].filter((id) => !after.has(id) && this.useCount(id) === 0);
    return this.deleteAssets(dropped);
  }

  /** Forgets a deleted project; its files lose one use each. */
  removeProject(projectId: string): Promise<void> {
    return this.setUsage(projectId, []);
  }

  /** Deletes a file no project uses, e.g. an upload that could not be added to a project. */
  deleteIfUnused(mediaId: string): Promise<void> {
    return this.deleteAssets(this.useCount(mediaId) === 0 ? [mediaId] : []);
  }

  /** Deletes every file no project uses. */
  deleteUnused(): Promise<void> {
    return this.deleteAssets([...this.assets.keys()].filter((id) => this.useCount(id) === 0));
  }

  /** Number of projects that use a file. */
  useCount(mediaId: string): number {
    let count = 0;
    for (const ids of this.usage.values()) if (ids.has(mediaId)) count += 1;
    return count;
  }

  private deleteAssets(mediaIds: string[]): Promise<void> {
    const removed = mediaIds.map((id) => this.assets.get(id)).filter((asset): asset is MediaAsset => asset !== undefined);
    for (const asset of removed) this.assets.delete(asset.id);
    this.notify();
    if (removed.length === 0) return this.diskQueue;
    void this.save();
    this.diskQueue = this.diskQueue.then(async () => {
      for (const asset of removed) {
        await rm(join(this.options.mediaDir, asset.file), { force: true });
        await this.options.onDeleted?.(asset);
      }
    });
    return this.diskQueue;
  }

  private notify(): void {
    const entries = this.list();
    for (const listener of this.listeners) listener(entries);
  }

  /** Writes the library file through a temp file, so a crash never leaves half a file. */
  private save(): Promise<void> {
    const snapshot = JSON.stringify({ media: [...this.assets.values()] }, null, 2);
    const file = this.options.libraryFile;
    this.diskQueue = this.diskQueue.then(async () => {
      await mkdir(dirname(file), { recursive: true });
      const temp = `${file}.${process.pid}.tmp`;
      await writeFile(temp, snapshot);
      await rename(temp, file);
    });
    return this.diskQueue;
  }
}

function sameSet(a: Set<string>, b: Set<string>): boolean {
  return a.size === b.size && [...a].every((id) => b.has(id));
}
