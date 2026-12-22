/**
 * The editor page. VS Code-style workbench: toolbar on top, activity rail and
 * side panel on the left, preview in the middle, inspector on the right,
 * timeline at the bottom. Holds selection, playhead, zoom, snapping and the
 * command handlers that keyboard shortcuts run.
 */
import type { PlayerRef } from "@remotion/player";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { findClip, projectDuration } from "../shared/project";
import { api } from "./api";
import type { CommandHandlers } from "./commands";
import { ActivityRail } from "./components/ActivityRail";
import { ChatPanel } from "./components/ChatPanel";
import { CloseIcon } from "./components/icons";
import { KeyboardShortcuts } from "./components/KeyboardShortcuts";
import { MediaSection, ScenesSection } from "./components/MediaBin";
import { ProjectsSection } from "./components/ProjectsSection";
import { Preview } from "./components/Preview";
import { PropertiesPanel } from "./components/PropertiesPanel";
import { Splitter } from "./components/Splitter";
import { MAX_PIXELS_PER_SECOND, MIN_PIXELS_PER_SECOND, Timeline } from "./components/Timeline";
import { Toolbar } from "./components/Toolbar";
import { adjacentEditPoint, editPoints } from "./editPoints";
import { useEditor } from "./useEditor";
import { useKeybindings, useShortcutDispatch, withShortcut } from "./useKeybindings";
import { useLayout } from "./useLayout";
import { usePreviewOverrides } from "./usePreviewOverrides";

export type EditFn = (operations: unknown[]) => Promise<boolean>;

const ZOOM_STEP = 1.25;

