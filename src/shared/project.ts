/**
 * Project state schema: the single source of truth edited by both the human
 * editor and the AI agent. All times are in seconds.
 */
import { z } from "zod";

export const ColorAdjustmentsSchema = z.object({
  /** Multiplier, 1 = unchanged. */
  brightness: z.number().min(0).max(3),
  /** Multiplier around mid-grey, 1 = unchanged. */
  contrast: z.number().min(0).max(3),
  /** Multiplier, 0 = greyscale, 1 = unchanged. */
  saturation: z.number().min(0).max(3),
  /** Exposure in stops, 0 = unchanged. */
  exposure: z.number().min(-3).max(3),
  /** -100 (cool / blue) to 100 (warm / orange), 0 = unchanged. */
  temperature: z.number().min(-100).max(100),
  /** Hue rotation in degrees, 0 = unchanged. */
  hue: z.number().min(-180).max(180),
});
export type ColorAdjustments = z.infer<typeof ColorAdjustmentsSchema>;

export const NEUTRAL_COLOR: ColorAdjustments = {
  brightness: 1,
  contrast: 1,
  saturation: 1,
  exposure: 0,
  temperature: 0,
  hue: 0,
};

export const TextStyleSchema = z.object({
  fontSize: z.number().min(8).max(400),
  color: z.string(),
  backgroundColor: z.string(),
  position: z.enum(["top", "center", "bottom"]),
  fontWeight: z.number().min(100).max(900),
});
export type TextStyle = z.infer<typeof TextStyleSchema>;

export const DEFAULT_TEXT_STYLE: TextStyle = {
  fontSize: 56,
  color: "#ffffff",
  backgroundColor: "rgba(0,0,0,0.55)",
  position: "bottom",
  fontWeight: 700,
};

/** Where a visual clip sits in the frame. Applied about the centre of the frame. */
export const ClipTransformSchema = z.object({
  /** Horizontal offset in composition pixels, 0 = centred, positive = right. */
  x: z.number().min(-10000).max(10000),
  /** Vertical offset in composition pixels, 0 = centred, positive = down. */
  y: z.number().min(-10000).max(10000),
  /** Size multiplier, 1 = unchanged. */
  scale: z.number().min(0.05).max(5),
  /** 0 = invisible, 1 = opaque. */
  opacity: z.number().min(0).max(1),
});
export type ClipTransform = z.infer<typeof ClipTransformSchema>;

export const IDENTITY_TRANSFORM: ClipTransform = { x: 0, y: 0, scale: 1, opacity: 1 };

const transformField = ClipTransformSchema.default(IDENTITY_TRANSFORM);

const ClipBaseSchema = z.object({
  id: z.string(),
  timelineStart: z.number().min(0),
});

export const VideoClipSchema = ClipBaseSchema.extend({
  kind: z.literal("video"),
  mediaId: z.string(),
  sourceStart: z.number().min(0),
  sourceEnd: z.number().min(0),
  volume: z.number().min(0).max(2).default(1),
  color: ColorAdjustmentsSchema.default(NEUTRAL_COLOR),
  transform: transformField,
});
export type VideoClip = z.infer<typeof VideoClipSchema>;

export const AudioClipSchema = ClipBaseSchema.extend({
  kind: z.literal("audio"),
  mediaId: z.string(),
  sourceStart: z.number().min(0),
  sourceEnd: z.number().min(0),
  volume: z.number().min(0).max(2).default(1),
});
export type AudioClip = z.infer<typeof AudioClipSchema>;

export const TextClipSchema = ClipBaseSchema.extend({
  kind: z.literal("text"),
  text: z.string(),
  duration: z.number().positive(),
  style: TextStyleSchema.default(DEFAULT_TEXT_STYLE),
  transform: transformField,
});
export type TextClip = z.infer<typeof TextClipSchema>;

export const SceneClipSchema = ClipBaseSchema.extend({
  kind: z.literal("scene"),
  sceneId: z.string(),
  duration: z.number().positive(),
  props: z.record(z.string(), z.unknown()).default({}),
  transform: transformField,
});
export type SceneClip = z.infer<typeof SceneClipSchema>;

