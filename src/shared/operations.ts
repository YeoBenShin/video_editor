/**
 * Edit operations on the project state. Both the human editor and the AI agent
 * change the project only through these operations, applied by
 * `applyOperations`, which is pure: it returns a new project and never changes
 * its input.
 */
import { z } from "zod";
import { COLOR_PRESET_NAMES, colorPreset } from "./colorPresets";
import {
  CLIP_KIND_FOR_TRACK,
  ClipTransformSchema,
  ColorAdjustmentsSchema,
  DEFAULT_TEXT_STYLE,
  IDENTITY_TRANSFORM,
  MediaAssetSchema,
  ProjectNameSchema,
  NEUTRAL_COLOR,
  ProjectSchema,
  TextStyleSchema,
  TrackTypeSchema,
  clipEnd,
  findClip,
  type Clip,
  type MediaAsset,
  type Project,
  type Track,
  type TrackType,
  type VisualClip,
} from "./project";

/** Thrown when an operation can not be applied. The message is for humans and LLMs. */
export class OperationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OperationError";
  }
}

const seconds = z.number().min(0);
const optionalId = z.string().min(1).optional();

export const OperationSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("add_media"), asset: MediaAssetSchema }),
  z.object({ type: z.literal("remove_media"), mediaId: z.string() }),
  z.object({ type: z.literal("rename_project"), name: ProjectNameSchema }),
  z.object({
    type: z.literal("add_track"),
    trackType: TrackTypeSchema,
    name: z.string().optional(),
    id: optionalId,
  }),
  z.object({ type: z.literal("remove_track"), trackId: z.string() }),
  z.object({
    type: z.literal("add_video_clip"),
    mediaId: z.string(),
    sourceStart: seconds.optional(),
    sourceEnd: seconds.optional(),
    timelineStart: seconds.optional(),
    trackId: z.string().optional(),
    id: optionalId,
  }),
  z.object({
    type: z.literal("add_audio_clip"),
    mediaId: z.string(),
    sourceStart: seconds.optional(),
    sourceEnd: seconds.optional(),
    timelineStart: seconds.optional(),
    trackId: z.string().optional(),
    id: optionalId,
  }),
  z.object({
    type: z.literal("add_text_clip"),
    text: z.string(),
    timelineStart: seconds,
    duration: z.number().positive(),
    style: TextStyleSchema.partial().optional(),
    trackId: z.string().optional(),
    id: optionalId,
  }),
  z.object({
    type: z.literal("add_scene_clip"),
    sceneId: z.string(),
    duration: z.number().positive().optional(),
    timelineStart: seconds.optional(),
    props: z.record(z.string(), z.unknown()).optional(),
    trackId: z.string().optional(),
    id: optionalId,
  }),
  z.object({
    type: z.literal("move_clip"),
    clipId: z.string(),
    timelineStart: seconds,
    trackId: z.string().optional(),
  }),
  z.object({
    type: z.literal("trim_clip"),
    clipId: z.string(),
    sourceStart: seconds.optional(),
    sourceEnd: seconds.optional(),
    duration: z.number().positive().optional(),
  }),
  z.object({ type: z.literal("split_clip"), clipId: z.string(), at: seconds, newClipId: optionalId }),
  z.object({ type: z.literal("delete_clip"), clipId: z.string() }),
  z.object({
    type: z.literal("update_text"),
    clipId: z.string(),
    text: z.string().optional(),
    style: TextStyleSchema.partial().optional(),
  }),
  z.object({
    type: z.literal("set_captions"),
    trackId: z.string().optional(),
    replaceFrom: seconds.optional(),
    replaceTo: seconds.optional(),
    captions: z.array(z.object({ text: z.string(), start: seconds, end: seconds })),
    style: TextStyleSchema.partial().optional(),
  }),
  z.object({ type: z.literal("set_color"), clipId: z.string(), color: ColorAdjustmentsSchema.partial() }),
  z.object({ type: z.literal("apply_color_preset"), clipId: z.string(), preset: z.enum(COLOR_PRESET_NAMES) }),
  z.object({ type: z.literal("set_transform"), clipId: z.string(), transform: ClipTransformSchema.partial() }),
  z.object({ type: z.literal("set_volume"), clipId: z.string(), volume: z.number().min(0).max(2) }),
  z.object({
    type: z.literal("set_scene_props"),
    clipId: z.string(),
    props: z.record(z.string(), z.unknown()),
    replace: z.boolean().optional(),
  }),
  z.object({
    type: z.literal("set_track"),
    trackId: z.string(),
    name: z.string().optional(),
    muted: z.boolean().optional(),
    hidden: z.boolean().optional(),
  }),
  z.object({
    type: z.literal("update_settings"),
    fps: z.number().int().min(1).max(120).optional(),
    width: z.number().int().min(16).max(7680).optional(),
    height: z.number().int().min(16).max(4320).optional(),
  }),
]);
export type Operation = z.infer<typeof OperationSchema>;
export type OperationType = Operation["type"];

