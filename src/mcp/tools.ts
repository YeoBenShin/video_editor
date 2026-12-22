/**
 * The MCP tools the agent edits the video with. There is one tool per edit
 * operation (made from the operation schemas), plus tools for batches,
 * undo/redo, captions from speech, Remotion scenes, frames and export.
 */
import { z } from "zod";
import { COLOR_PRESETS } from "../shared/colorPresets";
import { OperationSchema, type OperationType } from "../shared/operations";
import { clipEnd, findClip, projectDuration, type Project } from "../shared/project";
import type { EditorApi } from "./editorApi";

type JsonSchema = { type: "object"; properties?: Record<string, unknown>; required?: string[]; [key: string]: unknown };

export type ToolContent =
  | { type: "text"; text: string }
  | { type: "image"; data: string; mimeType: string };

export interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: JsonSchema;
  run(args: Record<string, unknown>, api: EditorApi): Promise<ToolContent[]>;
}

/** Operations with their own tool (add_media_from_library), as the server fills in the media details. */
const SERVER_ONLY_OPERATIONS = new Set<OperationType>(["add_media"]);

const OPERATION_DESCRIPTIONS: Record<OperationType, string> = {
  add_media: "",
  remove_media:
    "Remove an unused media file from the project. The file stays in the media library while other projects use it; " +
    "when no project uses it, it is deleted.",
  rename_project: "Rename the open project.",
  add_track: "Add a new track. Use a second track of the same type to layer clips at the same time.",
  remove_track: "Remove a track and all its clips.",
  add_video_clip:
    "Put part of a media file on a video track. sourceStart/sourceEnd pick the part of the media (default: all of it); " +
    "timelineStart defaults to the end of the track.",
  add_audio_clip: "Put part of a media file's audio on an audio track (e.g. music or voice-over).",
  add_text_clip: "Add a caption or title text for a time range of the timeline.",
  add_scene_clip:
    "Put a Remotion scene (see list_scenes / save_scene) on the scene track. props override the scene's " +
    "defaultProps; duration defaults to the scene's defaultDuration.",
  move_clip: "Move a clip to a new timeline start time, and optionally to another track of the same type.",
  trim_clip:
    "Trim a clip. For video/audio clips set sourceStart and/or sourceEnd (seconds in the media), or duration to " +
    "keep sourceStart and set the length. For text and scene clips set duration. The timeline start does not change.",
  split_clip: "Cut a clip into two at a timeline time inside it.",
  delete_clip: "Delete a clip. Other clips do not move.",
  update_text: "Change the text and/or style of a text clip.",
  set_captions:
    "Replace all captions on a text track that start between replaceFrom and replaceTo (timeline seconds) " +
    "with new captions. Use it to rewrite or re-time many captions at once.",
  set_color:
    "Adjust the colour of a video clip. Only the given values change. brightness/contrast/saturation are " +
    "multipliers (1 = no change), exposure is in stops, temperature is -100 (cool) to 100 (warm), hue in degrees.",
  apply_color_preset: `Replace a video clip's colour with a named look. Presets: ${Object.keys(COLOR_PRESETS).join(", ")}. "none" resets.`,
  set_transform:
    "Position, scale or fade a video, text or scene clip in the frame. Only the given values change. x and y are " +
    "offsets in composition pixels from the centre (0 = centred, +x right, +y down), scale is a size multiplier " +
    "(1 = full size, 0.05 to 5), opacity is 0 (invisible) to 1. Use it to make a scene a smaller overlay, a " +
    "picture-in-picture video (e.g. scale 0.3, x 600, y 300 on a second video track), or a see-through overlay. " +
    "Audio clips have no transform.",
  set_volume: "Set the volume of a video or audio clip (1 = original, 0 = silent, up to 2).",
  set_scene_props: "Change the props of a scene clip. Props are merged unless replace is true.",
  set_track: "Rename, mute or hide a track.",
  update_settings: "Change the project frame rate or output size.",
};

function operationTool(type: OperationType, schema: z.ZodType): ToolDefinition {
  const jsonSchema = z.toJSONSchema(schema, { target: "draft-7" }) as JsonSchema;
  const { type: _discriminator, ...properties } = jsonSchema.properties ?? {};
  return {
    name: type,
    description: OPERATION_DESCRIPTIONS[type],
    inputSchema: {
      type: "object",
      properties,
      required: (jsonSchema.required ?? []).filter((key) => key !== "type"),
    },
    run: async (args, api) => {
      const before = await api.getProject();
      const after = await api.applyOperations([{ ...args, type }]);
      return [text(changeReport(before, after))];
    },
  };
}

