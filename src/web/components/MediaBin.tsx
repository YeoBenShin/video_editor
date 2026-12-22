/**
 * The Media and Scenes sections of the side panel. Media: upload files into
 * the shared library, add them to the timeline or drag them onto a track,
 * remove them from the open project, and add library files other projects
 * uploaded. Scenes: add Remotion scenes.
 */
import { useRef, useState } from "react";
import type { LibraryEntry, SceneMeta } from "../../shared/messages";
import type { MediaAsset, Project } from "../../shared/project";
import { api } from "../api";
import type { EditFn } from "../App";
import { formatTime, MEDIA_DRAG_TYPE, SCENE_DRAG_TYPE, setBinDragItem } from "./Timeline";

interface MediaSectionProps {
  project: Project;
  library: LibraryEntry[];
  edit: EditFn;
  onError: (error: unknown) => void;
}

export function MediaSection({ project, library, edit, onError }: MediaSectionProps) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(0);

  const upload = async (files: FileList | File[]) => {
    for (const file of Array.from(files)) {
      setUploading((count) => count + 1);
      try {
        await api.uploadMedia(file);
      } catch (error) {
        onError(error);
      } finally {
        setUploading((count) => count - 1);
      }
    }
  };

  const addMedia = (media: MediaAsset) =>
    edit([{ type: media.hasVideo ? "add_video_clip" : "add_audio_clip", mediaId: media.id }]);

  const projectCount = new Map(library.map((entry) => [entry.id, entry.projectCount]));
  const inProject = new Set(project.media.map((media) => media.id));
  const otherFiles = library.filter((entry) => !inProject.has(entry.id));

  return (
    <div
      className="bin"
      data-testid="media-section"
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes("Files")) event.preventDefault();
      }}
      onDrop={(event) => {
        if (event.dataTransfer.files.length === 0) return;
        event.preventDefault();
        void upload(event.dataTransfer.files);
      }}
    >
      <header className="panel-header">
        <h2>Media</h2>
        <button className="small" onClick={() => fileInput.current?.click()}>
          Import
        </button>
        <input
          ref={fileInput}
          type="file"
          accept="video/*,audio/*"
          multiple
          hidden
          data-testid="media-input"
          onChange={(event) => {
            if (event.target.files) void upload(event.target.files);
            event.target.value = "";
          }}
        />
      </header>
      <div className="panel-body">
        {uploading > 0 && <p className="muted">Uploading {uploading} file(s)…</p>}
        {project.media.length === 0 && <p className="muted">Drop video or audio files here.</p>}
        <ul data-testid="project-media">
          {project.media.map((media) => (
            <li
              key={media.id}
              draggable
              onDragStart={(event) => {
                event.dataTransfer.setData(MEDIA_DRAG_TYPE, media.id);
                setBinDragItem({ kind: "media", id: media.id });
              }}
              onDragEnd={() => setBinDragItem(null)}
              title="Drag onto a track, or press +"
            >
              <span className="item-name">{media.fileName}</span>
              <span className="muted">
                {describeMedia(media)}
                {(projectCount.get(media.id) ?? 0) > 1 && ` · in ${projectCount.get(media.id)} projects`}
              </span>
              <span className="item-actions">
                <button aria-label={`Add ${media.fileName}`} title="Add to the timeline" onClick={() => addMedia(media)}>
                  +
                </button>
                <button
                  aria-label={`Remove ${media.fileName} from project`}
                  title="Remove from this project. The file is deleted when no project uses it."
                  onClick={() => edit([{ type: "remove_media", mediaId: media.id }])}
                >
                  ×
                </button>
              </span>
            </li>
          ))}
        </ul>
        {otherFiles.length > 0 && (
          <>
            <h3>Library</h3>
            <p className="muted">Files in other projects. Add one to use it here without a copy.</p>
            <ul data-testid="library-media">
              {otherFiles.map((entry) => (
                <li key={entry.id} className="library-item">
                  <span className="item-name">{entry.fileName}</span>
                  <span className="muted">
                    {describeMedia(entry)} · in {entry.projectCount} project{entry.projectCount === 1 ? "" : "s"}
                  </span>
                  <button
                    aria-label={`Add ${entry.fileName} to project`}
                    title="Add to this project"
                    onClick={() => edit([{ type: "add_media", mediaId: entry.id }])}
                  >
                    Add
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}

interface ScenesSectionProps {
  scenes: SceneMeta[];
  currentTime: number;
  edit: EditFn;
}

export function ScenesSection({ scenes, currentTime, edit }: ScenesSectionProps) {
  return (
    <div className="bin" data-testid="scenes-section">
      <header className="panel-header">
        <h2>Scenes</h2>
      </header>
      <div className="panel-body">
        <p className="muted">Remotion scenes. Ask the assistant to write new ones.</p>
        <ul>
          {scenes.map((scene) => (
            <li
              key={scene.id}
              draggable
              onDragStart={(event) => {
                event.dataTransfer.setData(SCENE_DRAG_TYPE, scene.id);
                setBinDragItem({ kind: "scene", id: scene.id });
              }}
              onDragEnd={() => setBinDragItem(null)}
              title={scene.description}
            >
              <span className="item-name">{scene.name}</span>
              <span className="muted">{scene.id}</span>
              <button
                aria-label={`Add scene ${scene.name}`}
                onClick={() => edit([{ type: "add_scene_clip", sceneId: scene.id, timelineStart: roundTime(currentTime) }])}
              >
                +
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function describeMedia(media: MediaAsset): string {
  return `${formatTime(media.duration)}${media.hasVideo ? ` · ${media.width}×${media.height}` : " · audio"}`;
}

function roundTime(seconds: number): number {
  return Math.round(seconds * 100) / 100;
}