export interface ApplyOptions {
  /** Makes ids for new clips and tracks. */
  newId: () => string;
}

const defaultOptions: ApplyOptions = {
  newId: () => Math.random().toString(36).slice(2, 10),
};

/** Small tolerance for comparing times in seconds. */
const EPSILON = 1e-6;

/**
 * Validates and applies a batch of operations atomically. Returns a new
 * project with the version bumped by one. Throws OperationError if any
 * operation is invalid; the input project is never changed.
 */
export function applyOperations(
  project: Project,
  rawOperations: unknown[],
  options: ApplyOptions = defaultOptions,
): Project {
  if (rawOperations.length === 0) throw new OperationError("No operations given.");
  const draft: Project = structuredClone(project);
  rawOperations.forEach((raw, index) => {
    const parsed = OperationSchema.safeParse(raw);
    if (!parsed.success) {
      throw new OperationError(`Operation ${index + 1} is invalid: ${z.prettifyError(parsed.error)}`);
    }
    applyOne(draft, parsed.data, options);
  });
  for (const track of draft.tracks) {
    track.clips.sort((a, b) => a.timelineStart - b.timelineStart);
    checkNoOverlaps(track);
  }
  draft.version = project.version + 1;
  return ProjectSchema.parse(draft);
}

function applyOne(project: Project, op: Operation, options: ApplyOptions): void {
  switch (op.type) {
    case "add_media":
      if (project.media.some((m) => m.id === op.asset.id)) {
        throw new OperationError(`Media "${op.asset.id}" already exists.`);
      }
      project.media.push(op.asset);
      return;
    case "remove_media": {
      requireMedia(project, op.mediaId);
      const inUse = project.tracks.some((t) =>
        t.clips.some((c) => (c.kind === "video" || c.kind === "audio") && c.mediaId === op.mediaId),
      );
      if (inUse) throw new OperationError(`Media "${op.mediaId}" is in use by clips. Delete those clips first.`);
      project.media = project.media.filter((m) => m.id !== op.mediaId);
      return;
    }
    case "rename_project":
      project.name = op.name;
      return;
    case "add_track": {
      const id = op.id ?? `${op.trackType}_${options.newId()}`;
      if (project.tracks.some((t) => t.id === id)) throw new OperationError(`Track "${id}" already exists.`);
      const count = project.tracks.filter((t) => t.type === op.trackType).length + 1;
      project.tracks.push({
        id,
        type: op.trackType,
        name: op.name ?? `${capitalise(op.trackType)} ${count}`,
        muted: false,
        hidden: false,
        clips: [],
      });
      return;
    }
    case "remove_track":
      requireTrack(project, op.trackId);
      project.tracks = project.tracks.filter((t) => t.id !== op.trackId);
      return;
    case "add_video_clip":
    case "add_audio_clip":
      addMediaClip(project, op, options);
      return;
    case "add_text_clip": {
      const track = resolveTrack(project, "text", op.trackId);
      const clip: Clip = {
        id: uniqueClipId(project, op.id, options),
        kind: "text",
        text: op.text,
        timelineStart: op.timelineStart,
        duration: op.duration,
        style: { ...DEFAULT_TEXT_STYLE, ...op.style },
        transform: { ...IDENTITY_TRANSFORM },
      };
      insertClip(track, clip);
      return;
    }
    case "add_scene_clip": {
      const track = resolveTrack(project, "scene", op.trackId);
      if (op.duration === undefined) throw new OperationError(`Give "duration" for scene clip "${op.sceneId}".`);
      const clip: Clip = {
        id: uniqueClipId(project, op.id, options),
        kind: "scene",
        sceneId: op.sceneId,
        timelineStart: op.timelineStart ?? trackEnd(track),
        duration: op.duration,
        props: op.props ?? {},
        transform: { ...IDENTITY_TRANSFORM },
      };
      insertClip(track, clip);
      return;
    }
    case "move_clip": {
      const { track, clip } = requireClip(project, op.clipId);
      const target = op.trackId ? requireTrack(project, op.trackId) : track;
      if (CLIP_KIND_FOR_TRACK[target.type] !== clip.kind) {
        throw new OperationError(`Can not move a ${clip.kind} clip to ${target.type} track "${target.id}".`);
      }
      track.clips = track.clips.filter((c) => c.id !== clip.id);
      clip.timelineStart = op.timelineStart;
      insertClip(target, clip);
      return;
    }
    case "trim_clip":
      trimClip(project, op);
      return;
    case "split_clip":
      splitClip(project, op, options);
      return;
    case "delete_clip": {
      const { track } = requireClip(project, op.clipId);
      track.clips = track.clips.filter((c) => c.id !== op.clipId);
      return;
    }
    case "update_text": {
      const clip = requireClipOfKind(project, op.clipId, "text");
      if (op.text !== undefined) clip.text = op.text;
      if (op.style) clip.style = { ...clip.style, ...op.style };
      return;
    }
    case "set_captions":
      setCaptions(project, op, options);
      return;
    case "set_color": {
      const clip = requireClipOfKind(project, op.clipId, "video");
      clip.color = { ...NEUTRAL_COLOR, ...clip.color, ...op.color };
      return;
    }
    case "apply_color_preset": {
      const clip = requireClipOfKind(project, op.clipId, "video");
      clip.color = colorPreset(op.preset);
      return;
    }
    case "set_transform": {
      const clip = requireVisualClip(project, op.clipId);
      clip.transform = { ...IDENTITY_TRANSFORM, ...clip.transform, ...op.transform };
      return;
    }
    case "set_volume": {
      const { clip } = requireClip(project, op.clipId);
      if (clip.kind !== "video" && clip.kind !== "audio") {
        throw new OperationError(`Clip "${op.clipId}" is a ${clip.kind} clip; volume needs a video or audio clip.`);
      }
      clip.volume = op.volume;
      return;
    }
    case "set_scene_props": {
      const clip = requireClipOfKind(project, op.clipId, "scene");
      clip.props = op.replace ? op.props : { ...clip.props, ...op.props };
      return;
    }
    case "set_track": {
      const track = requireTrack(project, op.trackId);
      if (op.name !== undefined) track.name = op.name;
      if (op.muted !== undefined) track.muted = op.muted;
      if (op.hidden !== undefined) track.hidden = op.hidden;
      return;
    }
    case "update_settings":
      if (op.fps !== undefined) project.fps = op.fps;
      if (op.width !== undefined) project.width = op.width;
      if (op.height !== undefined) project.height = op.height;
      return;
  }
}

