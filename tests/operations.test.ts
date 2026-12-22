import { describe, expect, it } from "vitest";
import { applyOperations, OperationError } from "../src/shared/operations";
import {
  createEmptyProject,
  findClip,
  IDENTITY_TRANSFORM,
  ProjectSchema,
  type MediaAsset,
  type Project,
} from "../src/shared/project";

const demoMedia: MediaAsset = {
  id: "media_demo",
  fileName: "kubernetes_demo.mp4",
  file: "media_demo.mp4",
  duration: 60,
  width: 1920,
  height: 1080,
  hasVideo: true,
  hasAudio: true,
};

function sequentialIds() {
  let counter = 0;
  return () => `id_${++counter}`;
}

function projectWithMedia(): Project {
  return applyOperations(createEmptyProject("p1"), [{ type: "add_media", asset: demoMedia }], {
    newId: sequentialIds(),
  });
}

function apply(project: Project, ops: unknown[]): Project {
  return applyOperations(project, ops, { newId: sequentialIds() });
}

function clipOf(project: Project, clipId: string) {
  const found = findClip(project, clipId);
  if (!found) throw new Error(`clip ${clipId} missing`);
  return found.clip;
}

describe("applyOperations", () => {
  it("bumps the version once per batch, not once per operation", () => {
    const start = projectWithMedia();
    const next = apply(start, [
      { type: "add_video_clip", mediaId: "media_demo", sourceStart: 0, sourceEnd: 5 },
      { type: "add_video_clip", mediaId: "media_demo", sourceStart: 10, sourceEnd: 20 },
    ]);
    expect(next.version).toBe(start.version + 1);
  });

  it("does not change the input project", () => {
    const start = projectWithMedia();
    const snapshot = JSON.stringify(start);
    apply(start, [{ type: "add_video_clip", mediaId: "media_demo", sourceStart: 0, sourceEnd: 5 }]);
    expect(JSON.stringify(start)).toBe(snapshot);
  });

  it("is atomic: one bad operation rejects the whole batch", () => {
    const start = projectWithMedia();
    expect(() =>
      apply(start, [
        { type: "add_video_clip", mediaId: "media_demo", sourceStart: 0, sourceEnd: 5 },
        { type: "delete_clip", clipId: "does_not_exist" },
      ]),
    ).toThrow(OperationError);
  });

  it("rejects an unknown operation type with a readable message", () => {
    expect(() => apply(projectWithMedia(), [{ type: "explode" }])).toThrow(/explode|type/);
  });
});

