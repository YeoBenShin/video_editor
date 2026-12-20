/**
 * Timeline snapping. Pure: given where a clip would land, the snap targets and
 * a tolerance, returns where it lands after snapping and the target it
 * snapped to. Snapped values are the exact target time; only unsnapped values
 * are rounded to 0.01 s.
 */
import { clipDuration, type Project } from "../shared/project";

export type SnapMode = "move" | "trim-start" | "trim-end";

export interface SnapLimits {
  minStart?: number;
  maxStart?: number;
  minDuration?: number;
  maxDuration?: number;
}

export interface SnapInput {
  mode: SnapMode;
  /** Candidate start in seconds. */
  start: number;
  /** Candidate duration in seconds. */
  duration: number;
  targets: number[];
  /** Largest distance in seconds that still snaps. */
  tolerance: number;
  limits?: SnapLimits;
}

export interface SnapResult {
  start: number;
  duration: number;
  /** The target time the clip snapped to, or null. */
  snappedTo: number | null;
}

/** Time 0, the playhead and the start and end of every clip except `ignoreClipId`. */
export function snapTargets(project: Project, playhead: number, ignoreClipId?: string): number[] {
  const targets = new Set<number>([0, playhead]);
  for (const track of project.tracks) {
    for (const clip of track.clips) {
      if (clip.id === ignoreClipId) continue;
      targets.add(clip.timelineStart);
      targets.add(clip.timelineStart + clipDuration(clip));
    }
  }
  return [...targets];
}

export function snapClip(input: SnapInput): SnapResult {
  const { mode, start, duration, targets, tolerance } = input;
  const minStart = input.limits?.minStart ?? 0;
  const maxStart = input.limits?.maxStart ?? Number.POSITIVE_INFINITY;
  const minDuration = input.limits?.minDuration ?? 0;
  const maxDuration = input.limits?.maxDuration ?? Number.POSITIVE_INFINITY;
  const end = start + duration;
  const startFits = (value: number) => value >= minStart - 1e-9 && value <= maxStart + 1e-9;
  const durationFits = (value: number) => value >= minDuration - 1e-9 && value <= maxDuration + 1e-9;

  let best: SnapResult | null = null;
  let bestDistance = tolerance;
  const consider = (distance: number, result: SnapResult) => {
    if (distance <= bestDistance && (best === null || distance < bestDistance)) {
      best = result;
      bestDistance = distance;
    }
  };

  for (const target of targets) {
    if (mode === "move") {
      if (startFits(target)) consider(Math.abs(target - start), { start: target, duration, snappedTo: target });
      if (startFits(target - duration)) {
        consider(Math.abs(target - end), { start: target - duration, duration, snappedTo: target });
      }
    } else if (mode === "trim-start") {
      if (startFits(target) && durationFits(end - target)) {
        consider(Math.abs(target - start), { start: target, duration: end - target, snappedTo: target });
      }
    } else if (durationFits(target - start)) {
      consider(Math.abs(target - end), { start, duration: target - start, snappedTo: target });
    }
  }
  if (best) return best;

  if (mode === "move") return { start: clamp(roundTime(start), minStart, maxStart), duration, snappedTo: null };
  if (mode === "trim-start") {
    const lowest = Math.max(minStart, end - maxDuration);
    const highest = Math.min(maxStart, end - minDuration);
    const snapped = clamp(roundTime(start), lowest, highest);
    return { start: snapped, duration: end - snapped, snappedTo: null };
  }
  return { start, duration: clamp(roundTime(duration), minDuration, maxDuration), snappedTo: null };
}

export function roundTime(seconds: number): number {
  return Math.round(seconds * 100) / 100;
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}