function addMediaClip(
  project: Project,
  op: Extract<Operation, { type: "add_video_clip" | "add_audio_clip" }>,
  options: ApplyOptions,
): void {
  const media = requireMedia(project, op.mediaId);
  const kind = op.type === "add_video_clip" ? "video" : "audio";
  if (kind === "video" && !media.hasVideo) throw new OperationError(`Media "${media.id}" has no video stream.`);
  if (kind === "audio" && !media.hasAudio) throw new OperationError(`Media "${media.id}" has no audio stream.`);
  const sourceStart = op.sourceStart ?? 0;
  const sourceEnd = op.sourceEnd ?? media.duration;
  checkSourceRange(media, sourceStart, sourceEnd);
  const track = resolveTrack(project, kind, op.trackId);
  const base = {
    id: uniqueClipId(project, op.id, options),
    mediaId: media.id,
    sourceStart,
    sourceEnd,
    timelineStart: op.timelineStart ?? trackEnd(track),
    volume: 1,
  };
  insertClip(track, kind === "video" ? { ...base, kind, color: { ...NEUTRAL_COLOR }, transform: { ...IDENTITY_TRANSFORM } } : { ...base, kind });
}

function trimClip(project: Project, op: Extract<Operation, { type: "trim_clip" }>): void {
  const { clip } = requireClip(project, op.clipId);
  if (clip.kind === "video" || clip.kind === "audio") {
    const media = requireMedia(project, clip.mediaId);
    const sourceStart = op.sourceStart ?? clip.sourceStart;
    const sourceEnd = op.duration !== undefined ? sourceStart + op.duration : (op.sourceEnd ?? clip.sourceEnd);
    checkSourceRange(media, sourceStart, sourceEnd);
    clip.sourceStart = sourceStart;
    clip.sourceEnd = sourceEnd;
  } else {
    if (op.sourceStart !== undefined || op.sourceEnd !== undefined) {
      throw new OperationError(`Clip "${clip.id}" is a ${clip.kind} clip; trim it with "duration" only.`);
    }
    if (op.duration === undefined) throw new OperationError(`Give "duration" to trim ${clip.kind} clip "${clip.id}".`);
    clip.duration = op.duration;
  }
}