describe("video clips", () => {
  it("appends a new clip at the end of the first video track", () => {
    const project = apply(projectWithMedia(), [
      { type: "add_video_clip", mediaId: "media_demo", sourceStart: 10, sourceEnd: 20 },
      { type: "add_video_clip", mediaId: "media_demo", sourceStart: 30, sourceEnd: 33 },
    ]);
    const track = project.tracks.find((t) => t.id === "video_1")!;
    expect(track.clips.map((c) => c.timelineStart)).toEqual([0, 10]);
  });

  it("refuses a source range outside the media", () => {
    expect(() =>
      apply(projectWithMedia(), [
        { type: "add_video_clip", mediaId: "media_demo", sourceStart: 55, sourceEnd: 70 },
      ]),
    ).toThrow(/60/);
  });

  it("moves a clip from 10 s to 13 s", () => {
    let project = apply(projectWithMedia(), [
      { type: "add_video_clip", mediaId: "media_demo", sourceStart: 0, sourceEnd: 10, id: "intro" },
      { type: "add_video_clip", mediaId: "media_demo", sourceStart: 20, sourceEnd: 25, id: "second" },
    ]);
    project = apply(project, [{ type: "move_clip", clipId: "second", timelineStart: 13 }]);
    expect(clipOf(project, "second").timelineStart).toBe(13);
  });

  it("refuses a move that overlaps another clip on the same track", () => {
    const project = apply(projectWithMedia(), [
      { type: "add_video_clip", mediaId: "media_demo", sourceStart: 0, sourceEnd: 10, id: "a" },
      { type: "add_video_clip", mediaId: "media_demo", sourceStart: 20, sourceEnd: 25, id: "b" },
    ]);
    expect(() => apply(project, [{ type: "move_clip", clipId: "b", timelineStart: 8 }])).toThrow(/overlap/);
  });

  it("moves a clip to another track of the same type only", () => {
    let project = apply(projectWithMedia(), [
      { type: "add_track", trackType: "video", id: "video_2" },
      { type: "add_video_clip", mediaId: "media_demo", sourceStart: 0, sourceEnd: 10, id: "a" },
    ]);
    project = apply(project, [{ type: "move_clip", clipId: "a", timelineStart: 2, trackId: "video_2" }]);
    expect(findClip(project, "a")!.track.id).toBe("video_2");
    expect(() =>
      apply(project, [{ type: "move_clip", clipId: "a", timelineStart: 0, trackId: "captions_1" }]),
    ).toThrow(/text/);
  });

  it("trims the source range of a clip", () => {
    let project = apply(projectWithMedia(), [
      { type: "add_video_clip", mediaId: "media_demo", sourceStart: 0, sourceEnd: 10, id: "intro" },
    ]);
    project = apply(project, [{ type: "trim_clip", clipId: "intro", sourceStart: 2, sourceEnd: 5 }]);
    const clip = clipOf(project, "intro");
    expect(clip).toMatchObject({ sourceStart: 2, sourceEnd: 5 });
  });

  it("trims a clip to a duration by moving its source end", () => {
    let project = apply(projectWithMedia(), [
      { type: "add_video_clip", mediaId: "media_demo", sourceStart: 4, sourceEnd: 14, id: "intro" },
    ]);
    project = apply(project, [{ type: "trim_clip", clipId: "intro", duration: 3 }]);
    expect(clipOf(project, "intro")).toMatchObject({ sourceStart: 4, sourceEnd: 7 });
  });

  it("splits a clip at a timeline time into two touching clips", () => {
    let project = apply(projectWithMedia(), [
      { type: "add_video_clip", mediaId: "media_demo", sourceStart: 10, sourceEnd: 20, id: "a", timelineStart: 5 },
    ]);
    project = apply(project, [{ type: "split_clip", clipId: "a", at: 8, newClipId: "a2" }]);
    expect(clipOf(project, "a")).toMatchObject({ timelineStart: 5, sourceStart: 10, sourceEnd: 13 });
    expect(clipOf(project, "a2")).toMatchObject({ timelineStart: 8, sourceStart: 13, sourceEnd: 20 });
  });

  it("refuses a split point outside the clip", () => {
    const project = apply(projectWithMedia(), [
      { type: "add_video_clip", mediaId: "media_demo", sourceStart: 0, sourceEnd: 10, id: "a" },
    ]);
    expect(() => apply(project, [{ type: "split_clip", clipId: "a", at: 10 }])).toThrow(OperationError);
  });

  it("deletes a clip", () => {
    let project = apply(projectWithMedia(), [
      { type: "add_video_clip", mediaId: "media_demo", sourceStart: 0, sourceEnd: 10, id: "a" },
    ]);
    project = apply(project, [{ type: "delete_clip", clipId: "a" }]);
    expect(findClip(project, "a")).toBeUndefined();
  });
});

describe("colour", () => {
  it("merges partial colour adjustments into the clip", () => {
    let project = apply(projectWithMedia(), [
      { type: "add_video_clip", mediaId: "media_demo", sourceStart: 0, sourceEnd: 10, id: "a" },
    ]);
    project = apply(project, [{ type: "set_color", clipId: "a", color: { saturation: 1.4 } }]);
    project = apply(project, [{ type: "set_color", clipId: "a", color: { temperature: 30 } }]);
    expect(clipOf(project, "a")).toMatchObject({ color: { saturation: 1.4, temperature: 30, contrast: 1 } });
  });

  it("applies a named preset, replacing earlier adjustments", () => {
    let project = apply(projectWithMedia(), [
      { type: "add_video_clip", mediaId: "media_demo", sourceStart: 0, sourceEnd: 10, id: "a" },
      { type: "set_color", clipId: "a", color: { hue: 90 } },
    ]);
    project = apply(project, [{ type: "apply_color_preset", clipId: "a", preset: "black_and_white" }]);
    expect(clipOf(project, "a")).toMatchObject({ color: { saturation: 0, hue: 0 } });
  });

  it("refuses colour on a text clip", () => {
    const project = apply(projectWithMedia(), [
      { type: "add_text_clip", text: "Hi", timelineStart: 0, duration: 2, id: "t" },
    ]);
    expect(() => apply(project, [{ type: "set_color", clipId: "t", color: { hue: 10 } }])).toThrow(/video/);
  });
});

