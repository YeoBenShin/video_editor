import { describe, expect, it } from "vitest";
import { createEmptyProject, IDENTITY_TRANSFORM } from "../src/shared/project";
import { adjacentEditPoint, editPoints } from "../src/web/editPoints";

function projectWithClips() {
  const project = createEmptyProject("p");
  project.tracks[0]!.clips.push({ id: "s1", kind: "scene", sceneId: "x", timelineStart: 2, duration: 3, props: {}, transform: IDENTITY_TRANSFORM });
  project.tracks[3]!.clips.push({
    id: "t1",
    kind: "text",
    text: "hi",
    timelineStart: 4,
    duration: 4,
    style: { fontSize: 1, color: "#fff", background: "", position: "bottom", fontWeight: 700 } as never,
    transform: IDENTITY_TRANSFORM,
  });
  return project;
}

describe("editPoints", () => {
  it("lists 0 and every clip start and end once, in order", () => {
    expect(editPoints(projectWithClips())).toEqual([0, 2, 4, 5, 8]);
  });
});

describe("adjacentEditPoint", () => {
  const points = [0, 2, 4, 5, 8];
  it("finds the next and previous point", () => {
    expect(adjacentEditPoint(points, 3, 1)).toBe(4);
    expect(adjacentEditPoint(points, 3, -1)).toBe(2);
  });
  it("skips the point the playhead is on", () => {
    expect(adjacentEditPoint(points, 4, 1)).toBe(5);
    expect(adjacentEditPoint(points, 4.0001, -1)).toBe(2);
  });
  it("returns undefined past the ends", () => {
    expect(adjacentEditPoint(points, 8, 1)).toBeUndefined();
    expect(adjacentEditPoint(points, 0, -1)).toBeUndefined();
  });
});