export const ClipSchema = z.discriminatedUnion("kind", [
  VideoClipSchema,
  AudioClipSchema,
  TextClipSchema,
  SceneClipSchema,
]);
export type Clip = z.infer<typeof ClipSchema>;
export type MediaClip = VideoClip | AudioClip;
/** Clips drawn in the frame: the ones that have a transform. */
export type VisualClip = VideoClip | TextClip | SceneClip;

export const TrackTypeSchema = z.enum(["video", "audio", "text", "scene"]);
export type TrackType = z.infer<typeof TrackTypeSchema>;

export const TrackSchema = z.object({
  id: z.string(),
  type: TrackTypeSchema,
  name: z.string(),
  muted: z.boolean().default(false),
  hidden: z.boolean().default(false),
  clips: z.array(ClipSchema),
});
export type Track = z.infer<typeof TrackSchema>;

export const MediaAssetSchema = z.object({
  id: z.string(),
  fileName: z.string(),
  /** Path relative to the media folder, served under /media/. */
  file: z.string(),
  duration: z.number().positive(),
  width: z.number().int().nonnegative(),
  height: z.number().int().nonnegative(),
  hasVideo: z.boolean(),
  hasAudio: z.boolean(),
});
export type MediaAsset = z.infer<typeof MediaAssetSchema>;

export const DEFAULT_PROJECT_NAME = "Untitled project";

/** A project name: trimmed, 1 to 100 characters. */
export const ProjectNameSchema = z.string().trim().min(1, "The project name is empty.").max(100);

export const ProjectSchema = z.object({
  id: z.string(),
  name: ProjectNameSchema.default(DEFAULT_PROJECT_NAME),
  version: z.number().int().nonnegative(),
  fps: z.number().int().positive(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  media: z.array(MediaAssetSchema),
  tracks: z.array(TrackSchema),
});
export type Project = z.infer<typeof ProjectSchema>;

/** Which clip kind each track type holds. */
export const CLIP_KIND_FOR_TRACK: Record<TrackType, Clip["kind"]> = {
  video: "video",
  audio: "audio",
  text: "text",
  scene: "scene",
};

export function createEmptyProject(id: string, name: string = DEFAULT_PROJECT_NAME): Project {
  return {
    id,
    name,
    version: 0,
    fps: 30,
    width: 1920,
    height: 1080,
    media: [],
    tracks: [
      { id: "scene_1", type: "scene", name: "Scenes", muted: false, hidden: false, clips: [] },
      { id: "video_1", type: "video", name: "Video 1", muted: false, hidden: false, clips: [] },
      { id: "audio_1", type: "audio", name: "Audio 1", muted: false, hidden: false, clips: [] },
      { id: "captions_1", type: "text", name: "Captions", muted: false, hidden: false, clips: [] },
    ],
  };
}

/** Length of a clip on the timeline, in seconds. */
export function clipDuration(clip: Clip): number {
  return clip.kind === "video" || clip.kind === "audio"
    ? clip.sourceEnd - clip.sourceStart
    : clip.duration;
}

export function clipEnd(clip: Clip): number {
  return clip.timelineStart + clipDuration(clip);
}

/** Total project length in seconds: the end of the last clip. */
export function projectDuration(project: Project): number {
  let end = 0;
  for (const track of project.tracks) {
    for (const clip of track.clips) end = Math.max(end, clipEnd(clip));
  }
  return end;
}

export function findClip(project: Project, clipId: string): { track: Track; clip: Clip } | undefined {
  for (const track of project.tracks) {
    const clip = track.clips.find((candidate) => candidate.id === clipId);
    if (clip) return { track, clip };
  }
  return undefined;
}

/** Project length in frames, at least 1 so an empty project still renders. */
export function projectDurationInFrames(project: Project): number {
  return Math.max(1, Math.ceil(projectDuration(project) * project.fps));
}
