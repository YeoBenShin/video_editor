/** Edit points: the times where clips start or end, for jumping the playhead. Pure. */
import { clipEnd, type Project } from "../shared/project";

/** Time closer than this to an edit point counts as on it. */
const ON_POINT = 0.01;

/** Time 0 and every clip start and end, sorted, without duplicates. */
export function editPoints(project: Project): number[] {
  const points = new Set<number>([0]);
  for (const track of project.tracks) {
    for (const clip of track.clips) {
      points.add(clip.timelineStart);
      points.add(clipEnd(clip));
    }
  }
  return [...points].sort((a, b) => a - b);
}

/** The first point after (`direction` 1) or before (-1) `time`; undefined when there is none. */
export function adjacentEditPoint(points: number[], time: number, direction: 1 | -1): number | undefined {
  if (direction === 1) return points.find((point) => point > time + ON_POINT);
  return [...points].reverse().find((point) => point < time - ON_POINT);
}
