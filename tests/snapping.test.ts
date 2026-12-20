import { describe, expect, it } from "vitest";
import { createEmptyProject, IDENTITY_TRANSFORM } from "../src/shared/project";
import { snapClip, snapTargets } from "../src/web/snapping";

describe("snapClip move", () => {
  const targets = [0, 10, 19.667];

  it("snaps the start to a target within tolerance", () => {
    expect(snapClip({ mode: "move", start: 19.7, duration: 3, targets, tolerance: 0.1 })).toEqual({
      start: 19.667,
      duration: 3,
      snappedTo: 19.667,
    });
  });

  it("snaps the end to a target within tolerance", () => {
    const result = snapClip({ mode: "move", start: 7.05, duration: 3, targets, tolerance: 0.1 });
    expect(result.start + result.duration).toBeCloseTo(10, 9);
    expect(result.snappedTo).toBe(10);
  });

  it("start snap wins when the end is not near a target", () => {
    const result = snapClip({ mode: "move", start: 10.04, duration: 2.5, targets, tolerance: 0.1 });
    expect(result).toEqual({ start: 10, duration: 2.5, snappedTo: 10 });
  });

  it("picks the nearer of start snap and end snap by real distance", () => {
    // start is 0.08 from 10, end is 0.02 from 19.667
    const result = snapClip({ mode: "move", start: 10.08, duration: 9.607, targets, tolerance: 0.1 });
    expect(result.snappedTo).toBe(19.667);
    expect(result.start + result.duration).toBeCloseTo(19.667, 9);
    const near = snapClip({ mode: "move", start: 10.01, duration: 5, targets, tolerance: 0.1 });
    expect(near.snappedTo).toBe(10);
  });

  it("snaps flush when a clip overlaps a target by a little", () => {
    // end at 10.05 overlaps a clip starting at 10
    const result = snapClip({ mode: "move", start: 7.05, duration: 3, targets, tolerance: 0.1 });
    expect(result.start + result.duration).toBeLessThanOrEqual(10 + 1e-9);
  });

  it("keeps the exact target time, not a rounded one", () => {
    expect(snapClip({ mode: "move", start: 19.64, duration: 1, targets, tolerance: 0.1 }).start).toBe(19.667);
  });

  it("rounds an unsnapped start to 0.01 s", () => {
    expect(snapClip({ mode: "move", start: 14.12345, duration: 1, targets, tolerance: 0.1 })).toEqual({
      start: 14.12,
      duration: 1,
      snappedTo: null,
    });
  });

  it("never returns a start below 0", () => {
    expect(snapClip({ mode: "move", start: -3, duration: 1, targets: [], tolerance: 0.1 }).start).toBe(0);
  });

  it("ignores targets out of tolerance", () => {
    expect(snapClip({ mode: "move", start: 5, duration: 1, targets, tolerance: 0.1 }).snappedTo).toBeNull();
  });
});

describe("snapClip trim", () => {
  const targets = [0, 10, 19.667];

  it("trim-end snaps the end and keeps the start", () => {
    const result = snapClip({ mode: "trim-end", start: 15, duration: 4.7, targets, tolerance: 0.1 });
    expect(result.start).toBe(15);
    expect(result.start + result.duration).toBeCloseTo(19.667, 9);
    expect(result.snappedTo).toBe(19.667);
  });

  it("trim-start snaps the start and keeps the end", () => {
    const result = snapClip({ mode: "trim-start", start: 9.95, duration: 5.05, targets, tolerance: 0.1 });
    expect(result.start).toBe(10);
    expect(result.start + result.duration).toBeCloseTo(15, 9);
    expect(result.snappedTo).toBe(10);
  });

  it("trim-end rounds an unsnapped end", () => {
    expect(snapClip({ mode: "trim-end", start: 2, duration: 3.456, targets, tolerance: 0.1 })).toEqual({
      start: 2,
      duration: 3.46,
      snappedTo: null,
    });
  });

  it("does not snap to a target outside the limits", () => {
    // trim-end longer than the media allows
    const result = snapClip({
      mode: "trim-end",
      start: 15,
      duration: 4.7,
      targets,
      tolerance: 0.1,
      limits: { maxDuration: 4.6 },
    });
    expect(result.snappedTo).toBeNull();
    expect(result.duration).toBe(4.6);
  });

  it("trim-start clamps to the earliest start", () => {
    const result = snapClip({
      mode: "trim-start",
      start: 1,
      duration: 9,
      targets,
      tolerance: 0.1,
      limits: { minStart: 3 },
    });
    expect(result).toEqual({ start: 3, duration: 7, snappedTo: null });
  });

  it("keeps a minimum duration", () => {
    const result = snapClip({
      mode: "trim-end",
      start: 2,
      duration: -1,
      targets: [],
      tolerance: 0.1,
      limits: { minDuration: 0.1 },
    });
    expect(result.duration).toBe(0.1);
  });
});

describe("snapTargets", () => {
  it("lists 0, the playhead and the edges of other clips", () => {
    const project = createEmptyProject("p");
    project.tracks[0]!.clips.push(
      { id: "a", kind: "scene", sceneId: "x", timelineStart: 2, duration: 3, props: {}, transform: IDENTITY_TRANSFORM },
      { id: "b", kind: "scene", sceneId: "x", timelineStart: 6, duration: 1, props: {}, transform: IDENTITY_TRANSFORM },
    );
    expect(snapTargets(project, 4.5, "b").sort((x, y) => x - y)).toEqual([0, 2, 4.5, 5]);
    expect(snapTargets(project, 4.5).sort((x, y) => x - y)).toEqual([0, 2, 4.5, 5, 6, 7]);
  });
});
