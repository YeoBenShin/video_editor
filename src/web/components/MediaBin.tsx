/**
 * The Media and Scenes sections of the side panel. Media: upload files, add
 * them to the timeline or drag them onto a track. Scenes: add Remotion scenes.
 */
import { useRef, useState } from "react";
import type { SceneMeta } from "../../shared/messages";
import type { MediaAsset, Project } from "../../shared/project";
import { api } from "../api";
import type { EditFn } from "../App";
import { formatTime, MEDIA_DRAG_TYPE, SCENE_DRAG_TYPE, setBinDragItem } from "./Timeline";

interface MediaSectionProps {
  project: Project;
  edit: EditFn;
  onError: (error: unknown) => void;
}

export function MediaSection({ project, edit, onError }: MediaSectionProps) {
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
        <ul>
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
                {formatTime(media.duration)}
                {media.hasVideo ? ` · ${media.width}×${media.height}` : " · audio"}
              </span>
              <button aria-label={`Add ${media.fileName}`} onClick={() => addMedia(media)}>
                +
              </button>
            </li>
          ))}
        </ul>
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

function roundTime(seconds: number): number {
  return Math.round(seconds * 100) / 100;
}
