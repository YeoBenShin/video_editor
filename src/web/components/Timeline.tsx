/**
 * Multi-track timeline. Drag a clip to move it (also to another track of the
 * same type), drag its edges to trim, drop media or scenes from the bin to
 * add them, click the ruler to move the playhead.
 */
import { useEffect, useRef, useState } from "react";
import type { SceneMeta } from "../../shared/messages";
import {
  clipDuration,
  projectDuration,
  type Clip,
  type Project,
  type Track,
} from "../../shared/project";
import type { EditFn } from "../App";
import { snapClip, snapTargets, type SnapLimits } from "../snapping";

interface TimelineProps {
  project: Project;
  scenes: SceneMeta[];
  selectedClipId: string | null;
  onSelect: (clipId: string | null) => void;
  currentTime: number;
  onSeek: (seconds: number) => void;
  agentTouchedClipIds: Set<string>;
  edit: EditFn;
  pixelsPerSecond: number;
  onZoom: (pixelsPerSecond: number) => void;
  /** When false, drags do not snap. */
  snapEnabled: boolean;
}

type DragMode = "move" | "trim-start" | "trim-end";

/** A clip being dragged: where it would land if dropped now, and the time it snapped to. */
interface DragState {
  clipId: string;
  mode: DragMode;
  pointerStartX: number;
  originalStart: number;
  originalDuration: number;
  originalTrackId: string;
  trackId: string;
  start: number;
  duration: number;
  snappedTo: number | null;
}

/** An item dragged from the media bin or scene list. */
export interface BinDragItem {
  kind: "media" | "scene";
  id: string;
}

let binDragItem: BinDragItem | null = null;

/** Called by the bin on dragstart (item) and dragend (null). `dragover` events can not read the item, so the timeline reads it here. */
export function setBinDragItem(item: BinDragItem | null): void {
  binDragItem = item;
}

const LABEL_WIDTH = 190;
const SNAP_PIXELS = 8;
const MIN_CLIP_SECONDS = 0.1;
export const MIN_PIXELS_PER_SECOND = 10;
export const MAX_PIXELS_PER_SECOND = 300;
export const MEDIA_DRAG_TYPE = "application/x-editor-media";
export const SCENE_DRAG_TYPE = "application/x-editor-scene";

export function Timeline(props: TimelineProps) {
  const { project, currentTime, onSeek, pixelsPerSecond, onZoom } = props;
  const [drag, setDrag] = useState<DragState | null>(null);
  const [dropSnap, setDropSnap] = useState<number | null>(null);
  const snapLine = drag ? drag.snappedTo : dropSnap;
  const totalSeconds = Math.max(projectDuration(project) + 10, 30);
  const width = totalSeconds * pixelsPerSecond;

  return (
    <div className="timeline">
      <div className="timeline-header">
        <span>Timeline</span>
        <label>
          Zoom
          <input
            type="range"
            min={MIN_PIXELS_PER_SECOND}
            max={MAX_PIXELS_PER_SECOND}
            value={pixelsPerSecond}
            onChange={(event) => onZoom(Number(event.target.value))}
          />
        </label>
        <span className="hint">Drag to move · drag edges to trim</span>
      </div>
      <div className="timeline-scroll">
        <div className="timeline-content" style={{ width: width + LABEL_WIDTH }}>
          <Ruler totalSeconds={totalSeconds} pixelsPerSecond={pixelsPerSecond} onSeek={onSeek} />
          {project.tracks.map((track) => (
            <TrackRow
              key={track.id}
              track={track}
              {...props}
              width={width}
              drag={drag}
              setDrag={setDrag}
              setDropSnap={setDropSnap}
            />
          ))}
          <div className="playhead" style={{ left: LABEL_WIDTH + currentTime * pixelsPerSecond }} />
          {snapLine !== null && (
            <div className="snap-line" data-testid="snap-line" style={{ left: LABEL_WIDTH + snapLine * pixelsPerSecond }} />
          )}
        </div>
      </div>
    </div>
  );
}

