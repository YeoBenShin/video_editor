import { describe, expect, it } from "vitest";
import { createEmptyProject, IDENTITY_TRANSFORM, NEUTRAL_COLOR, type Project } from "../src/shared/project";
import {
  markCommitted,
  removeOverride,
  setOverride,
  settleOverrides,
  withPreviewOverrides,
  type PreviewOverride,
} from "../src/web/previewOverrides";

function project(): Project {
  const p = createEmptyProject("p");
  p.media.push({ id: "m", fileName: "a.mp4", duration: 10, hasVideo: true, hasAudio: true } as never);
  const videoTrack = p.tracks.find((t) => t.type === "video")!;
  videoTrack.clips.push({
    id: "v",
    kind: "video",
    mediaId: "m",
    sourceStart: 0,
    sourceEnd: 5,
    timelineStart: 0,
    volume: 1,
    color: { ...NEUTRAL_COLOR, exposure: -2 },
    transform: { ...IDENTITY_TRANSFORM },
  });
  const sceneTrack = p.tracks.find((t) => t.type === "scene")!;
  sceneTrack.clips.push({ id: "s", kind: "scene", sceneId: "x", timelineStart: 0, duration: 2, props: {}, transform: { ...IDENTITY_TRANSFORM } });
  return p;
}

const exposure = (value: number, committed = false): PreviewOverride => ({
  clipId: "v",
  group: "color",
  key: "exposure",
  value,
  committed,
});

function clip(p: Project, id: string) {
  return p.tracks.flatMap((t) => t.clips).find((c) => c.id === id) as never as {
    color: { exposure: number; contrast: number };
    transform: { scale: number; opacity: number };
  };
}

describe("withPreviewOverrides", () => {
  it("returns the same project when there are no overrides", () => {
    const p = project();
    expect(withPreviewOverrides(p, {})).toBe(p);
  });

  it("merges a colour value into the clip and leaves the input unchanged", () => {
    const p = project();
    const shown = withPreviewOverrides(p, setOverride({}, exposure(1.5)));
    expect(clip(shown, "v").color.exposure).toBe(1.5);
    expect(clip(shown, "v").color.contrast).toBe(NEUTRAL_COLOR.contrast);
    expect(clip(p, "v").color.exposure).toBe(-2);
  });

  it("merges transform values into scene clips", () => {
    const p = project();
    let overrides = setOverride({}, { clipId: "s", group: "transform", key: "scale", value: 0.5, committed: false });
    overrides = setOverride(overrides, { clipId: "s", group: "transform", key: "opacity", value: 0.3, committed: false });
    const shown = withPreviewOverrides(p, overrides);
    expect(clip(shown, "s").transform).toEqual({ ...IDENTITY_TRANSFORM, scale: 0.5, opacity: 0.3 });
  });

  it("ignores overrides for missing clips and clips without the group", () => {
    const p = project();
    const overrides = setOverride({}, { clipId: "gone", group: "color", key: "exposure", value: 1, committed: false });
    expect(withPreviewOverrides(p, overrides)).toEqual(p);
    const sceneColour = setOverride({}, { clipId: "s", group: "color", key: "exposure", value: 1, committed: false });
    expect(withPreviewOverrides(p, sceneColour)).toEqual(p);
  });
});

describe("settleOverrides", () => {
  it("keeps an override that is not committed, even when the project has the value", () => {
    const overrides = setOverride({}, exposure(-2));
    expect(settleOverrides(project(), overrides)).toBe(overrides);
  });

  it("keeps a committed override until the project has the committed value", () => {
    const overrides = markCommitted(setOverride({}, exposure(1.5)), "v", "color", "exposure");
    expect(settleOverrides(project(), overrides)).toBe(overrides);
    const pushed = project();
    clip(pushed, "v").color.exposure = 1.5;
    expect(settleOverrides(pushed, overrides)).toEqual({});
  });

  it("drops a committed override whose clip is gone", () => {
    const overrides = markCommitted(setOverride({}, { ...exposure(1), clipId: "gone" }), "gone", "color", "exposure");
    expect(settleOverrides(project(), overrides)).toEqual({});
  });
});

describe("removeOverride", () => {
  it("removes one override", () => {
    const overrides = setOverride(setOverride({}, exposure(1)), { ...exposure(1), key: "contrast" });
    expect(Object.keys(removeOverride(overrides, "v", "color", "exposure"))).toEqual(["v:color:contrast"]);
  });
});
