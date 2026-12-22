import { access, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { MediaLibrary } from "../src/server/mediaLibrary";
import { ProjectManager, type ProjectManagerEvent } from "../src/server/projectManager";
import { createEmptyProject, type MediaAsset } from "../src/shared/project";

function asset(id: string): MediaAsset {
  return { id, fileName: `${id}.mp4`, file: `${id}.mp4`, duration: 10, width: 640, height: 360, hasVideo: true, hasAudio: true };
}

async function exists(path: string): Promise<boolean> {
  return access(path).then(
    () => true,
    () => false,
  );
}

async function setup(prepare?: (dataDir: string) => Promise<void>) {
  const dataDir = await mkdtemp(join(tmpdir(), "projects-"));
  const mediaDir = join(dataDir, "media");
  await mkdir(mediaDir, { recursive: true });
  await prepare?.(dataDir);
  const paths = {
    projectsDir: join(dataDir, "projects"),
    workspaceFile: join(dataDir, "workspace.json"),
    legacyProjectFile: join(dataDir, "project.json"),
  };
  const open = async () => {
    const library = await MediaLibrary.open({ libraryFile: join(dataDir, "library.json"), mediaDir });
    const manager = await ProjectManager.open(paths, library);
    return { library, manager };
  };
  const { library, manager } = await open();
  const upload = async (id: string) => {
    await writeFile(join(mediaDir, `${id}.mp4`), "video");
    await library.add(asset(id));
  };
  const addMedia = (id: string) => manager.active().apply([{ type: "add_media", asset: asset(id) }], "human");
  return { dataDir, mediaDir, library, manager, upload, addMedia, reopen: open, paths };
}

describe("ProjectManager", () => {
  it("starts with one empty project and opens it", async () => {
    const { manager } = await setup();
    const list = manager.list();
    expect(list.projects).toHaveLength(1);
    expect(list.activeProjectId).toBe(list.projects[0]!.id);
    expect(manager.active().get().id).toBe(list.activeProjectId);
  });

  it("creates a project, opens it, and lists projects by name", async () => {
    const { manager } = await setup();
    const created = await manager.create("A trip");
    expect(manager.active()).toBe(created);
    expect(manager.list().projects.map((p) => p.name)).toEqual(["A trip", "Untitled project"]);
  });

  it("switches the open project and keeps each project's undo history", async () => {
    const { manager } = await setup();
    const first = manager.active().get().id;
    await manager.active().apply([{ type: "add_text_clip", text: "one", timelineStart: 0, duration: 1 }], "human");
    const second = await manager.create("Second");
    await manager.openProject(first);
    expect(manager.active().get().tracks.some((t) => t.clips.length === 1)).toBe(true);
    const undone = await manager.active().undo("human");
    expect(undone.tracks.every((t) => t.clips.length === 0)).toBe(true);
    expect(manager.get(second.get().id)).toBe(second);
  });

  it("remembers the open project after a restart", async () => {
    const { manager, reopen } = await setup();
    const created = await manager.create("Keep me open");
    const { manager: reopened } = await reopen();
    expect(reopened.list().activeProjectId).toBe(created.get().id);
    expect(reopened.active().get().name).toBe("Keep me open");
  });

  it("refuses to open a project that does not exist", async () => {
    const { manager } = await setup();
    await expect(manager.openProject("nope")).rejects.toThrow(/No project "nope"/);
  });

  it("renames any project, open or not", async () => {
    const { manager } = await setup();
    const first = manager.active().get().id;
    await manager.create("Second");
    await manager.rename(first, "Renamed", "human");
    expect(manager.list().projects.find((p) => p.id === first)?.name).toBe("Renamed");
  });

  it("shares one media file between projects and deletes it when no project uses it", async () => {
    const { manager, library, mediaDir, upload, addMedia } = await setup();
    const first = manager.active().get().id;
    await upload("m1");
    await addMedia("m1");
    await manager.create("Second");
    await addMedia("m1");
    expect(library.get("m1") && library.useCount("m1")).toBe(2);

    await manager.delete(first);
    expect(library.useCount("m1")).toBe(1);
    expect(await exists(join(mediaDir, "m1.mp4"))).toBe(true);

    await manager.active().apply([{ type: "remove_media", mediaId: "m1" }], "human");
    // Undo history still holds the file, so undo can bring it back.
    expect(library.useCount("m1")).toBe(1);
    await manager.active().undo("human");
    expect(manager.active().get().media.map((m) => m.id)).toEqual(["m1"]);

    await manager.delete(manager.active().get().id);
    expect(library.get("m1")).toBeUndefined();
    expect(await exists(join(mediaDir, "m1.mp4"))).toBe(false);
  });

  it("deleting the open project opens another; deleting the last one leaves a new empty project", async () => {
    const { manager, paths } = await setup();
    const first = manager.active().get().id;
    const second = (await manager.create("Second")).get().id;
    await manager.delete(second);
    expect(manager.list().activeProjectId).toBe(first);
    expect(await exists(join(paths.projectsDir, `${second}.json`))).toBe(false);

    await manager.delete(first);
    const list = manager.list();
    expect(list.projects).toHaveLength(1);
    expect(list.projects[0]!.id).not.toBe(first);
    expect(list.activeProjectId).toBe(list.projects[0]!.id);
  });

  it("drops the history of a deleted project, so its files are deleted", async () => {
    const { manager, library, upload, addMedia } = await setup();
    await upload("m1");
    await addMedia("m1");
    await manager.active().apply([{ type: "remove_media", mediaId: "m1" }], "human");
    await manager.delete(manager.active().get().id);
    expect(library.get("m1")).toBeUndefined();
  });

  it("moves an old single project file into the projects folder and its media into the library", async () => {
    const legacy = { ...createEmptyProject("default"), media: [asset("old")] };
    const { manager, library, paths } = await setup(async (dataDir) => {
      await writeFile(join(dataDir, "project.json"), JSON.stringify(legacy));
      await writeFile(join(dataDir, "media", "old.mp4"), "video");
    });
    expect(manager.active().get().id).toBe("default");
    expect(manager.active().get().media).toEqual([asset("old")]);
    expect(library.useCount("old")).toBe(1);
    expect(await exists(paths.legacyProjectFile)).toBe(false);
    expect(JSON.parse(await readFile(join(paths.projectsDir, "default.json"), "utf8")).id).toBe("default");
  });

  it("on start, deletes library files no project uses", async () => {
    const { library, upload, reopen } = await setup();
    await upload("orphan");
    expect(library.get("orphan")).toBeDefined();
    const { library: reopened } = await reopen();
    expect(reopened.get("orphan")).toBeUndefined();
  });

  it("tells subscribers about changes to the open project, switches, and list changes", async () => {
    const { manager } = await setup();
    const first = manager.active().get().id;
    const events: string[] = [];
    manager.subscribe((event: ProjectManagerEvent) => events.push(event.type));
    const second = await manager.create("Second");
    await manager.openProject(first);
    // An edit to a project that is not open is not pushed as the open project.
    await second.apply([{ type: "add_text_clip", text: "x", timelineStart: 0, duration: 1 }], "agent");
    await manager.active().apply([{ type: "add_text_clip", text: "y", timelineStart: 0, duration: 1 }], "agent");
    await manager.rename(first, "Renamed", "human");
    expect(events).toEqual(["switch", "list", "switch", "list", "change", "change", "list"]);
  });
});