function Ruler({
  totalSeconds,
  pixelsPerSecond,
  onSeek,
}: {
  totalSeconds: number;
  pixelsPerSecond: number;
  onSeek: (seconds: number) => void;
}) {
  const step = pixelsPerSecond >= 40 ? 1 : pixelsPerSecond >= 15 ? 5 : 10;
  const ticks = [];
  for (let second = 0; second <= totalSeconds; second += step) ticks.push(second);
  const seekFromPointer = (event: React.PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    onSeek((event.clientX - box.left) / pixelsPerSecond);
  };
  return (
    <div className="ruler-row">
      <div className="track-label" />
      <div
        className="ruler"
        data-testid="ruler"
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          seekFromPointer(event);
        }}
        onPointerMove={(event) => {
          if (event.buttons === 1) seekFromPointer(event);
        }}
      >
        {ticks.map((second) => (
          <span key={second} className="tick" style={{ left: second * pixelsPerSecond }}>
            {formatTime(second)}
          </span>
        ))}
      </div>
    </div>
  );
}

interface TrackRowProps extends TimelineProps {
  track: Track;
  width: number;
  drag: DragState | null;
  setDrag: (drag: DragState | null) => void;
  setDropSnap: (time: number | null) => void;
}

function TrackRow(props: TrackRowProps) {
  const { track, width, pixelsPerSecond, edit, onSelect, project, scenes, setDropSnap } = props;

  /** Where a bin item dropped at this pointer position starts, after snapping. */
  const dropPlacement = (event: React.DragEvent<HTMLDivElement>, item: BinDragItem | null) => {
    const box = event.currentTarget.getBoundingClientRect();
    const start = (event.clientX - box.left) / pixelsPerSecond;
    const duration = item ? binItemDuration(item, project, scenes) : 0;
    const targets = props.snapEnabled ? snapTargets(project, props.currentTime) : [];
    return snapClip({ mode: "move", start, duration, targets, tolerance: SNAP_PIXELS / pixelsPerSecond });
  };

  const accepts = (item: BinDragItem | null, types: readonly string[]) =>
    item
      ? item.kind === "media"
        ? track.type === "video" || track.type === "audio"
        : track.type === "scene"
      : (types.includes(MEDIA_DRAG_TYPE) && (track.type === "video" || track.type === "audio")) ||
        (types.includes(SCENE_DRAG_TYPE) && track.type === "scene");

  const onDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    if (!accepts(binDragItem, event.dataTransfer.types)) {
      setDropSnap(null);
      return;
    }
    event.preventDefault();
    setDropSnap(dropPlacement(event, binDragItem).snappedTo);
  };

  const onDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDropSnap(null);
    const mediaId = event.dataTransfer.getData(MEDIA_DRAG_TYPE);
    const sceneId = event.dataTransfer.getData(SCENE_DRAG_TYPE);
    const item: BinDragItem | null = mediaId ? { kind: "media", id: mediaId } : sceneId ? { kind: "scene", id: sceneId } : null;
    if (!item || !accepts(item, [])) return;
    const { start } = dropPlacement(event, item);
    if (item.kind === "media") {
      void edit([{ type: `add_${track.type}_clip`, mediaId: item.id, trackId: track.id, timelineStart: start }]);
    } else {
      void edit([{ type: "add_scene_clip", sceneId: item.id, trackId: track.id, timelineStart: start }]);
    }
  };

  return (
    <div className="track-row" data-track-id={track.id} data-track-type={track.type}>
      <div className="track-label">
        <span className={`track-type ${track.type}`}>{track.type}</span>
        <span className="track-name">{track.name}</span>
        <button
          className={track.muted ? "toggle on" : "toggle"}
          title="Mute"
          onClick={() => edit([{ type: "set_track", trackId: track.id, muted: !track.muted }])}
        >
          M
        </button>
        <button
          className={track.hidden ? "toggle on" : "toggle"}
          title="Hide"
          onClick={() => edit([{ type: "set_track", trackId: track.id, hidden: !track.hidden }])}
        >
          H
        </button>
      </div>
      <div
        className="lane"
        style={{ width }}
        onPointerDown={(event) => {
          if (event.target === event.currentTarget) onSelect(null);
        }}
        onDragOver={onDragOver}
        onDragLeave={() => setDropSnap(null)}
        onDrop={onDrop}
      >
        {track.clips.map((clip) => (
          <TimelineClip key={clip.id} clip={clip} {...props} />
        ))}
        {props.drag && props.drag.trackId === track.id && !track.clips.some((c) => c.id === props.drag!.clipId) && (
          <GhostClip drag={props.drag} pixelsPerSecond={pixelsPerSecond} />
        )}
      </div>
    </div>
  );
}