const operationTools: ToolDefinition[] = OperationSchema.options
  .filter((option) => !SERVER_ONLY_OPERATIONS.has(option.shape.type.value))
  .map((option) => operationTool(option.shape.type.value, option));

const generalTools: ToolDefinition[] = [
  {
    name: "get_project",
    description:
      "Read the whole project: version, fps, size, media files, and tracks with their clips. All times are in seconds. " +
      "Read it before editing, and again after the user may have edited.",
    inputSchema: { type: "object", properties: {} },
    run: async (_args, api) => {
      const project = await api.getProject();
      return [text(JSON.stringify({ ...project, duration: projectDuration(project) }, null, 1))];
    },
  },
  {
    name: "apply_operations",
    description:
      "Apply several edit operations in one atomic step (all or none, one new version, one undo step). Each operation " +
      'is an object with "type" set to an edit tool name (e.g. move_clip, trim_clip, set_color) and that tool\'s arguments. ' +
      "Set baseVersion to the version you read, to refuse the change if the user edited in the meantime.",
    inputSchema: {
      type: "object",
      properties: {
        operations: { type: "array", items: { type: "object" }, minItems: 1 },
        baseVersion: { type: "integer" },
      },
      required: ["operations"],
    },
    run: async (args, api) => {
      const before = await api.getProject();
      const after = await api.applyOperations(args.operations as unknown[], args.baseVersion as number | undefined);
      return [text(changeReport(before, after))];
    },
  },
  {
    name: "list_projects",
    description:
      "List the user's projects (id and name) and which one is open. All other tools read and edit the open project.",
    inputSchema: { type: "object", properties: {} },
    run: async (_args, api) => [text(JSON.stringify(await api.listProjects(), null, 1))],
  },
  {
    name: "open_project",
    description:
      "Open another project. The user's editor switches to it too. Only do this when the user asks to work on another project.",
    inputSchema: { type: "object", properties: { projectId: { type: "string" } }, required: ["projectId"] },
    run: async (args, api) => {
      const opened = await api.openProject(String(args.projectId));
      return [text(`Opened project "${opened.name}" (${opened.id}). Read it with get_project.`)];
    },
  },
  {
    name: "list_media_library",
    description:
      "List every uploaded media file in the shared media library, with projectCount: how many projects use it. " +
      "Files that the open project does not have yet can be added with add_media_from_library.",
    inputSchema: { type: "object", properties: {} },
    run: async (_args, api) => [text(JSON.stringify(await api.listMediaLibrary(), null, 1))],
  },
  {
    name: "add_media_from_library",
    description: "Add a file from the media library to the open project's media, without a copy. Then put it on the timeline.",
    inputSchema: { type: "object", properties: { mediaId: { type: "string" } }, required: ["mediaId"] },
    run: async (args, api) => {
      const project = await api.applyOperations([{ type: "add_media", mediaId: String(args.mediaId) }]);
      return [text(`Added media "${args.mediaId}". Project is now at version ${project.version}.`)];
    },
  },
  {
    name: "undo",
    description: "Undo the last change to the project (by anyone).",
    inputSchema: { type: "object", properties: {} },
    run: async (_args, api) => [text(`Undone. Project is now at version ${(await api.undo()).version}.`)],
  },
  {
    name: "redo",
    description: "Redo the last undone change.",
    inputSchema: { type: "object", properties: {} },
    run: async (_args, api) => [text(`Redone. Project is now at version ${(await api.redo()).version}.`)],
  },
  {
    name: "auto_captions",
    description:
      "Transcribe the speech of a video or audio clip with local Whisper and put timed captions for it on a text track, " +
      "replacing older captions in that time range. The first run can take minutes (it installs Whisper).",
    inputSchema: {
      type: "object",
      properties: {
        clipId: { type: "string" },
        maxWords: { type: "integer", minimum: 1, maximum: 20, description: "Most words per caption (default 6)." },
        trackId: { type: "string", description: "Text track to use (default: the first text track)." },
      },
      required: ["clipId"],
    },
    run: async (args, api) => {
      const before = await api.getProject();
      const after = await api.autoCaptions(
        String(args.clipId),
        args.maxWords as number | undefined,
        args.trackId as string | undefined,
      );
      const clip = findClip(after, String(args.clipId))?.clip;
      const captions = clip
        ? after.tracks
            .filter((t) => t.type === "text")
            .flatMap((t) => t.clips)
            .filter((c) => c.timelineStart >= clip.timelineStart && c.timelineStart < clipEnd(clip)).length
        : 0;
      return [text(`${changeReport(before, after)} The clip now has ${captions} caption(s).`)];
    },
  },
  {
    name: "list_scenes",
    description: "List the Remotion scenes that can be put on the timeline, with their default props and duration.",
    inputSchema: { type: "object", properties: {} },
    run: async (_args, api) => [text(JSON.stringify(await api.listScenes(), null, 1))],
  },
  {
    name: "read_scene",
    description: "Read the TSX code of a Remotion scene.",
    inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
    run: async (args, api) => [text((await api.getScene(String(args.id))).code)],
  },
  {
    name: "save_scene",
    description:
      "Create or replace a Remotion scene: a TSX file whose default export is a React component that renders one " +
      "frame of the scene. It gets its props from the scene clip. Use hooks from 'remotion' (useCurrentFrame, " +
      "useVideoConfig, interpolate, spring, AbsoluteFill, Img, Sequence). Frame 0 is the start of the clip. Only import " +
      "'react' and 'remotion'. The preview reloads the scene at once; clips that use it update. Scenes are overlays " +
      "drawn on top of the video: leave the background transparent (no full-frame background colour) so the video " +
      "shows through, unless the user asks for a full-screen card. Make text readable over video with a text shadow " +
      "or a small backing box. To place, shrink or fade a scene, use set_transform on its clip.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "Lowercase slug, e.g. 'title-card'." },
        name: { type: "string" },
        description: { type: "string" },
        defaultDuration: { type: "number", description: "Seconds." },
        defaultProps: { type: "object" },
        code: { type: "string", description: "Full TSX source." },
      },
      required: ["id", "name", "code"],
    },
    run: async (args, api) => {
      const meta = await api.saveScene(args);
      return [text(`Saved scene "${meta.id}". Put it on the timeline with add_scene_clip.`)];
    },
  },
  {
    name: "delete_scene",
    description: "Delete a Remotion scene that no clip uses.",
    inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
    run: async (args, api) => {
      await api.deleteScene(String(args.id));
      return [text(`Deleted scene "${args.id}".`)];
    },
  },
  {
    name: "preview_frame",
    description:
      "Render one frame of the edited video at a timeline time, with colour, captions and scenes, to look at the result.",
    inputSchema: { type: "object", properties: { time: { type: "number", minimum: 0 } }, required: ["time"] },
    run: async (args, api) => {
      const png = await api.frame(Number(args.time));
      return [{ type: "image", data: png.toString("base64"), mimeType: "image/png" }];
    },
  },
  {
    name: "export_video",
    description: "Start rendering the project to an MP4. The user sees the progress and gets the file in the editor.",
    inputSchema: { type: "object", properties: {} },
    run: async (_args, api) => {
      const job = await api.startExport();
      return [text(`Export started (job ${job.id}). The user can follow it in the editor.`)];
    },
  },
];

