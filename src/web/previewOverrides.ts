/**
 * Preview overrides: slider values shown in the preview before (and while) the
 * server applies them. Pure. The preview renders `withPreviewOverrides(project,
 * overrides)`. A committed override stays until the pushed project holds its
 * value, then `settleOverrides` removes it.
 */
import type { Clip, ColorAdjustments, ClipTransform, Project } from "../shared/project";

export type OverrideGroup = "color" | "transform";

export interface PreviewOverride {
  clipId: string;
  group: OverrideGroup;
  /** A key of ColorAdjustments or ClipTransform. */
  key: string;
  value: number;
  /** True once the operation for this value was sent. */
  committed: boolean;
}

/** Keyed by `clipId:group:key`. */
export type PreviewOverrides = Readonly<Record<string, PreviewOverride>>;

export function overrideKey(clipId: string, group: OverrideGroup, key: string): string {
  return `${clipId}:${group}:${key}`;
}

export function setOverride(overrides: PreviewOverrides, override: PreviewOverride): PreviewOverrides {
  return { ...overrides, [overrideKey(override.clipId, override.group, override.key)]: override };
}

export function removeOverride(overrides: PreviewOverrides, clipId: string, group: OverrideGroup, key: string): PreviewOverrides {
  const id = overrideKey(clipId, group, key);
  if (!(id in overrides)) return overrides;
  const { [id]: _removed, ...rest } = overrides;
  return rest;
}

export function markCommitted(overrides: PreviewOverrides, clipId: string, group: OverrideGroup, key: string): PreviewOverrides {
  const id = overrideKey(clipId, group, key);
  const override = overrides[id];
  if (!override || override.committed) return overrides;
  return { ...overrides, [id]: { ...override, committed: true } };
}

/** The project with every override's value merged into its clip. Returns `project` itself when nothing applies. */
export function withPreviewOverrides(project: Project, overrides: PreviewOverrides): Project {
  const byClip = new Map<string, PreviewOverride[]>();
  for (const override of Object.values(overrides)) {
    byClip.set(override.clipId, [...(byClip.get(override.clipId) ?? []), override]);
  }
  if (byClip.size === 0) return project;
  let changed = false;
  const tracks = project.tracks.map((track) => {
    let trackChanged = false;
    const clips = track.clips.map((clip) => {
      const clipOverrides = byClip.get(clip.id);
      if (!clipOverrides) return clip;
      const next = applyToClip(clip, clipOverrides);
      if (next !== clip) trackChanged = true;
      return next;
    });
    if (!trackChanged) return track;
    changed = true;
    return { ...track, clips };
  });
  return changed ? { ...project, tracks } : project;
}

/** Removes committed overrides whose value the project now holds, or whose clip is gone. */
export function settleOverrides(project: Project, overrides: PreviewOverrides): PreviewOverrides {
  let result = overrides;
  for (const [id, override] of Object.entries(overrides)) {
    if (!override.committed) continue;
    const current = currentValue(project, override);
    if (current === undefined || Math.abs(current - override.value) < 1e-9) {
      const { [id]: _removed, ...rest } = result;
      result = rest;
    }
  }
  return result;
}

function applyToClip(clip: Clip, overrides: PreviewOverride[]): Clip {
  let color: ColorAdjustments | undefined;
  let transform: ClipTransform | undefined;
  for (const override of overrides) {
    if (override.group === "color" && clip.kind === "video") {
      color = { ...(color ?? clip.color), [override.key]: override.value };
    } else if (override.group === "transform" && clip.kind !== "audio") {
      transform = { ...(transform ?? clip.transform), [override.key]: override.value };
    }
  }
  if (!color && !transform) return clip;
  return { ...clip, ...(color ? { color } : {}), ...(transform ? { transform } : {}) } as Clip;
}

function currentValue(project: Project, override: PreviewOverride): number | undefined {
  for (const track of project.tracks) {
    const clip = track.clips.find((c) => c.id === override.clipId);
    if (!clip) continue;
    if (override.group === "color" && clip.kind === "video") return clip.color[override.key as keyof ColorAdjustments];
    if (override.group === "transform" && clip.kind !== "audio") return clip.transform[override.key as keyof ClipTransform];
    return undefined;
  }
  return undefined;
}
