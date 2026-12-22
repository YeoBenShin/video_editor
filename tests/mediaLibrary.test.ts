import { access, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { MediaLibrary } from "../src/server/mediaLibrary";
import type { MediaAsset } from "../src/shared/project";

function asset(id: string): MediaAsset {
  return { id, fileName: `${id}.mp4`, file: `${id}.mp4`, duration: 10, width: 640, height: 360, hasVideo: true, hasAudio: true };
}

async function exists(path: string): Promise<boolean> {
  return access(path).then(
    () => true,
    () => false,
  );
}

async function openLibrary() {
  const dir = await mkdtemp(join(tmpdir(), "library-"));
  const mediaDir = join(dir, "media");
  const libraryFile = join(dir, "library.json");
  const deleted: string[] = [];
  const library = await MediaLibrary.open({ libraryFile, mediaDir, onDeleted: async (removed) => void deleted.push(removed.id) });
  const addFile = async (id: string) => {
    await writeFile(join(mediaDir, `${id}.mp4`), "video");
    await library.add(asset(id));
  };
  return { library, mediaDir, libraryFile, deleted, addFile };
}

describe("MediaLibrary", () => {
  it("counts the projects that use each file", async () => {
    const { library, addFile } = await openLibrary();
    await addFile("m1");
    await library.setUsage("p1", ["m1"]);
    await library.setUsage("p2", ["m1"]);
    expect(library.list()).toEqual([{ ...asset("m1"), projectCount: 2 }]);
  });

  it("deletes the file and its entry when the counter goes to 0", async () => {
    const { library, mediaDir, libraryFile, deleted, addFile } = await openLibrary();
    await addFile("m1");
    await library.setUsage("p1", ["m1"]);
    await library.setUsage("p2", ["m1"]);

    await library.setUsage("p1", []);
    expect(await exists(join(mediaDir, "m1.mp4"))).toBe(true);
    expect(library.get("m1")).toBeDefined();

    await library.setUsage("p2", []);
    expect(await exists(join(mediaDir, "m1.mp4"))).toBe(false);
    expect(library.get("m1")).toBeUndefined();
    expect(deleted).toEqual(["m1"]);
    expect(JSON.parse(await readFile(libraryFile, "utf8"))).toEqual({ media: [] });
  });

  it("keeps a new upload that no project uses yet, until a project drops it", async () => {
    const { library, mediaDir, addFile } = await openLibrary();
    await addFile("fresh");
    await addFile("other");
    await library.setUsage("p1", ["other"]);
    await library.setUsage("p1", []);
    expect(library.get("fresh")).toBeDefined();
    expect(await exists(join(mediaDir, "fresh.mp4"))).toBe(true);
    expect(library.get("other")).toBeUndefined();
  });

  it("removing a project lowers the counters of its files", async () => {
    const { library, addFile } = await openLibrary();
    await addFile("m1");
    await library.setUsage("p1", ["m1"]);
    await library.removeProject("p1");
    expect(library.get("m1")).toBeUndefined();
  });

  it("deleteUnused removes files no project uses, e.g. after a restart", async () => {
    const { library, mediaDir, addFile } = await openLibrary();
    await addFile("used");
    await addFile("orphan");
    await library.setUsage("p1", ["used"]);
    await library.deleteUnused();
    expect(library.list().map((entry) => entry.id)).toEqual(["used"]);
    expect(await exists(join(mediaDir, "orphan.mp4"))).toBe(false);
  });

  it("persists entries so a reopened library sees them", async () => {
    const { libraryFile, mediaDir, addFile } = await openLibrary();
    await addFile("m1");
    const reopened = await MediaLibrary.open({ libraryFile, mediaDir });
    expect(reopened.get("m1")).toEqual(asset("m1"));
  });

  it("ignores ids that are not in the library", async () => {
    const { library } = await openLibrary();
    await library.setUsage("p1", ["unknown"]);
    expect(library.list()).toEqual([]);
  });

  it("tells subscribers when the list or a counter changes", async () => {
    const { library, addFile } = await openLibrary();
    const seen: number[][] = [];
    library.subscribe((entries) => seen.push(entries.map((entry) => entry.projectCount)));
    await addFile("m1");
    await library.setUsage("p1", ["m1"]);
    await library.setUsage("p1", ["m1"]);
    await library.setUsage("p1", []);
    expect(seen).toEqual([[0], [1], []]);
  });
});