export const TOOLS: ToolDefinition[] = [...generalTools, ...operationTools];

export const SERVER_INSTRUCTIONS =
  "These tools edit a video project that a human is editing at the same time in a web editor. " +
  "The user has several projects; the tools edit the open one (see list_projects). " +
  "Every change you make shows in their editor at once, and theirs show in get_project. " +
  "All times are in seconds. Tracks hold one kind of clip (video, audio, text, scene), and clips on one track must " +
  "not overlap. Read the project with get_project before you edit. Use apply_operations for edits that belong " +
  "together. Use preview_frame to check how a result looks. Scenes and text draw on top of the video: write " +
  "scenes with a transparent background unless the user asks for a full-screen card, and use set_transform to " +
  "position, scale or fade a clip.";

function text(value: string): ToolContent {
  return { type: "text", text: value };
}

/** Says the new version and lists clips that were added or removed. */
function changeReport(before: Project, after: Project): string {
  const beforeIds = new Set(before.tracks.flatMap((t) => t.clips.map((c) => c.id)));
  const afterIds = new Set(after.tracks.flatMap((t) => t.clips.map((c) => c.id)));
  const added = [...afterIds].filter((id) => !beforeIds.has(id));
  const removed = [...beforeIds].filter((id) => !afterIds.has(id));
  const parts = [`Done. Project is now at version ${after.version}.`];
  if (added.length) parts.push(`New clips: ${added.slice(0, 20).join(", ")}${added.length > 20 ? ", ..." : ""}.`);
  if (removed.length) parts.push(`Removed clips: ${removed.slice(0, 20).join(", ")}.`);
  return parts.join(" ");
}
