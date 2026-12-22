/**
 * Top bar: edit actions on the left; job progress, version and last change in
 * the middle; snapping and panel toggles on the right.
 */
import { api } from "../api";
import type { EditFn } from "../App";
import type { Bindings } from "../keybindings";
import type { LayoutState, PanelId } from "../layout";
import { withShortcut } from "../useKeybindings";
import type { EditorState } from "../useEditor";
import {
  BottomPanelIcon,
  DeleteIcon,
  ExportIcon,
  InspectorIcon,
  MagnetIcon,
  RedoIcon,
  SidebarIcon,
  SplitIcon,
  UndoIcon,
} from "./icons";

interface ToolbarProps {
  editor: EditorState;
  selectedClipId: string | null;
  currentTime: number;
  edit: EditFn;
  onError: (error: unknown) => void;
  bindings: Bindings;
  layout: LayoutState;
  onTogglePanel: (panel: PanelId) => void;
  snapEnabled: boolean;
  onToggleSnap: () => void;
}

export function Toolbar(props: ToolbarProps) {
  const { editor, selectedClipId, currentTime, edit, onError, bindings, layout, onTogglePanel, snapEnabled, onToggleSnap } =
    props;
  const { project, lastChange, jobs, connected } = editor;
  const runningJobs = jobs.filter((job) => job.status === "running");
  const lastExport = [...jobs].reverse().find((job) => job.kind === "export");

  return (
    <div className="toolbar">
      <strong className="brand">AI Video Editor</strong>
      <span className="project-name" data-testid="project-name" title="Open project">
        {project?.name}
      </span>
      <div className="tool-group">
        <button className="icon-button" aria-label="Undo" title={withShortcut("Undo", bindings, "edit.undo")} onClick={() => api.undo().catch(onError)}>
          <UndoIcon />
        </button>
        <button className="icon-button" aria-label="Redo" title={withShortcut("Redo", bindings, "edit.redo")} onClick={() => api.redo().catch(onError)}>
          <RedoIcon />
        </button>
        <span className="tool-divider" />
        <button
          className="icon-button"
          aria-label="Split"
          disabled={!selectedClipId}
          onClick={() => edit([{ type: "split_clip", clipId: selectedClipId, at: Math.round(currentTime * 100) / 100 }])}
          title={withShortcut("Split at playhead", bindings, "clip.split")}
        >
          <SplitIcon />
        </button>
        <button
          className="icon-button"
          aria-label="Delete"
          disabled={!selectedClipId}
          onClick={() => edit([{ type: "delete_clip", clipId: selectedClipId }])}
          title={withShortcut("Delete clip", bindings, "clip.delete")}
        >
          <DeleteIcon />
        </button>
        <span className="tool-divider" />
        <button
          className={snapEnabled ? "icon-button toggle-on" : "icon-button"}
          aria-label="Snapping"
          aria-pressed={snapEnabled}
          onClick={onToggleSnap}
          title={withShortcut(snapEnabled ? "Snapping on" : "Snapping off", bindings, "timeline.toggleSnap")}
        >
          <MagnetIcon />
        </button>
      </div>
      <span className="spacer" />
      {runningJobs.map((job) => (
        <span key={job.id} className="job">
          {job.kind === "export" ? "Exporting" : "Captions"}: {job.message ? `${job.message} ` : ""}
          {Math.round(job.progress * 100)}%
        </span>
      ))}
      {lastExport?.status === "done" && lastExport.url && (
        <a className="job" href={lastExport.url} download>
          Download export
        </a>
      )}
      {lastExport?.status === "error" && <span className="job error">Export failed: {lastExport.message}</span>}
      <span className="version" data-testid="version">
        v{project?.version}
        {lastChange && (
          <>
            {" · "}
            <span className={lastChange.actor.startsWith("agent") ? "actor agent" : "actor"}>
              {lastChange.actor.startsWith("agent") ? "agent" : lastChange.actor}
            </span>
            {`: ${lastChange.summary}`}
          </>
        )}
      </span>
      <span className={connected ? "status online" : "status offline"} title={connected ? "Live" : "Reconnecting"} />
      <div className="tool-group">
        <button
          className={layout.sidebar.open ? "icon-button toggle-on" : "icon-button"}
          aria-label="Toggle side panel"
          aria-pressed={layout.sidebar.open}
          title={withShortcut("Toggle side panel", bindings, "view.toggleSidebar")}
          onClick={() => onTogglePanel("sidebar")}
        >
          <SidebarIcon filled={layout.sidebar.open} />
        </button>
        <button
          className={layout.timeline.open ? "icon-button toggle-on" : "icon-button"}
          aria-label="Toggle timeline"
          aria-pressed={layout.timeline.open}
          title={withShortcut("Toggle timeline", bindings, "view.toggleTimeline")}
          onClick={() => onTogglePanel("timeline")}
        >
          <BottomPanelIcon filled={layout.timeline.open} />
        </button>
        <button
          className={layout.inspector.open ? "icon-button toggle-on" : "icon-button"}
          aria-label="Toggle inspector"
          aria-pressed={layout.inspector.open}
          title={withShortcut("Toggle inspector", bindings, "view.toggleInspector")}
          onClick={() => onTogglePanel("inspector")}
        >
          <InspectorIcon filled={layout.inspector.open} />
        </button>
      </div>
      <button className="primary" onClick={() => api.startExport().catch(onError)}>
        <ExportIcon /> Export
      </button>
    </div>
  );
}