function splitClip(project: Project, op: Extract<Operation, { type: "split_clip" }>, options: ApplyOptions): void {
  const { track, clip } = requireClip(project, op.clipId);
  const end = clipEnd(clip);
  if (op.at <= clip.timelineStart + EPSILON || op.at >= end - EPSILON) {
    throw new OperationError(
      `Split time ${op.at}s is not inside clip "${clip.id}" (${clip.timelineStart}s to ${end}s).`,
    );
  }
  const offset = op.at - clip.timelineStart;
  const second: Clip = structuredClone(clip);
  second.id = uniqueClipId(project, op.newClipId, options);
  second.timelineStart = op.at;
  if (clip.kind === "video" || clip.kind === "audio") {
    const splitSource = clip.sourceStart + offset;
    clip.sourceEnd = splitSource;
    (second as typeof clip).sourceStart = splitSource;
  } else {
    (second as typeof clip).duration = clip.duration - offset;
    clip.duration = offset;
  }
  track.clips.push(second);
}

function setCaptions(project: Project, op: Extract<Operation, { type: "set_captions" }>, options: ApplyOptions): void {
  const track = resolveTrack(project, "text", op.trackId);
  const from = op.replaceFrom ?? 0;
  const to = op.replaceTo ?? Number.POSITIVE_INFINITY;
  track.clips = track.clips.filter((c) => c.timelineStart + EPSILON < from || c.timelineStart >= to - EPSILON);
  for (const caption of op.captions) {
    if (caption.end <= caption.start) {
      throw new OperationError(`Caption "${caption.text}" ends (${caption.end}s) before it starts (${caption.start}s).`);
    }
    insertClip(track, {
      id: uniqueClipId(project, undefined, options),
      kind: "text",
      text: caption.text,
      timelineStart: caption.start,
      duration: caption.end - caption.start,
      style: { ...DEFAULT_TEXT_STYLE, ...op.style },
      transform: { ...IDENTITY_TRANSFORM },
    });
  }
}

