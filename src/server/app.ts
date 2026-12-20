/**
 * The editor server: HTTP API for the project, media, captions, scenes,
 * export and chat, plus a WebSocket at /ws that pushes every change to live
 * clients.
 */
import { randomUUID } from "node:crypto";
import { mkdir, rm } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, join } from "node:path";
import express, { type ErrorRequestHandler, type Express, type Request } from "express";
import multer from "multer";
import { WebSocketServer, type WebSocket } from "ws";
import { wordsToCaptions, DEFAULT_GROUPING } from "../shared/captions";
import type { Job, ServerMessage } from "../shared/messages";
import { OperationError } from "../shared/operations";
import { findClip, type MediaAsset } from "../shared/project";
import type { AgentProvider } from "./agents/types";
import { ChatBusyError, ChatService } from "./chatService";
import { ProjectStore, VersionConflictError } from "./projectStore";
import { SceneLibrary } from "./sceneLibrary";
import type { MediaProbe, Transcriber, VideoRenderer } from "./services";
import { TranscriptCache } from "./transcriptCache";

export interface EditorServerConfig {
  dataDir: string;
  scenesDir: string;
  /** 0 picks a free port. */
  port: number;
  host?: string;
  probe: MediaProbe;
  transcriber: Transcriber;
  renderer: VideoRenderer;
  agents: AgentProvider[];
  /** Adds the web UI after the API routes, e.g. Vite in dev or static files. */
  setupFrontend?: (app: Express, httpServer: Server) => Promise<void>;
}

export interface EditorServer {
  url: string;
  store: ProjectStore;
  close(): Promise<void>;
}

const PROJECT_ID = "default";

