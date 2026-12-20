/** Top bar: undo/redo, split/delete, export, version and who made the last change. */
import { api } from "../api";
import type { EditFn } from "../App";
import type { EditorState } from "../useEditor";

interface ToolbarProps {
  editor: EditorState;
  selectedClipId: string | null;
  currentTime: number;
  edit: EditFn;
  onError: (error: unknown) => void;
}

export function Toolbar({ editor, selectedClipId, currentTime, edit, onError }: ToolbarProps) {
  const { project, lastChange, jobs, connected } = editor;
  const runningJobs = jobs.filter((job) => job.status === "running");
  const lastExport = [...jobs].reverse().find((job) => job.kind === "export");

  return (
    <div className="toolbar">
      <strong className="brand">AI Video Editor</strong>
      <button onClick={() => api.undo().catch(onError)} title="Undo (Cmd+Z)">
        Undo
      </button>
      <button onClick={() => api.redo().catch(onError)} title="Redo (Cmd+Shift+Z)">
        Redo
      </button>
      <button
        disabled={!selectedClipId}
        onClick={() => edit([{ type: "split_clip", clipId: selectedClipId, at: Math.round(currentTime * 100) / 100 }])}
        title="Split at playhead (S)"
      >
        Split
      </button>
      <button
        disabled={!selectedClipId}
        onClick={() => edit([{ type: "delete_clip", clipId: selectedClipId }])}
        title="Delete (Delete key)"
      >
        Delete
      </button>
      <button onClick={() => api.startExport().catch(onError)}>Export MP4</button>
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
    </div>
  );
}