describe("transform", () => {
  it("gives new video, text and scene clips the identity transform", () => {
    const project = apply(projectWithMedia(), [
      { type: "add_video_clip", mediaId: "media_demo", sourceStart: 0, sourceEnd: 10, id: "v" },
      { type: "add_text_clip", text: "Hi", timelineStart: 0, duration: 2, id: "t" },
      { type: "add_scene_clip", sceneId: "title-card", duration: 3, id: "s" },
    ]);
    for (const id of ["v", "t", "s"]) expect(clipOf(project, id)).toMatchObject({ transform: IDENTITY_TRANSFORM });
  });

  it("loads clips saved without a transform with the identity transform", () => {
    const project = apply(projectWithMedia(), [
      { type: "add_video_clip", mediaId: "media_demo", sourceStart: 0, sourceEnd: 10, id: "v" },
      { type: "add_scene_clip", sceneId: "title-card", duration: 3, id: "s" },
    ]);
    const old = JSON.parse(JSON.stringify(project));
    for (const track of old.tracks) for (const clip of track.clips) delete clip.transform;
    const loaded = ProjectSchema.parse(old);
    expect(clipOf(loaded, "v")).toMatchObject({ transform: IDENTITY_TRANSFORM });
    expect(clipOf(loaded, "s")).toMatchObject({ transform: IDENTITY_TRANSFORM });
  });

  it("merges a partial transform into the clip", () => {
    let project = apply(projectWithMedia(), [
      { type: "add_scene_clip", sceneId: "title-card", duration: 3, id: "s" },
    ]);
    project = apply(project, [{ type: "set_transform", clipId: "s", transform: { scale: 0.4, x: 500 } }]);
    project = apply(project, [{ type: "set_transform", clipId: "s", transform: { opacity: 0.8, y: -200 } }]);
    expect(clipOf(project, "s")).toMatchObject({ transform: { x: 500, y: -200, scale: 0.4, opacity: 0.8 } });
  });

  it("merges into a clip saved without a transform", () => {
    const project = apply(projectWithMedia(), [{ type: "add_text_clip", text: "Hi", timelineStart: 0, duration: 2, id: "t" }]);
    const old = JSON.parse(JSON.stringify(project));
    for (const track of old.tracks) for (const clip of track.clips) delete clip.transform;
    const next = apply(old, [{ type: "set_transform", clipId: "t", transform: { opacity: 0.5 } }]);
    expect(clipOf(next, "t")).toMatchObject({ transform: { ...IDENTITY_TRANSFORM, opacity: 0.5 } });
  });

  it("refuses a transform on an audio clip", () => {
    const project = apply(projectWithMedia(), [
      { type: "add_audio_clip", mediaId: "media_demo", sourceStart: 0, sourceEnd: 10, id: "a" },
    ]);
    expect(() => apply(project, [{ type: "set_transform", clipId: "a", transform: { scale: 2 } }])).toThrow(
      /audio clip/,
    );
  });

  it("refuses values out of range", () => {
    const project = apply(projectWithMedia(), [{ type: "add_text_clip", text: "Hi", timelineStart: 0, duration: 2, id: "t" }]);
    expect(() => apply(project, [{ type: "set_transform", clipId: "t", transform: { opacity: 1.5 } }])).toThrow(
      OperationError,
    );
    expect(() => apply(project, [{ type: "set_transform", clipId: "t", transform: { scale: 0 } }])).toThrow(
      OperationError,
    );
  });

  it("keeps the transform on both halves of a split clip", () => {
    let project = apply(projectWithMedia(), [
      { type: "add_video_clip", mediaId: "media_demo", sourceStart: 0, sourceEnd: 10, id: "v" },
      { type: "set_transform", clipId: "v", transform: { scale: 0.5 } },
    ]);
    project = apply(project, [{ type: "split_clip", clipId: "v", at: 4, newClipId: "v2" }]);
    expect(clipOf(project, "v2")).toMatchObject({ transform: { scale: 0.5 } });
  });
});