export async function createEditorServer(config: EditorServerConfig): Promise<EditorServer> {
  const mediaDir = join(config.dataDir, "media");
  const exportsDir = join(config.dataDir, "exports");
  const framesDir = join(config.dataDir, "frames");
  await Promise.all([mediaDir, exportsDir, framesDir].map((dir) => mkdir(dir, { recursive: true })));

  const store = await ProjectStore.open(join(config.dataDir, "project.json"), PROJECT_ID);
  const scenes = new SceneLibrary(config.scenesDir);
  await scenes.init();
  const transcripts = new TranscriptCache(join(config.dataDir, "transcripts"), config.transcriber);

  const app = express();
  const httpServer = createServer(app);
  const sockets = new Set<WebSocket>();
  const broadcast = (message: ServerMessage) => {
    const data = JSON.stringify(message);
    for (const socket of sockets) socket.send(data);
  };
  const chat = new ChatService(config.agents, broadcast);
  const updateJob = (job: Job) => broadcast({ type: "job", job: { ...job } });

  store.subscribe(({ project, actor, summary }) =>
    broadcast({ type: "project", project, change: { actor, version: project.version, summary } }),
  );

  app.use(express.json({ limit: "5mb" }));
  app.use("/media", express.static(mediaDir));
  app.use("/exports", express.static(exportsDir));

  // Project state
  app.get("/api/project", (_req, res) => {
    res.json(store.get());
  });
  app.post("/api/project/operations", async (req, res) => {
    const { operations, baseVersion } = req.body ?? {};
    if (!Array.isArray(operations)) throw new OperationError('Body needs "operations": an array of operations.');
    res.json(await store.apply(await resolveSceneClips(operations, scenes), actorOf(req), { baseVersion }));
  });
  app.post("/api/project/undo", async (req, res) => {
    res.json(await store.undo(actorOf(req)));
  });
  app.post("/api/project/redo", async (req, res) => {
    res.json(await store.redo(actorOf(req)));
  });

  // Media
  const upload = multer({
    storage: multer.diskStorage({
      destination: mediaDir,
      filename: (_req, file, done) => done(null, `${randomUUID().slice(0, 8)}${extname(file.originalname).toLowerCase()}`),
    }),
  });
  app.post("/api/media", upload.single("file"), async (req, res) => {
    if (!req.file) throw new OperationError('Upload a file in the "file" form field.');
    let probed;
    try {
      probed = await config.probe.probe(req.file.path);
    } catch (error) {
      await rm(req.file.path, { force: true });
      throw new OperationError(`Can not read this media file: ${(error as Error).message}`);
    }
    const asset: MediaAsset = {
      id: `media_${req.file.filename.split(".")[0]}`,
      fileName: req.file.originalname,
      file: req.file.filename,
      ...probed,
    };
    await store.apply([{ type: "add_media", asset }], actorOf(req));
    res.json(asset);
  });

  // Captions from speech
  app.post("/api/captions/auto", async (req, res) => {
    const { clipId, maxWords, trackId } = req.body ?? {};
    const found = findClip(store.get(), String(clipId));
    if (!found || (found.clip.kind !== "video" && found.clip.kind !== "audio")) {
      throw new OperationError(`No video or audio clip "${clipId}" to caption.`);
    }
    const clip = found.clip;
    const media = store.get().media.find((m) => m.id === clip.mediaId)!;
    const job: Job = { id: randomUUID(), kind: "transcribe", status: "running", progress: 0, message: media.fileName };
    updateJob(job);
    try {
      const words = await transcripts.wordsFor(media.id, join(mediaDir, media.file), (progress, message) =>
        updateJob({ ...job, progress, message: message ?? job.message }),
      );
      const captions = wordsToCaptions(words, clip, { ...DEFAULT_GROUPING, maxWords: maxWords ?? DEFAULT_GROUPING.maxWords });
      if (captions.length === 0) throw new OperationError(`No speech found in clip "${clip.id}". Captions are not changed.`);
      const clipEndTime = clip.timelineStart + (clip.sourceEnd - clip.sourceStart);
      const project = await store.apply(
        [{ type: "set_captions", trackId, replaceFrom: clip.timelineStart, replaceTo: clipEndTime, captions }],
        actorOf(req),
      );
      updateJob({ ...job, status: "done", progress: 1 });
      res.json(project);
    } catch (error) {
      updateJob({ ...job, status: "error", message: (error as Error).message });
      throw error;
    }
  });

  // Scenes
  app.get("/api/scenes", async (_req, res) => {
    res.json(await scenes.list());
  });
  app.get("/api/scenes/:id", async (req, res) => {
    const scene = await scenes.get(req.params.id);
    if (!scene) {
      res.status(404).json({ error: `No scene "${req.params.id}".` });
      return;
    }
    res.json(scene);
  });
  app.post("/api/scenes", async (req, res) => {
    const meta = await scenes.save(req.body ?? {});
    broadcast({ type: "scenes", scenes: await scenes.list() });
    res.json(meta);
  });
  app.delete("/api/scenes/:id", async (req, res) => {
    const inUse = store.get().tracks.some((t) => t.clips.some((c) => c.kind === "scene" && c.sceneId === req.params.id));
    if (inUse) throw new OperationError(`Scene "${req.params.id}" is used by clips on the timeline. Delete them first.`);
    await scenes.remove(req.params.id);
    broadcast({ type: "scenes", scenes: await scenes.list() });
    res.json({ ok: true });
  });

  // Rendering
  app.post("/api/export", (_req, res) => {
    const fileName = `export-${new Date().toISOString().replace(/[:.]/g, "-")}.mp4`;
    const job: Job = { id: randomUUID(), kind: "export", status: "running", progress: 0 };
    updateJob(job);
    config.renderer
      .renderVideo(store.get(), join(exportsDir, fileName), (progress) => updateJob({ ...job, progress }))
      .then(() => updateJob({ ...job, status: "done", progress: 1, url: `/exports/${fileName}` }))
      .catch((error: Error) => updateJob({ ...job, status: "error", message: error.message }));
    res.status(202).json(job);
  });
  app.get("/api/frame", async (req, res) => {
    const time = Number(req.query.time ?? 0);
    if (!Number.isFinite(time) || time < 0) throw new OperationError("time must be a number of seconds, 0 or more.");
    const output = join(framesDir, `${randomUUID()}.png`);
    await config.renderer.renderStill(store.get(), time, output);
    res.type("image/png").sendFile(output, () => void rm(output, { force: true }));
  });

  // Chat with the in-app agent
  app.get("/api/agents", (_req, res) => {
    res.json({ providers: chat.listProviders(), busy: chat.isBusy() });
  });
  app.get("/api/chat", (_req, res) => {
    res.json(chat.getHistory());
  });
  app.post("/api/chat", (req, res) => {
    const { providerId, text } = req.body ?? {};
    if (typeof text !== "string" || text.trim() === "") throw new OperationError("Message text is empty.");
    res.status(202).json({ turnId: chat.send(String(providerId), text) });
  });
  app.post("/api/chat/cancel", (_req, res) => {
    chat.cancel();
    res.json({ ok: true });
  });
  app.post("/api/chat/reset", (_req, res) => {
    chat.reset();
    res.json({ ok: true });
  });

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "No such API route." });
  });
  app.use(errorHandler);

  await config.setupFrontend?.(app, httpServer);

  // Live updates
  const wss = new WebSocketServer({ noServer: true });
  httpServer.on("upgrade", (req, socket, head) => {
    if (new URL(req.url ?? "/", "http://x").pathname !== "/ws") return;
    wss.handleUpgrade(req, socket, head, (ws) => {
      sockets.add(ws);
      ws.on("close", () => sockets.delete(ws));
      const send = (message: ServerMessage) => ws.send(JSON.stringify(message));
      send({ type: "project", project: store.get(), change: null });
      void scenes.list().then((list) => send({ type: "scenes", scenes: list }));
    });
  });

  await new Promise<void>((resolve) => httpServer.listen(config.port, config.host ?? "127.0.0.1", resolve));
  const address = httpServer.address() as AddressInfo;
  const url = `http://${config.host ?? "127.0.0.1"}:${address.port}`;

  return {
    url,
    store,
    close: async () => {
      chat.cancel();
      for (const socket of sockets) socket.terminate();
      wss.close();
      httpServer.closeAllConnections();
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    },
  };
}