function GhostClip({ drag, pixelsPerSecond }: { drag: DragState; pixelsPerSecond: number }) {
  return (
    <div
      className="clip ghost"
      style={{ left: drag.start * pixelsPerSecond, width: Math.max(4, drag.duration * pixelsPerSecond) }}
    />
  );
}

function TimelineClip(props: TrackRowProps & { clip: Clip }) {
  const { clip, track, project, scenes, pixelsPerSecond, drag, setDrag, selectedClipId, onSelect, edit } = props;
  const dragRef = useRef<DragState | null>(null);
  const isDragging = drag?.clipId === clip.id;
  const showHere = !isDragging || drag.trackId === track.id;
  const start = isDragging && showHere ? drag.start : clip.timelineStart;
  const duration = isDragging && showHere ? drag.duration : clipDuration(clip);
  const [flash, setFlash] = useState(false);

  useEffect(() => {
    if (!props.agentTouchedClipIds.has(clip.id)) return;
    setFlash(true);
    const timer = setTimeout(() => setFlash(false), 1600);
    return () => clearTimeout(timer);
  }, [props.agentTouchedClipIds, clip.id]);

  const beginDrag = (event: React.PointerEvent<HTMLDivElement>, mode: DragMode) => {
    event.stopPropagation();
    event.preventDefault();
    onSelect(clip.id);
    event.currentTarget.setPointerCapture(event.pointerId);
    const state: DragState = {
      clipId: clip.id,
      mode,
      pointerStartX: event.clientX,
      originalStart: clip.timelineStart,
      originalDuration: clipDuration(clip),
      originalTrackId: track.id,
      trackId: track.id,
      start: clip.timelineStart,
      duration: clipDuration(clip),
      snappedTo: null,
    };
    dragRef.current = state;
    setDrag(state);
  };

  const moveDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    const current = dragRef.current;
    if (!current) return;
    const delta = (event.clientX - current.pointerStartX) / pixelsPerSecond;
    const targets = props.snapEnabled ? snapTargets(project, props.currentTime, clip.id) : [];
    const tolerance = SNAP_PIXELS / pixelsPerSecond;
    const originalEnd = current.originalStart + current.originalDuration;
    let limits: SnapLimits;
    let candidate: { start: number; duration: number };
    if (current.mode === "move") {
      limits = { minStart: 0 };
      candidate = { start: current.originalStart + delta, duration: current.originalDuration };
    } else if (current.mode === "trim-end") {
      limits = { minDuration: MIN_CLIP_SECONDS, maxDuration: maxDuration(clip, project, current) };
      candidate = { start: current.originalStart, duration: current.originalDuration + delta };
    } else {
      limits = {
        minStart: Math.max(0, current.originalStart - headroomBefore(clip)),
        maxStart: originalEnd - MIN_CLIP_SECONDS,
      };
      candidate = { start: current.originalStart + delta, duration: current.originalDuration - delta };
    }
    const snapped = snapClip({ mode: current.mode, ...candidate, targets, tolerance, limits });
    const next: DragState = { ...current, start: snapped.start, duration: snapped.duration, snappedTo: snapped.snappedTo };
    if (current.mode === "move") {
      next.trackId = trackUnderPointer(event.clientX, event.clientY, track.type) ?? current.trackId;
    }
    dragRef.current = next;
    setDrag(next);
  };

  const endDrag = () => {
    const current = dragRef.current;
    dragRef.current = null;
    setDrag(null);
    if (!current) return;
    const operations = dragOperations(clip, current);
    if (operations.length) void edit(operations);
  };

  const selected = selectedClipId === clip.id;
  return (
    <div
      className={`clip ${clip.kind}${selected ? " selected" : ""}${flash ? " agent-flash" : ""}${isDragging ? " dragging" : ""}${showHere ? "" : " away"}`}
      data-clip-id={clip.id}
      style={{ left: start * pixelsPerSecond, width: Math.max(4, duration * pixelsPerSecond) }}
      onPointerDown={(event) => beginDrag(event, "move")}
      onPointerMove={moveDrag}
      onPointerUp={endDrag}
      title={`${clipLabel(clip, project, scenes)} · ${formatTime(start)}–${formatTime(start + duration)}`}
    >
      <div className="handle start" onPointerDown={(event) => beginDrag(event, "trim-start")} />
      <span className="clip-label">{clipLabel(clip, project, scenes)}</span>
      <div className="handle end" onPointerDown={(event) => beginDrag(event, "trim-end")} />
    </div>
  );
}