describe("text and captions", () => {
  it("adds a caption and edits its text and style", () => {
    let project = apply(projectWithMedia(), [
      { type: "add_text_clip", text: "Kubernetes automatically scales workloads", timelineStart: 1, duration: 4, id: "c1" },
    ]);
    project = apply(project, [
      { type: "update_text", clipId: "c1", text: "Kubernetes scales workloads", style: { position: "top" } },
    ]);
    expect(clipOf(project, "c1")).toMatchObject({
      text: "Kubernetes scales workloads",
      style: { position: "top", fontSize: 56 },
    });
  });

  it("replaces captions in a time range and keeps the others", () => {
    let project = apply(projectWithMedia(), [
      { type: "add_text_clip", text: "keep", timelineStart: 20, duration: 2 },
      { type: "add_text_clip", text: "old", timelineStart: 1, duration: 2 },
    ]);
    project = apply(project, [
      {
        type: "set_captions",
        trackId: "captions_1",
        replaceFrom: 0,
        replaceTo: 10,
        captions: [
          { text: "hello there", start: 0.5, end: 1.5 },
          { text: "general", start: 1.5, end: 2.2 },
        ],
      },
    ]);
    const texts = project.tracks.find((t) => t.id === "captions_1")!.clips.map((c) => (c.kind === "text" ? c.text : ""));
    expect(texts.sort()).toEqual(["general", "hello there", "keep"]);
  });
});

describe("scenes", () => {
  it("adds a scene clip with props and merges prop updates", () => {
    let project = apply(projectWithMedia(), [
      { type: "add_scene_clip", sceneId: "title-card", duration: 3, props: { title: "Intro" }, id: "s" },
    ]);
    project = apply(project, [{ type: "set_scene_props", clipId: "s", props: { subtitle: "Part 1" } }]);
    expect(clipOf(project, "s")).toMatchObject({ props: { title: "Intro", subtitle: "Part 1" } });
  });

  it("trims a scene clip by duration", () => {
    let project = apply(projectWithMedia(), [
      { type: "add_scene_clip", sceneId: "title-card", duration: 5, id: "s" },
    ]);
    project = apply(project, [{ type: "trim_clip", clipId: "s", duration: 3 }]);
    expect(clipOf(project, "s")).toMatchObject({ duration: 3 });
  });
});

describe("tracks", () => {
  it("removes a track with its clips", () => {
    let project = apply(projectWithMedia(), [{ type: "add_track", trackType: "audio", id: "audio_2" }]);
    project = apply(project, [{ type: "remove_track", trackId: "audio_2" }]);
    expect(project.tracks.some((t) => t.id === "audio_2")).toBe(false);
  });

  it("refuses a media clip after its media is removed", () => {
    let project = apply(projectWithMedia(), [
      { type: "add_video_clip", mediaId: "media_demo", sourceStart: 0, sourceEnd: 10 },
    ]);
    expect(() => apply(project, [{ type: "remove_media", mediaId: "media_demo" }])).toThrow(/in use/);
  });
});

describe("rename_project", () => {
  it("sets the project name, trimmed", () => {
    const renamed = applyOperations(createEmptyProject("p1"), [{ type: "rename_project", name: "  Holiday cut  " }]);
    expect(renamed.name).toBe("Holiday cut");
  });

  it("refuses an empty name", () => {
    expect(() => applyOperations(createEmptyProject("p1"), [{ type: "rename_project", name: "   " }])).toThrow(OperationError);
  });

  it("loads a project file saved before projects had names", () => {
    const { name: _name, ...legacy } = createEmptyProject("p1");
    expect(ProjectSchema.parse(legacy).name).toBe("Untitled project");
  });
});