export function App() {
  const editor = useEditor();
  const playerRef = useRef<PlayerRef>(null);
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [pixelsPerSecond, setPixelsPerSecond] = useState(60);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [layout, dispatchLayout] = useLayout();
  const keybindings = useKeybindings();
  const { bindings } = keybindings;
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

  const { shownProject, control: previewControl } = usePreviewOverrides(project, edit);

  const seek = useCallback(
    (seconds: number) => {
      if (!project) return;
      const time = Math.max(0, seconds);
      playerRef.current?.seekTo(Math.round(time * project.fps));
      setCurrentTime(time);
    },
    [project],
  );

  const zoom = useCallback((value: number) => {
    setPixelsPerSecond(Math.min(MAX_PIXELS_PER_SECOND, Math.max(MIN_PIXELS_PER_SECOND, Math.round(value))));
  }, []);

  // Another project was opened: start at its beginning with nothing selected.
  const projectId = project?.id;
  useEffect(() => {
    setSelectedClipId(null);
    setCurrentTime(0);
    playerRef.current?.seekTo(0);
  }, [projectId]);

  // Drop the selection when its clip is gone, e.g. deleted by the agent.
  useEffect(() => {
    if (project && selectedClipId && !findClip(project, selectedClipId)) setSelectedClipId(null);
  }, [project, selectedClipId]);

  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(() => setError(null), 6000);
    return () => clearTimeout(timer);
  }, [error]);

  const handlers = useMemo<CommandHandlers>(() => {
    const fps = project?.fps ?? 30;
    const lastFrameTime = project ? Math.max(0, projectDuration(project) - 1 / fps) : 0;
    const jumpToEditPoint = (direction: 1 | -1) => {
      if (!project) return;
      const point = adjacentEditPoint(editPoints(project), currentTime, direction);
      if (point !== undefined) seek(Math.min(point, lastFrameTime));
    };
    const withSelection = (run: (clipId: string) => void) => () => {
      if (selectedClipId) run(selectedClipId);
    };
    return {
      "playback.togglePlay": () => playerRef.current?.toggle(),
      "playhead.previousFrame": () => seek(currentTime - 1 / fps),
      "playhead.nextFrame": () => seek(Math.min(lastFrameTime, currentTime + 1 / fps)),
      "playhead.backSecond": () => seek(currentTime - 1),
      "playhead.forwardSecond": () => seek(Math.min(lastFrameTime, currentTime + 1)),
      "playhead.start": () => seek(0),
      "playhead.end": () => seek(lastFrameTime),
      "playhead.previousEditPoint": () => jumpToEditPoint(-1),
      "playhead.nextEditPoint": () => jumpToEditPoint(1),
      "clip.split": withSelection((clipId) => void edit([{ type: "split_clip", clipId, at: currentTime }])),
      "clip.delete": withSelection((clipId) => void edit([{ type: "delete_clip", clipId }])),
      "edit.undo": () => void api.undo().catch(report),
      "edit.redo": () => void api.redo().catch(report),
      "selection.clear": () => setSelectedClipId(null),
      "timeline.toggleSnap": () => setSnapEnabled((value) => !value),
      "timeline.zoomIn": () => zoom(pixelsPerSecond * ZOOM_STEP),
      "timeline.zoomOut": () => zoom(pixelsPerSecond / ZOOM_STEP),
      "view.toggleSidebar": () => dispatchLayout({ type: "toggle", panel: "sidebar" }),
      "view.toggleInspector": () => dispatchLayout({ type: "toggle", panel: "inspector" }),
      "view.toggleTimeline": () => dispatchLayout({ type: "toggle", panel: "timeline" }),
      "view.showMedia": () => dispatchLayout({ type: "showSection", section: "media" }),
      "view.showScenes": () => dispatchLayout({ type: "showSection", section: "scenes" }),
      "view.showAssistant": () => dispatchLayout({ type: "showSection", section: "assistant" }),
      "view.showProjects": () => dispatchLayout({ type: "showSection", section: "projects" }),
      "view.keyboardShortcuts": () => setShortcutsOpen((open) => !open),
    };
  }, [project, currentTime, selectedClipId, pixelsPerSecond, seek, edit, report, zoom, dispatchLayout]);

  useShortcutDispatch(bindings, handlers, !shortcutsOpen);

  if (!project || !shownProject) return <div className="loading">Connecting to the editor server…</div>;

  const { sidebar, inspector, timeline } = layout;

  return (
    <div className="app">
      <Toolbar
        editor={editor}
        selectedClipId={selectedClipId}
        currentTime={currentTime}
        edit={edit}
        onError={report}
        bindings={bindings}
        layout={layout}
        onTogglePanel={(panel) => dispatchLayout({ type: "toggle", panel })}
        snapEnabled={snapEnabled}
        onToggleSnap={() => setSnapEnabled((value) => !value)}
      />
      <div className="workbench">
        <ActivityRail
          activeSection={sidebar.section}
          sidebarOpen={sidebar.open}
          bindings={bindings}
          onSectionClick={(section) => dispatchLayout({ type: "clickSection", section })}
          onOpenShortcuts={() => setShortcutsOpen(true)}
        />
        {/* Sections stay mounted while hidden, so a chat draft or an upload survives switching. */}
        <aside className="side-panel" style={{ width: sidebar.width }} hidden={!sidebar.open} data-testid="side-panel">
          <div className="section" hidden={sidebar.section !== "projects"}>
            <ProjectsSection projects={editor.projects} onError={report} />
          </div>
          <div className="section" hidden={sidebar.section !== "media"}>
            <MediaSection project={project} library={editor.library} edit={edit} onError={report} />
          </div>
          <div className="section" hidden={sidebar.section !== "scenes"}>
            <ScenesSection scenes={editor.scenes} currentTime={currentTime} edit={edit} />
          </div>
          <div className="section" hidden={sidebar.section !== "assistant"}>
            <ChatPanel chat={editor.chat} onError={report} />
          </div>
        </aside>
        {sidebar.open && (
          <>
            <Splitter
              orientation="vertical"
              label="side panel"
              size={sidebar.width}
              direction={1}
              onResize={(size) => dispatchLayout({ type: "resize", panel: "sidebar", size })}
            />
          </>
        )}
        <div className="main-column">
          <div className="main-row">
            <Preview project={shownProject} playerRef={playerRef} onTimeChange={setCurrentTime} />
            {inspector.open && (
              <>
                <Splitter
                  orientation="vertical"
                  label="inspector"
                  size={inspector.width}
                  direction={-1}
                  onResize={(size) => dispatchLayout({ type: "resize", panel: "inspector", size })}
                />
                <aside className="inspector" style={{ width: inspector.width }} data-testid="inspector">
                  <header className="panel-header">
                    <h2>Inspector</h2>
                    <button
                      className="icon-button"
                      aria-label="Close inspector"
                      title={withShortcut("Close inspector", bindings, "view.toggleInspector")}
                      onClick={() => dispatchLayout({ type: "toggle", panel: "inspector" })}
                    >
                      <CloseIcon />
                    </button>
                  </header>
                  <PropertiesPanel
                    project={project}
                    scenes={editor.scenes}
                    selectedClipId={selectedClipId}
                    edit={edit}
                    previewControl={previewControl}
                    onError={report}
                  />
                </aside>
              </>
            )}
          </div>
          {timeline.open && (
            <>
              <Splitter
                orientation="horizontal"
                label="timeline"
                size={timeline.height}
                direction={-1}
                onResize={(size) => dispatchLayout({ type: "resize", panel: "timeline", size })}
              />
              <div className="timeline-panel" style={{ height: timeline.height }} data-testid="timeline-panel">
                <Timeline
                  project={project}
                  scenes={editor.scenes}
                  selectedClipId={selectedClipId}
                  onSelect={setSelectedClipId}
                  currentTime={currentTime}
                  onSeek={seek}
                  agentTouchedClipIds={editor.agentTouchedClipIds}
                  edit={edit}
                  pixelsPerSecond={pixelsPerSecond}
                  onZoom={zoom}
                  snapEnabled={snapEnabled}
                />
              </div>
            </>
          )}
        </div>
      </div>
      {shortcutsOpen && <KeyboardShortcuts keybindings={keybindings} onClose={() => setShortcutsOpen(false)} />}
      {error && (
        <div className="toast" role="alert" onClick={() => setError(null)}>
          {error}
        </div>
      )}
    </div>
  );
}