function insertClip(track: Track, clip: Clip): void {
  if (CLIP_KIND_FOR_TRACK[track.type] !== clip.kind) {
    throw new OperationError(`Track "${track.id}" holds ${track.type} clips, not ${clip.kind} clips.`);
  }
  track.clips.push(clip);
}

/** Checks a track whose clips are sorted by start time. Overlaps are checked once per batch, on the final state. */
function checkNoOverlaps(track: Track): void {
  for (let index = 1; index < track.clips.length; index++) {
    const other = track.clips[index - 1]!;
    const clip = track.clips[index]!;
    const start = clip.timelineStart;
    const end = clipEnd(clip);
    if (start < clipEnd(other) - EPSILON) {
      throw new OperationError(
        `Clip "${clip.id}" (${round(start)}s to ${round(end)}s) would overlap clip "${other.id}" ` +
          `(${round(other.timelineStart)}s to ${round(clipEnd(other))}s) on track "${track.id}". ` +
          `Move it to a free time or another ${track.type} track.`,
      );
    }
  }
}

function checkSourceRange(media: MediaAsset, sourceStart: number, sourceEnd: number): void {
  if (sourceEnd <= sourceStart + EPSILON) {
    throw new OperationError(`Source end (${sourceEnd}s) must be after source start (${sourceStart}s).`);
  }
  if (sourceEnd > media.duration + EPSILON) {
    throw new OperationError(
      `Source range ${sourceStart}s to ${sourceEnd}s is outside media "${media.id}", which is ${media.duration}s long.`,
    );
  }
}

/** The track with the given id, or the first track of the given type. */
function resolveTrack(project: Project, type: TrackType, trackId: string | undefined): Track {
  if (trackId) {
    const track = requireTrack(project, trackId);
    if (track.type !== type) throw new OperationError(`Track "${trackId}" is a ${track.type} track, not ${type}.`);
    return track;
  }
  const track = project.tracks.find((t) => t.type === type);
  if (!track) throw new OperationError(`There is no ${type} track. Add one with add_track first.`);
  return track;
}

function trackEnd(track: Track): number {
  return track.clips.reduce((end, clip) => Math.max(end, clipEnd(clip)), 0);
}

function requireTrack(project: Project, trackId: string): Track {
  const track = project.tracks.find((t) => t.id === trackId);
  if (!track) {
    throw new OperationError(`No track "${trackId}". Tracks: ${project.tracks.map((t) => t.id).join(", ")}.`);
  }
  return track;
}

function requireMedia(project: Project, mediaId: string): MediaAsset {
  const media = project.media.find((m) => m.id === mediaId);
  if (!media) throw new OperationError(`No media "${mediaId}".`);
  return media;
}

function requireClip(project: Project, clipId: string): { track: Track; clip: Clip } {
  const found = findClip(project, clipId);
  if (!found) throw new OperationError(`No clip "${clipId}".`);
  return found;
}

function requireClipOfKind<K extends Clip["kind"]>(project: Project, clipId: string, kind: K): Extract<Clip, { kind: K }> {
  const { clip } = requireClip(project, clipId);
  if (clip.kind !== kind) {
    throw new OperationError(`Clip "${clipId}" is a ${clip.kind} clip; this needs a ${kind} clip.`);
  }
  return clip as Extract<Clip, { kind: K }>;
}

function requireVisualClip(project: Project, clipId: string): VisualClip {
  const { clip } = requireClip(project, clipId);
  if (clip.kind === "audio") {
    throw new OperationError(
      `Clip "${clipId}" is an audio clip; it is not drawn in the frame. A transform needs a video, text or scene clip.`,
    );
  }
  return clip;
}

function uniqueClipId(project: Project, requested: string | undefined, options: ApplyOptions): string {
  if (requested) {
    if (findClip(project, requested)) throw new OperationError(`Clip id "${requested}" is already used.`);
    return requested;
  }
  let id = `clip_${options.newId()}`;
  while (findClip(project, id)) id = `clip_${options.newId()}`;
  return id;
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}

