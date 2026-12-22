import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, describe, expect, it } from "vitest";
import { createEditorServer, type EditorServer } from "../src/server/app";
import type { ProjectChange } from "../src/server/projectStore";
import { EditorApi } from "../src/mcp/editorApi";
import { createMcpServer } from "../src/mcp/server";

let editor: EditorServer | undefined;

afterEach(async () => {
  await editor?.close();
  editor = undefined;
});

async function connect() {
  const root = await mkdtemp(join(tmpdir(), "mcp-"));
  editor = await createEditorServer({
    dataDir: join(root, "data"),
    scenesDir: join(root, "scenes"),
    port: 0,
    probe: { probe: async () => ({ duration: 60, width: 1920, height: 1080, hasVideo: true, hasAudio: true }) },
    transcriber: { transcribe: async () => [{ text: "Hello.", start: 0.5, end: 1 }] },
    renderer: {
      renderVideo: async (_p, out) => writeFile(out, "mp4"),
      renderStill: async (_p, _t, out) => writeFile(out, Buffer.from([0x89, 0x50, 0x4e, 0x47])),
    },
    agents: [],
  });
  const changes: ProjectChange[] = [];
  editor.store.subscribe((change) => changes.push(change));
  const server = createMcpServer(new EditorApi(editor.url, "agent"));
  const client = new Client({ name: "test", version: "1.0.0" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const result = await client.callTool({ name, arguments: args });
    const content = result.content as { type: string; text?: string; mimeType?: string }[];
    return { isError: Boolean(result.isError), text: content.map((c) => c.text ?? "").join("\n"), content };
  };
  return { client, call, changes, editorUrl: editor.url };
}

async function addMedia(editorUrl: string) {
  const form = new FormData();
  form.append("file", new Blob(["video"]), "demo.mp4");
  return (await (await fetch(`${editorUrl}/api/media`, { method: "POST", body: form })).json()) as { id: string };
}

describe("MCP tools", () => {
  it("offers editing tools for trims, captions, colour and scenes", async () => {
    const { client } = await connect();
    const names = (await client.listTools()).tools.map((tool) => tool.name);
    for (const expected of [
      "get_project",
      "apply_operations",
      "move_clip",
      "trim_clip",
      "split_clip",
      "add_text_clip",
      "auto_captions",
      "set_color",
      "apply_color_preset",
      "set_transform",
      "save_scene",
      "add_scene_clip",
      "preview_frame",
      "undo",
    ]) {
      expect(names).toContain(expected);
    }
    expect(names).not.toContain("add_media");
  });

  it("reads the project with its version", async () => {
    const { call } = await connect();
    const result = await call("get_project");
    expect(JSON.parse(result.text)).toMatchObject({ version: 0, tracks: expect.any(Array) });
  });

  it("adds a caption as the agent and returns the new clip id", async () => {
    const { call, changes } = await connect();
    const result = await call("add_text_clip", { text: "Kubernetes scales", timelineStart: 1, duration: 4 });
    expect(result.isError).toBe(false);
    expect(result.text).toMatch(/version 1/);
    expect(result.text).toMatch(/clip_\w+/);
    expect(changes[0]).toMatchObject({ actor: "agent" });
  });

  it("moves the intro to the start and shortens it to 3 s in one atomic batch", async () => {
    const { call, changes, editorUrl } = await connect();
    const media = await addMedia(editorUrl);
    await call("apply_operations", {
      operations: [
        { type: "add_video_clip", mediaId: media.id, sourceStart: 20, sourceEnd: 30, id: "main" },
        { type: "add_video_clip", mediaId: media.id, sourceStart: 0, sourceEnd: 8, id: "intro" },
      ],
    });
    const result = await call("apply_operations", {
      operations: [
        { type: "move_clip", clipId: "main", timelineStart: 3 },
        { type: "move_clip", clipId: "intro", timelineStart: 0 },
        { type: "trim_clip", clipId: "intro", duration: 3 },
      ],
    });
    expect(result.isError).toBe(false);
    const project = JSON.parse((await call("get_project")).text);
    const intro = project.tracks[1].clips.find((c: { id: string }) => c.id === "intro");
    expect(intro).toMatchObject({ timelineStart: 0, sourceStart: 0, sourceEnd: 3 });
    expect(changes.at(-1)!.project.version).toBe(3);
  });

  it("returns a tool error the agent can read when an edit is invalid", async () => {
    const { call } = await connect();
    const result = await call("move_clip", { clipId: "ghost", timelineStart: 2 });
    expect(result.isError).toBe(true);
    expect(result.text).toMatch(/ghost/);
  });

  it("grades a clip with a preset", async () => {
    const { call, editorUrl } = await connect();
    const media = await addMedia(editorUrl);
    await call("add_video_clip", { mediaId: media.id, sourceEnd: 5, id: "a" });
    await call("apply_color_preset", { clipId: "a", preset: "warm" });
    const project = JSON.parse((await call("get_project")).text);
    expect(project.tracks[1].clips[0].color.temperature).toBeGreaterThan(0);
  });

  it("captions a clip from its speech", async () => {
    const { call, editorUrl } = await connect();
    const media = await addMedia(editorUrl);
    await call("add_video_clip", { mediaId: media.id, sourceEnd: 5, id: "a" });
    const result = await call("auto_captions", { clipId: "a" });
    expect(result.isError).toBe(false);
    expect(result.text).toMatch(/1 caption/);
  });

  it("writes a new Remotion scene and puts it on the timeline", async () => {
    const { call } = await connect();
    const saved = await call("save_scene", {
      id: "outro",
      name: "Outro",
      description: "Thanks for watching",
      defaultDuration: 2,
      defaultProps: { text: "Thanks!" },
      code: 'export default function Outro({ text }: { text: string }) { return <div style={{ color: "white" }}>{text}</div>; }',
    });
    expect(saved.isError).toBe(false);
    expect((await call("list_scenes")).text).toContain("outro");
    expect((await call("read_scene", { id: "outro" })).text).toContain("function Outro");
    const placed = await call("add_scene_clip", { sceneId: "outro", duration: 2 });
    expect(placed.isError).toBe(false);
  });

  it("refuses a scene clip for a scene that does not exist", async () => {
    const { call } = await connect();
    const placed = await call("add_scene_clip", { sceneId: "nope", duration: 2 });
    expect(placed.isError).toBe(true);
    expect(placed.text).toMatch(/nope/);
  });

  it("shows a rendered frame as an image", async () => {
    const { call } = await connect();
    const result = await call("preview_frame", { time: 0 });
    expect(result.content[0]).toMatchObject({ type: "image", mimeType: "image/png" });
  });

  it("undoes the last change", async () => {
    const { call } = await connect();
    await call("add_text_clip", { text: "oops", timelineStart: 0, duration: 1 });
    await call("undo");
    const project = JSON.parse((await call("get_project")).text);
    expect(project.tracks.flatMap((t: { clips: unknown[] }) => t.clips)).toHaveLength(0);
  });
});

describe("MCP project and library tools", () => {
  it("lists projects, opens one, and adds a library file to the open project", async () => {
    const { call, editorUrl } = await connect();
    const media = await addMedia(editorUrl);
    const firstId = (await (await fetch(`${editorUrl}/api/projects`)).json()).activeProjectId;
    await fetch(`${editorUrl}/api/projects`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Second" }),
    });

    const listed = await call("list_projects");
    expect(listed.text).toContain("Second");
    expect(listed.text).toContain(firstId);

    const library = await call("list_media_library");
    expect(library.text).toContain(media.id);
    expect(library.text).toContain('"projectCount": 1');

    const added = await call("add_media_from_library", { mediaId: media.id });
    expect(added.isError).toBe(false);
    expect((await call("get_project")).text).toContain(media.id);
    expect((await call("list_media_library")).text).toContain('"projectCount": 2');

    const missing = await call("add_media_from_library", { mediaId: "media_nope" });
    expect(missing.isError).toBe(true);

    const opened = await call("open_project", { projectId: firstId });
    expect(opened.isError).toBe(false);
    expect((await (await fetch(`${editorUrl}/api/project`)).json()).id).toBe(firstId);
  });
});
