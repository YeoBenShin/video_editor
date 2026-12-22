import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import { createEditorServer, type EditorServer } from "../src/server/app";
import type { AgentProvider } from "../src/server/agents/types";
import type { MediaProbe, Transcriber, VideoRenderer } from "../src/server/services";
import type { ServerMessage } from "../src/shared/messages";

const fakeProbe: MediaProbe = {
  probe: async () => ({ duration: 30, width: 1280, height: 720, hasVideo: true, hasAudio: true }),
};

const fakeTranscriber: Transcriber = {
  transcribe: async () => [
    { text: "Hello", start: 1, end: 1.4 },
    { text: "world.", start: 1.4, end: 2 },
    { text: "Outside", start: 25, end: 26 },
  ],
};

const fakeRenderer: VideoRenderer = {
  renderVideo: async (_project, outputPath, onProgress) => {
    onProgress(0.5);
    await writeFile(outputPath, "fake mp4");
  },
  renderStill: async (_project, _time, outputPath) => {
    await writeFile(outputPath, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  },
};

let server: EditorServer | undefined;

/** A fake agent: it adds a caption with the user's text, then ends with a session id. */
function fakeAgent(store: () => EditorServer["store"]): AgentProvider & { sessions: (string | undefined)[] } {
  const sessions: (string | undefined)[] = [];
  return {
    id: "fake",
    displayName: "Fake agent",
    sessions,
    run: async (request, onEvent) => {
      sessions.push(request.sessionId);
      onEvent({ kind: "tool_call", id: "t1", name: "add_text_clip", input: {} });
      await store().apply([{ type: "add_text_clip", text: request.prompt, timelineStart: sessions.length * 5, duration: 1 }], "agent:fake");
      onEvent({ kind: "tool_result", id: "t1", isError: false, text: "Done." });
      onEvent({ kind: "text", text: "Added it." });
      onEvent({ kind: "done", sessionId: "session-1" });
    },
  };
}

async function startServer(options: { agents?: AgentProvider[]; transcriber?: Transcriber } = {}) {
  const root = await mkdtemp(join(tmpdir(), "editor-"));
  server = await createEditorServer({
    dataDir: join(root, "data"),
    scenesDir: join(root, "scenes"),
    port: 0,
    probe: fakeProbe,
    transcriber: options.transcriber ?? fakeTranscriber,
    renderer: fakeRenderer,
    agents: options.agents ?? [],
  });
  return { url: server.url, root };
}

afterEach(async () => {
  await server?.close();
  server = undefined;
});

async function postJson(url: string, body: unknown) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

/** Opens a live connection and collects every message the server sends. */
async function listen(url: string) {
  const messages: ServerMessage[] = [];
  const socket = new WebSocket(url.replace("http", "ws") + "/ws");
  socket.on("message", (data) => messages.push(JSON.parse(String(data))));
  await new Promise((resolve) => socket.once("open", resolve));
  const waitFor = async (predicate: (message: ServerMessage) => boolean) => {
    for (let i = 0; i < 100; i++) {
      const found = messages.find(predicate);
      if (found) return found;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error(`message not received; got ${JSON.stringify(messages.map((m) => m.type))}`);
  };
  return { messages, waitFor, close: () => socket.close() };
}

async function uploadMedia(url: string) {
  const form = new FormData();
  form.append("file", new Blob(["not really a video"]), "kubernetes_demo.mp4");
  const response = await fetch(`${url}/api/media`, { method: "POST", body: form });
  return { status: response.status, body: await response.json() };
}

describe("project API", () => {
  it("serves the project and sends the current state to a new live client", async () => {
    const { url } = await startServer();
    const project = await (await fetch(`${url}/api/project`)).json();
    expect(project.version).toBe(0);
    const live = await listen(url);
    await live.waitFor((m) => m.type === "project" && m.project.version === 0);
    live.close();
  });

  it("applies operations and pushes the new version, with who made it, to live clients", async () => {
    const { url } = await startServer();
    const live = await listen(url);
    const result = await postJson(`${url}/api/project/operations`, {
      actor: "agent",
      operations: [{ type: "add_text_clip", text: "Hi", timelineStart: 0, duration: 2 }],
    });
    expect(result.status).toBe(200);
    expect(result.body.version).toBe(1);
    const message = await live.waitFor((m) => m.type === "project" && m.project.version === 1);
    expect(message).toMatchObject({ change: { actor: "agent", version: 1 } });
    live.close();
  });

  it("answers 400 with a readable error for a bad operation", async () => {
    const { url } = await startServer();
    const result = await postJson(`${url}/api/project/operations`, {
      operations: [{ type: "delete_clip", clipId: "missing" }],
    });
    expect(result.status).toBe(400);
    expect(result.body.error).toMatch(/missing/);
  });

  it("answers 400 for a body that is not JSON", async () => {
    const { url } = await startServer();
    const response = await fetch(`${url}/api/project/operations`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "notjson",
    });
    expect(response.status).toBe(400);
  });

  it("answers 409 when the base version is stale", async () => {
    const { url } = await startServer();
    await postJson(`${url}/api/project/operations`, {
      operations: [{ type: "add_text_clip", text: "Hi", timelineStart: 0, duration: 2 }],
    });
    const result = await postJson(`${url}/api/project/operations`, {
      baseVersion: 0,
      operations: [{ type: "add_text_clip", text: "Late", timelineStart: 5, duration: 2 }],
    });
    expect(result.status).toBe(409);
  });

  it("undoes and redoes", async () => {
    const { url } = await startServer();
    await postJson(`${url}/api/project/operations`, {
      operations: [{ type: "add_text_clip", text: "Hi", timelineStart: 0, duration: 2 }],
    });
    const undone = await postJson(`${url}/api/project/undo`, {});
    expect(undone.body.tracks.flatMap((t: { clips: unknown[] }) => t.clips)).toHaveLength(0);
    const redone = await postJson(`${url}/api/project/redo`, {});
    expect(redone.body.tracks.flatMap((t: { clips: unknown[] }) => t.clips)).toHaveLength(1);
  });
});

describe("media", () => {
  it("uploads a file, probes it, adds it to the project and serves it", async () => {
    const { url } = await startServer();
    const upload = await uploadMedia(url);
    expect(upload.status).toBe(200);
    expect(upload.body).toMatchObject({ fileName: "kubernetes_demo.mp4", duration: 30, hasVideo: true });
    const project = await (await fetch(`${url}/api/project`)).json();
    expect(project.media).toHaveLength(1);
    const served = await fetch(`${url}/media/${upload.body.file}`);
    expect(await served.text()).toBe("not really a video");
  });
});

describe("media errors", () => {
  it("answers 400 for an upload in the wrong form field", async () => {
    const { url } = await startServer();
    const form = new FormData();
    form.append("media", new Blob(["x"]), "x.mp4");
    const response = await fetch(`${url}/api/media`, { method: "POST", body: form });
    expect(response.status).toBe(400);
  });
});

describe("auto captions", () => {
  it("refuses a clip with no speech and keeps the captions it has", async () => {
    const { url } = await startServer({ transcriber: { transcribe: async () => [] } });
    const media = (await uploadMedia(url)).body;
    await postJson(`${url}/api/project/operations`, {
      operations: [
        { type: "add_video_clip", mediaId: media.id, sourceStart: 0, sourceEnd: 10, id: "clip_a" },
        { type: "add_text_clip", text: "keep me", timelineStart: 1, duration: 2 },
      ],
    });
    const result = await postJson(`${url}/api/captions/auto`, { clipId: "clip_a" });
    expect(result.status).toBe(400);
    expect(result.body.error).toMatch(/no speech/i);
    const project = await (await fetch(`${url}/api/project`)).json();
    expect(project.tracks.find((t: { type: string }) => t.type === "text").clips).toHaveLength(1);
  });

  it("transcribes a clip and puts captions for the words it plays on the caption track", async () => {
    const { url } = await startServer();
    const media = (await uploadMedia(url)).body;
    await postJson(`${url}/api/project/operations`, {
      operations: [
        { type: "add_video_clip", mediaId: media.id, sourceStart: 0, sourceEnd: 10, timelineStart: 3, id: "clip_a" },
      ],
    });
    const result = await postJson(`${url}/api/captions/auto`, { clipId: "clip_a" });
    expect(result.status).toBe(200);
    const captions = result.body.tracks
      .find((t: { type: string }) => t.type === "text")
      .clips.map((c: { text: string; timelineStart: number }) => [c.text, c.timelineStart]);
    expect(captions).toEqual([["Hello world.", 4]]);
  });
});

describe("scenes", () => {
  const titleScene = {
    id: "big-title",
    name: "Big title",
    description: "A big centred title",
    defaultDuration: 3,
    defaultProps: { title: "Hello" },
    code: `import { AbsoluteFill } from "remotion";
export default function BigTitle({ title }: { title: string }) {
  return <AbsoluteFill style={{ justifyContent: "center", alignItems: "center" }}><h1>{title}</h1></AbsoluteFill>;
}`,
  };

  it("saves a scene as a TSX file, lists it and registers it for the composition", async () => {
    const { url, root } = await startServer();
    const live = await listen(url);
    const saved = await postJson(`${url}/api/scenes`, titleScene);
    expect(saved.status).toBe(200);
    expect(await readFile(join(root, "scenes", "big-title.tsx"), "utf8")).toContain("BigTitle");
    expect(await readFile(join(root, "scenes", "index.ts"), "utf8")).toContain('"big-title"');
    const list = await (await fetch(`${url}/api/scenes`)).json();
    expect(list.map((s: { id: string }) => s.id)).toContain("big-title");
    const one = await (await fetch(`${url}/api/scenes/big-title`)).json();
    expect(one.code).toContain("BigTitle");
    await live.waitFor((m) => m.type === "scenes" && m.scenes.some((s) => s.id === "big-title"));
    live.close();
  });

  it("fills a scene clip's duration and props from the scene defaults", async () => {
    const { url } = await startServer();
    await postJson(`${url}/api/scenes`, titleScene);
    const result = await postJson(`${url}/api/project/operations`, {
      operations: [{ type: "add_scene_clip", sceneId: "big-title", props: { extra: 1 }, id: "s1" }],
    });
    expect(result.status).toBe(200);
    const clip = result.body.tracks.flatMap((t: { clips: unknown[] }) => t.clips)[0];
    expect(clip).toMatchObject({ duration: 3, props: { title: "Hello", extra: 1 } });
  });

  it("refuses scene code that does not compile and keeps no file", async () => {
    const { url, root } = await startServer();
    const result = await postJson(`${url}/api/scenes`, { ...titleScene, id: "broken", code: "export default function (" });
    expect(result.status).toBe(400);
    await expect(readFile(join(root, "scenes", "broken.tsx"), "utf8")).rejects.toThrow();
  });

  it("refuses scene code with no default export", async () => {
    const { url } = await startServer();
    const result = await postJson(`${url}/api/scenes`, { ...titleScene, id: "nodefault", code: "export const A = 1;" });
    expect(result.status).toBe(400);
    expect(result.body.error).toMatch(/default export/);
  });

  it("refuses a scene id that is not a simple slug", async () => {
    const { url } = await startServer();
    const result = await postJson(`${url}/api/scenes`, { ...titleScene, id: "../evil" });
    expect(result.status).toBe(400);
  });
});

describe("in-app chat", () => {
  it("runs a turn through a plugged-in provider, pushes its events and continues its session", async () => {
    const agent = fakeAgent(() => server!.store);
    const { url } = await startServer({ agents: [agent] });
    const live = await listen(url);
    const providers = await (await fetch(`${url}/api/agents`)).json();
    expect(providers.providers).toEqual([{ id: "fake", displayName: "Fake agent" }]);

    const first = await postJson(`${url}/api/chat`, { providerId: "fake", text: "first" });
    expect(first.status).toBe(202);
    await live.waitFor((m) => m.type === "chat" && m.turnId === first.body.turnId && m.event.kind === "done");
    await live.waitFor((m) => m.type === "project" && m.change?.actor === "agent:fake");

    const second = await postJson(`${url}/api/chat`, { providerId: "fake", text: "second" });
    await live.waitFor((m) => m.type === "chat" && m.turnId === second.body.turnId && m.event.kind === "done");
    expect(agent.sessions).toEqual([undefined, "session-1"]);
    const history = await (await fetch(`${url}/api/chat`)).json();
    expect(history.filter((m: { type: string }) => m.type === "chat_user")).toHaveLength(2);
    live.close();
  });

  it("refuses an unknown provider", async () => {
    const { url } = await startServer();
    const result = await postJson(`${url}/api/chat`, { providerId: "nope", text: "hi" });
    expect(result.status).toBe(400);
  });
});

describe("export and preview frames", () => {
  it("renders the project to an MP4 and reports progress to live clients", async () => {
    const { url } = await startServer();
    const live = await listen(url);
    await postJson(`${url}/api/project/operations`, {
      operations: [{ type: "add_text_clip", text: "Hi", timelineStart: 0, duration: 2 }],
    });
    const started = await postJson(`${url}/api/export`, {});
    expect(started.status).toBe(202);
    const done = await live.waitFor((m) => m.type === "job" && m.job.kind === "export" && m.job.status === "done");
    if (done.type !== "job") throw new Error("unexpected");
    const file = await fetch(`${url}${done.job.url}`);
    expect(await file.text()).toBe("fake mp4");
    live.close();
  });

  it("renders a still frame of the edited project as PNG", async () => {
    const { url } = await startServer();
    const response = await fetch(`${url}/api/frame?time=1`);
    expect(response.headers.get("content-type")).toBe("image/png");
  });
});

async function send(url: string, method: string, body?: unknown) {
  const response = await fetch(url, {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

describe("projects", () => {
  it("lists projects, creates one, opens it, and pushes the switch to live clients", async () => {
    const { url } = await startServer();
    const initial = await (await fetch(`${url}/api/projects`)).json();
    expect(initial.projects).toHaveLength(1);
    const live = await listen(url);
    await live.waitFor((m) => m.type === "projects");

    const created = await postJson(`${url}/api/projects`, { name: "Second cut" });
    expect(created.status).toBe(200);
    expect(created.body).toMatchObject({ name: "Second cut" });
    const project = await (await fetch(`${url}/api/project`)).json();
    expect(project).toMatchObject({ id: created.body.id, name: "Second cut", version: 0 });
    await live.waitFor((m) => m.type === "project" && m.project.id === created.body.id && m.change === null);
    await live.waitFor((m) => m.type === "projects" && m.list.activeProjectId === created.body.id);

    const reopened = await postJson(`${url}/api/projects/${initial.activeProjectId}/open`, {});
    expect(reopened.status).toBe(200);
    expect((await (await fetch(`${url}/api/project`)).json()).id).toBe(initial.activeProjectId);
    live.close();
  });

  it("edits go to the open project only", async () => {
    const { url } = await startServer();
    const first = (await (await fetch(`${url}/api/projects`)).json()).activeProjectId;
    await postJson(`${url}/api/projects`, { name: "Other" });
    await postJson(`${url}/api/project/operations`, {
      operations: [{ type: "add_text_clip", text: "Only here", timelineStart: 0, duration: 2 }],
    });
    await postJson(`${url}/api/projects/${first}/open`, {});
    const project = await (await fetch(`${url}/api/project`)).json();
    expect(project.tracks.flatMap((t: { clips: unknown[] }) => t.clips)).toHaveLength(0);
  });

  it("renames and deletes projects, and answers 400 for an unknown or empty one", async () => {
    const { url } = await startServer();
    const first = (await (await fetch(`${url}/api/projects`)).json()).activeProjectId;
    const renamed = await send(`${url}/api/projects/${first}`, "PATCH", { name: "Renamed" });
    expect(renamed.status).toBe(200);
    expect(renamed.body.name).toBe("Renamed");
    expect((await send(`${url}/api/projects/${first}`, "PATCH", { name: " " })).status).toBe(400);
    expect((await postJson(`${url}/api/projects/nope/open`, {})).status).toBe(400);

    const deleted = await send(`${url}/api/projects/${first}`, "DELETE");
    expect(deleted.status).toBe(200);
    const list = await (await fetch(`${url}/api/projects`)).json();
    expect(list.projects.map((p: { id: string }) => p.id)).not.toContain(first);
    expect(list.projects).toHaveLength(1);
  });

  it("refuses to delete a scene that a project which is not open still uses", async () => {
    const { url } = await startServer();
    await postJson(`${url}/api/scenes`, {
      id: "s",
      name: "S",
      description: "",
      defaultDuration: 1,
      defaultProps: {},
      code: `export default function S() { return null; }`,
    });
    await postJson(`${url}/api/project/operations`, { operations: [{ type: "add_scene_clip", sceneId: "s" }] });
    await postJson(`${url}/api/projects`, { name: "Other" });
    const result = await send(`${url}/api/scenes/s`, "DELETE");
    expect(result.status).toBe(400);
  });
});

describe("media library", () => {
  it("shares one uploaded file between projects without a copy, and deletes it when no project uses it", async () => {
    const { url, root } = await startServer();
    const live = await listen(url);
    const media = (await uploadMedia(url)).body;
    const firstProject = (await (await fetch(`${url}/api/projects`)).json()).activeProjectId;
    let library = await (await fetch(`${url}/api/media`)).json();
    expect(library).toEqual([expect.objectContaining({ id: media.id, projectCount: 1 })]);

    const second = (await postJson(`${url}/api/projects`, { name: "Second" })).body;
    const added = await postJson(`${url}/api/project/operations`, { operations: [{ type: "add_media", mediaId: media.id }] });
    expect(added.status).toBe(200);
    expect(added.body.media).toEqual([media]);
    library = await (await fetch(`${url}/api/media`)).json();
    expect(library).toEqual([expect.objectContaining({ id: media.id, projectCount: 2 })]);
    await live.waitFor((m) => m.type === "library" && m.media[0]?.projectCount === 2);

    await send(`${url}/api/projects/${firstProject}`, "DELETE");
    expect((await fetch(`${url}/media/${media.file}`)).status).toBe(200);
    await send(`${url}/api/projects/${second.id}`, "DELETE");
    expect(await (await fetch(`${url}/api/media`)).json()).toEqual([]);
    await expect(readFile(join(root, "data", "media", media.file))).rejects.toThrow();
    live.close();
  });

  it("refuses to add media the library does not have", async () => {
    const { url } = await startServer();
    const result = await postJson(`${url}/api/project/operations`, { operations: [{ type: "add_media", mediaId: "media_nope" }] });
    expect(result.status).toBe(400);
    expect(result.body.error).toMatch(/media_nope/);
  });

  it("deletes the cached transcript with the file", async () => {
    const { url, root } = await startServer();
    const media = (await uploadMedia(url)).body;
    await postJson(`${url}/api/project/operations`, {
      operations: [{ type: "add_video_clip", mediaId: media.id, sourceStart: 0, sourceEnd: 10, id: "clip_a" }],
    });
    await postJson(`${url}/api/captions/auto`, { clipId: "clip_a" });
    const transcript = join(root, "data", "transcripts", `${media.id}.json`);
    await readFile(transcript);
    const project = (await (await fetch(`${url}/api/projects`)).json()).activeProjectId;
    await send(`${url}/api/projects/${project}`, "DELETE");
    await expect(readFile(transcript)).rejects.toThrow();
  });
});
