/** The editor page: toolbar, media bin, preview, properties, chat and timeline. */
import type { PlayerRef } from "@remotion/player";
import { useCallback, useEffect, useRef, useState } from "react";
import { findClip } from "../shared/project";
import { api } from "./api";
import { ChatPanel } from "./components/ChatPanel";
import { MediaBin } from "./components/MediaBin";
import { Preview } from "./components/Preview";
import { PropertiesPanel } from "./components/PropertiesPanel";
import { Timeline } from "./components/Timeline";
import { Toolbar } from "./components/Toolbar";
import { useEditor } from "./useEditor";

export type EditFn = (operations: unknown[]) => Promise<boolean>;

export function App() {
  const editor = useEditor();
  const playerRef = useRef<PlayerRef>(null);
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const { project } = editor;

  const report = useCallback((caught: unknown) => {
    setError(caught instanceof Error ? caught.message : String(caught));
  }, []);

  const edit = useCallback<EditFn>(
    async (operations) => {
      try {
        await api.applyOperations(operations);
        return true;
      } catch (caught) {
        report(caught);
        return false;
      }
    },
    [report],
  );

  const seek = useCallback(
    (seconds: number) => {
      if (!project) return;
      const time = Math.max(0, seconds);
      playerRef.current?.seekTo(Math.round(time * project.fps));
      setCurrentTime(time);
    },
    [project],
  );

  // Drop the selection when its clip is gone, e.g. deleted by the agent.
  useEffect(() => {
    if (project && selectedClipId && !findClip(project, selectedClipId)) setSelectedClipId(null);
  }, [project, selectedClipId]);

  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(() => setError(null), 6000);
    return () => clearTimeout(timer);
  }, [error]);

  useKeyboardShortcuts({ selectedClipId, currentTime, edit, report, playerRef });

  if (!project) return <div className="loading">Connecting to the editor server…</div>;

  return (
    <div className="app">
      <Toolbar
        editor={editor}
        selectedClipId={selectedClipId}
        currentTime={currentTime}
        edit={edit}
        onError={report}
      />
      <MediaBin project={project} scenes={editor.scenes} currentTime={currentTime} edit={edit} onError={report} />
      <Preview
        project={project}
        playerRef={playerRef}
        onTimeChange={setCurrentTime}
      />
      <div className="side">
        <PropertiesPanel
          project={project}
          scenes={editor.scenes}
          selectedClipId={selectedClipId}
          edit={edit}
          onError={report}
        />
        <ChatPanel chat={editor.chat} onError={report} />
      </div>
      <Timeline
        project={project}
        scenes={editor.scenes}
        selectedClipId={selectedClipId}
        onSelect={setSelectedClipId}
        currentTime={currentTime}
        onSeek={seek}
        agentTouchedClipIds={editor.agentTouchedClipIds}
        edit={edit}
      />
      {error && (
        <div className="toast" role="alert" onClick={() => setError(null)}>
          {error}
        </div>
      )}
    </div>
  );
}

interface ShortcutContext {
  selectedClipId: string | null;
  currentTime: number;
  edit: EditFn;
  report: (error: unknown) => void;
  playerRef: React.RefObject<PlayerRef | null>;
}

/** Space plays, Delete removes, S splits at the playhead, Cmd/Ctrl+Z undoes, Shift too redoes. */
function useKeyboardShortcuts(context: ShortcutContext) {
  const latest = useRef(context);
  latest.current = context;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (target.closest("input, textarea, select, [contenteditable]")) return;
      const { selectedClipId, currentTime, edit, report, playerRef } = latest.current;
      const command = event.metaKey || event.ctrlKey;
      if (command && event.key.toLowerCase() === "z") {
        event.preventDefault();
        (event.shiftKey ? api.redo() : api.undo()).catch(report);
      } else if (event.key === " ") {
        event.preventDefault();
        playerRef.current?.toggle();
      } else if ((event.key === "Delete" || event.key === "Backspace") && selectedClipId) {
        event.preventDefault();
        void edit([{ type: "delete_clip", clipId: selectedClipId }]);
      } else if (event.key.toLowerCase() === "s" && !command && selectedClipId) {
        event.preventDefault();
        void edit([{ type: "split_clip", clipId: selectedClipId, at: currentTime }]);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