/** The edit operations for a finished drag; none if nothing changed. */
function dragOperations(clip: Clip, drag: DragState): unknown[] {
  const moved = Math.abs(drag.start - drag.originalStart) > 1e-3;
  const resized = Math.abs(drag.duration - drag.originalDuration) > 1e-3;
  const trackChanged = drag.trackId !== drag.originalTrackId;
  const { start, duration } = drag;
  if (drag.mode === "move") {
    if (!moved && !trackChanged) return [];
    return [{ type: "move_clip", clipId: clip.id, timelineStart: start, trackId: drag.trackId }];
  }
  if (!resized) return [];
  if (drag.mode === "trim-end") return [{ type: "trim_clip", clipId: clip.id, duration }];
  // Trimming the start keeps the end in place.
  const trim =
    clip.kind === "video" || clip.kind === "audio"
      ? { type: "trim_clip", clipId: clip.id, sourceStart: roundMicro(clip.sourceStart + (drag.start - drag.originalStart)), sourceEnd: clip.sourceEnd }
      : { type: "trim_clip", clipId: clip.id, duration };
  return [trim, { type: "move_clip", clipId: clip.id, timelineStart: start }];
}

/** How far a clip's start can be pulled left: the unused media before it. */
function headroomBefore(clip: Clip): number {
  return clip.kind === "video" || clip.kind === "audio" ? clip.sourceStart : Number.POSITIVE_INFINITY;
}

/** Longest a clip can be made from its start: media clips stop at the end of the media. */
function maxDuration(clip: Clip, project: Project, drag: DragState): number {
  if (clip.kind !== "video" && clip.kind !== "audio") return Number.POSITIVE_INFINITY;
  const media = project.media.find((m) => m.id === clip.mediaId);
  return media ? media.duration - clip.sourceStart : drag.originalDuration;
}

/** Length of a bin item once on the timeline: the whole media, or the scene's default duration. */
function binItemDuration(item: BinDragItem, project: Project, scenes: SceneMeta[]): number {
  if (item.kind === "media") return project.media.find((m) => m.id === item.id)?.duration ?? 0;
  return scenes.find((s) => s.id === item.id)?.defaultDuration ?? 0;
}

function trackUnderPointer(x: number, y: number, type: Track["type"]): string | undefined {
  for (const element of document.elementsFromPoint(x, y)) {
    const row = (element as HTMLElement).closest?.("[data-track-id]") as HTMLElement | null;
    if (row && row.dataset.trackType === type) return row.dataset.trackId;
  }
  return undefined;
}

function clipLabel(clip: Clip, project: Project, scenes: SceneMeta[]): string {
  switch (clip.kind) {
    case "video":
    case "audio":
      return project.media.find((m) => m.id === clip.mediaId)?.fileName ?? clip.mediaId;
    case "text":
      return clip.text;
    case "scene":
      return scenes.find((s) => s.id === clip.sceneId)?.name ?? clip.sceneId;
  }
}

/** Rounds to 1 µs, which drops floating point noise. */
function roundMicro(seconds: number): number {
  return Math.round(seconds * 1e6) / 1e6;
}

export function formatTime(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds - minutes * 60;
  return `${minutes}:${rest.toFixed(rest % 1 === 0 ? 0 : 1).padStart(rest % 1 === 0 ? 2 : 4, "0")}`;
}