/**
 * Checks that scene clips name scenes in the library, and fills in each
 * scene's default duration and props where the operation leaves them out.
 */
async function resolveSceneClips(operations: unknown[], scenes: SceneLibrary): Promise<unknown[]> {
  const isSceneClip = (op: unknown): op is { type: string; sceneId: unknown; duration?: unknown; props?: unknown } =>
    (op as { type?: unknown })?.type === "add_scene_clip";
  if (!operations.some(isSceneClip)) return operations;
  const known = await scenes.list();
  return operations.map((op) => {
    if (!isSceneClip(op)) return op;
    const scene = known.find((candidate) => candidate.id === op.sceneId);
    if (!scene) {
      const ids = known.map((candidate) => candidate.id).join(", ") || "none";
      throw new OperationError(`No scene "${String(op.sceneId)}". Scenes: ${ids}. Make it with save_scene.`);
    }
    const props = typeof op.props === "object" && op.props !== null ? op.props : {};
    return { ...op, duration: op.duration ?? scene.defaultDuration, props: { ...scene.defaultProps, ...props } };
  });
}

/** True for errors that carry a 4xx status, e.g. a request body that is not valid JSON. */
function isClientError(error: unknown): error is { status: number } {
  const status = (error as { status?: unknown })?.status;
  return typeof status === "number" && status >= 400 && status < 500;
}

/** Who made the request: the "actor" in the body or the x-actor header, else "human". */
function actorOf(req: Request): string {
  const fromBody = typeof req.body?.actor === "string" ? req.body.actor : undefined;
  return fromBody ?? req.header("x-actor") ?? "human";
}

const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  const status =
    error instanceof VersionConflictError || error instanceof ChatBusyError
      ? 409
      : error instanceof OperationError || error instanceof multer.MulterError
        ? 400
        : isClientError(error)
          ? error.status
          : 500;
  if (status === 500) console.error(error);
  res.status(status).json({ error: error instanceof Error ? error.message : String(error) });
};
