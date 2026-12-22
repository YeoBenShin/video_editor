/**
 * Holds slider values that the preview shows before the server has them.
 * `preview` sets a value during a drag; `commit` sends the operations once and
 * keeps the value until the pushed project holds it.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Project } from "../shared/project";
import type { EditFn } from "./App";
import {
  markCommitted,
  removeOverride,
  setOverride,
  settleOverrides,
  withPreviewOverrides,
  type OverrideGroup,
  type PreviewOverrides,
} from "./previewOverrides";

export interface PreviewControl {
  preview: (clipId: string, group: OverrideGroup, key: string, value: number) => void;
  /** Sends `operations` (none: drops the override). On failure the override is dropped. */
  commit: (clipId: string, group: OverrideGroup, key: string, operations: unknown[]) => void;
}

export function usePreviewOverrides(project: Project | null, edit: EditFn) {
  const [overrides, setOverrides] = useState<PreviewOverrides>({});

  useEffect(() => {
    if (project) setOverrides((current) => settleOverrides(project, current));
  }, [project]);

  const preview = useCallback<PreviewControl["preview"]>((clipId, group, key, value) => {
    setOverrides((current) => setOverride(current, { clipId, group, key, value, committed: false }));
  }, []);

  const commit = useCallback<PreviewControl["commit"]>(
    (clipId, group, key, operations) => {
      if (operations.length === 0) {
        setOverrides((current) => removeOverride(current, clipId, group, key));
        return;
      }
      setOverrides((current) => markCommitted(current, clipId, group, key));
      void edit(operations).then((ok) => {
        if (!ok) setOverrides((current) => removeOverride(current, clipId, group, key));
      });
    },
    [edit],
  );

  const control = useMemo<PreviewControl>(() => ({ preview, commit }), [preview, commit]);
  const shownProject = useMemo(() => (project ? withPreviewOverrides(project, overrides) : null), [project, overrides]);
  return { shownProject, control };
}
