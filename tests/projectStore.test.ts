import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ProjectStore, type ProjectChange } from "../src/server/projectStore";

async function openStore() {
  const dir = await mkdtemp(join(tmpdir(), "store-"));
  const file = join(dir, "project.json");
  return { file, store: await ProjectStore.open(file, "p1") };
}

const addCaption = (text: string, timelineStart = 0) => ({
  type: "add_text_clip",
  text,
  timelineStart,
  duration: 1,
});

describe("ProjectStore", () => {
  it("creates an empty project at version 0", async () => {
    const { store } = await openStore();
    expect(store.get()).toMatchObject({ id: "p1", version: 0 });
  });

  it("applies a batch, bumps the version and tells subscribers who changed it", async () => {
    const { store } = await openStore();
    const changes: ProjectChange[] = [];
    store.subscribe((change) => changes.push(change));
    await store.apply([addCaption("hello")], "human");
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ actor: "human", project: { version: 1 } });
    expect(changes[0]!.summary).toContain("add_text_clip");
  });

  it("persists every change so a reopened store sees it", async () => {
    const { store, file } = await openStore();
    await store.apply([addCaption("saved")], "agent");
    const reopened = await ProjectStore.open(file, "p1");
    expect(reopened.get().version).toBe(1);
    expect(JSON.parse(await readFile(file, "utf8")).tracks.some((t: { clips: unknown[] }) => t.clips.length === 1)).toBe(true);
  });

  it("undo goes back to the earlier state as a new version, and redo goes forward again", async () => {
    const { store } = await openStore();
    await store.apply([addCaption("one")], "human");
    await store.apply([addCaption("two", 5)], "agent");
    const undone = await store.undo("human");
    expect(undone.version).toBe(3);
    expect(captionTexts(undone)).toEqual(["one"]);
    const redone = await store.redo("human");
    expect(redone.version).toBe(4);
    expect(captionTexts(redone)).toEqual(["one", "two"]);
  });

  it("undoes a set_transform", async () => {
    const { store } = await openStore();
    await store.apply([{ ...addCaption("one"), id: "c" }], "human");
    await store.apply([{ type: "set_transform", clipId: "c", transform: { scale: 0.5, x: 100 } }], "agent");
    const transformOf = (project: ReturnType<ProjectStore["get"]>) =>
      project.tracks.flatMap((t) => t.clips).find((c) => c.id === "c");
    expect(transformOf(store.get())).toMatchObject({ transform: { scale: 0.5, x: 100 } });
    const undone = await store.undo("human");
    expect(transformOf(undone)).toMatchObject({ transform: { x: 0, y: 0, scale: 1, opacity: 1 } });
  });

  it("a new change after undo clears the redo history", async () => {
    const { store } = await openStore();
    await store.apply([addCaption("one")], "human");
    await store.undo("human");
    await store.apply([addCaption("other")], "human");
    await expect(store.redo("human")).rejects.toThrow(/redo/i);
  });

  it("rejects a stale base version so the agent does not overwrite edits it has not seen", async () => {
    const { store } = await openStore();
    await store.apply([addCaption("one")], "human");
    await expect(store.apply([addCaption("two", 5)], "agent", { baseVersion: 0 })).rejects.toThrow(/version 1/);
  });

  it("referencedMediaIds covers the current state and the undo and redo history", async () => {
    const { store } = await openStore();
    const media = (id: string) => ({ id, fileName: id, file: `${id}.mp4`, duration: 5, width: 1, height: 1, hasVideo: true, hasAudio: false });
    await store.apply([{ type: "add_media", asset: media("m1") }], "human");
    await store.apply([{ type: "add_media", asset: media("m2") }], "human");
    await store.apply([{ type: "remove_media", mediaId: "m1" }], "human");
    expect([...store.referencedMediaIds()].sort()).toEqual(["m1", "m2"]);
    await store.undo("human");
    await store.undo("human");
    expect(store.get().media.map((m) => m.id)).toEqual(["m1"]);
    expect([...store.referencedMediaIds()].sort()).toEqual(["m1", "m2"]);
  });

  it("makes a new project with the given name", async () => {
    const dir = await mkdtemp(join(tmpdir(), "store-"));
    const store = await ProjectStore.open(join(dir, "p.json"), "p9", "Trip to Japan");
    expect(store.get()).toMatchObject({ id: "p9", name: "Trip to Japan" });
  });

  it("keeps the state unchanged when an operation fails", async () => {
    const { store } = await openStore();
    await expect(store.apply([{ type: "delete_clip", clipId: "nope" }], "agent")).rejects.toThrow(/nope/);
    expect(store.get().version).toBe(0);
  });
});

function captionTexts(project: ReturnType<ProjectStore["get"]>): string[] {
  return project.tracks
    .flatMap((t) => t.clips)
    .map((c) => (c.kind === "text" ? c.text : ""))
    .filter(Boolean);
}
