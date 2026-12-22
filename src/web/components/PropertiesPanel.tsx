/** Shows and edits the selected clip: timing, volume, colour, transform, text style, scene props. */
import { useEffect, useRef, useState } from "react";
import { COLOR_PRESETS, type ColorPresetName } from "../../shared/colorPresets";
import type { SceneMeta } from "../../shared/messages";
import {
  clipDuration,
  findClip,
  IDENTITY_TRANSFORM,
  NEUTRAL_COLOR,
  type ClipTransform,
  type ColorAdjustments,
  type Project,
  type SceneClip,
  type TextClip,
  type VideoClip,
  type AudioClip,
  type VisualClip,
} from "../../shared/project";
import { isIdentityTransform } from "../../shared/transform";
import { api } from "../api";
import type { EditFn } from "../App";
import type { PreviewControl } from "../usePreviewOverrides";

interface PropertiesPanelProps {
  project: Project;
  scenes: SceneMeta[];
  selectedClipId: string | null;
  edit: EditFn;
  previewControl: PreviewControl;
  onError: (error: unknown) => void;
}

export function PropertiesPanel({ project, scenes, selectedClipId, edit, previewControl, onError }: PropertiesPanelProps) {
  const found = selectedClipId ? findClip(project, selectedClipId) : undefined;
  if (!found) return <ProjectSettings project={project} edit={edit} />;
  const { clip } = found;
  return (
    <div className="panel properties" data-testid="properties">
      <h2>
        {clip.kind} clip <code>{clip.id}</code>
      </h2>
      <Field label="Start (s)">
        <NumberInput
          value={clip.timelineStart}
          min={0}
          onCommit={(value) => edit([{ type: "move_clip", clipId: clip.id, timelineStart: value }])}
        />
      </Field>
      <Field label="Duration (s)">
        <NumberInput
          value={clipDuration(clip)}
          min={0.05}
          onCommit={(value) => edit([{ type: "trim_clip", clipId: clip.id, duration: value }])}
        />
      </Field>
      {(clip.kind === "video" || clip.kind === "audio") && (
        <MediaClipFields clip={clip} edit={edit} onError={onError} />
      )}
      {clip.kind !== "audio" && <TransformFields clip={clip} project={project} edit={edit} previewControl={previewControl} />}
      {clip.kind === "video" && <ColorFields clip={clip} edit={edit} previewControl={previewControl} />}
      {clip.kind === "text" && <TextFields clip={clip} edit={edit} />}
      {clip.kind === "scene" && <SceneFields clip={clip} scene={scenes.find((s) => s.id === clip.sceneId)} edit={edit} />}
      <button className="danger" onClick={() => edit([{ type: "delete_clip", clipId: clip.id }])}>
        Delete clip
      </button>
    </div>
  );
}

function ProjectSettings({ project, edit }: { project: Project; edit: EditFn }) {
  return (
    <div className="panel properties" data-testid="properties">
      <h2>Project</h2>
      <p className="muted">Select a clip on the timeline to edit it.</p>
      <Field label="Frame rate">
        <NumberInput value={project.fps} min={1} step={1} onCommit={(fps) => edit([{ type: "update_settings", fps }])} />
      </Field>
      <Field label="Width">
        <NumberInput value={project.width} min={16} step={1} onCommit={(width) => edit([{ type: "update_settings", width }])} />
      </Field>
      <Field label="Height">
        <NumberInput value={project.height} min={16} step={1} onCommit={(height) => edit([{ type: "update_settings", height }])} />
      </Field>
    </div>
  );
}

function MediaClipFields({ clip, edit, onError }: { clip: VideoClip | AudioClip; edit: EditFn; onError: (e: unknown) => void }) {
  const [captioning, setCaptioning] = useState(false);
  return (
    <>
      <Field label="Source in (s)">
        <NumberInput value={clip.sourceStart} min={0} onCommit={(value) => edit([{ type: "trim_clip", clipId: clip.id, sourceStart: value }])} />
      </Field>
      <Field label="Source out (s)">
        <NumberInput value={clip.sourceEnd} min={0} onCommit={(value) => edit([{ type: "trim_clip", clipId: clip.id, sourceEnd: value }])} />
      </Field>
      <Slider
        label="Volume"
        value={clip.volume}
        min={0}
        max={2}
        step={0.05}
        onCommit={(volume) => volume !== clip.volume && void edit([{ type: "set_volume", clipId: clip.id, volume }])}
      />
      <button
        disabled={captioning}
        onClick={async () => {
          setCaptioning(true);
          try {
            await api.autoCaptions(clip.id);
          } catch (error) {
            onError(error);
          } finally {
            setCaptioning(false);
          }
        }}
      >
        {captioning ? "Transcribing…" : "Auto captions (Whisper)"}
      </button>
    </>
  );
}

const COLOR_SLIDERS: { key: keyof ColorAdjustments; label: string; min: number; max: number; step: number }[] = [
  { key: "exposure", label: "Exposure", min: -3, max: 3, step: 0.05 },
  { key: "brightness", label: "Brightness", min: 0, max: 2, step: 0.01 },
  { key: "contrast", label: "Contrast", min: 0, max: 2, step: 0.01 },
  { key: "saturation", label: "Saturation", min: 0, max: 2, step: 0.01 },
  { key: "temperature", label: "Temperature", min: -100, max: 100, step: 1 },
  { key: "hue", label: "Hue", min: -180, max: 180, step: 1 },
];

function ColorFields({ clip, edit, previewControl }: { clip: VideoClip; edit: EditFn; previewControl: PreviewControl }) {
  const neutral = (Object.keys(NEUTRAL_COLOR) as (keyof ColorAdjustments)[]).every((key) => clip.color[key] === NEUTRAL_COLOR[key]);
  return (
    <fieldset>
      <legend>Colour</legend>
      <div className="presets">
        {(Object.keys(COLOR_PRESETS) as ColorPresetName[]).map((preset) => (
          <button key={preset} onClick={() => edit([{ type: "apply_color_preset", clipId: clip.id, preset }])}>
            {preset.replace(/_/g, " ")}
          </button>
        ))}
      </div>
      {COLOR_SLIDERS.map(({ key, ...range }) => (
        <Slider
          key={key}
          {...range}
          value={clip.color[key]}
          onPreview={(value) => previewControl.preview(clip.id, "color", key, value)}
          onCommit={(value) =>
            previewControl.commit(
              clip.id,
              "color",
              key,
              value === clip.color[key] ? [] : [{ type: "set_color", clipId: clip.id, color: { [key]: value } }],
            )
          }
        />
      ))}
      <button disabled={neutral} onClick={() => edit([{ type: "set_color", clipId: clip.id, color: NEUTRAL_COLOR }])}>
        Reset colour
      </button>
    </fieldset>
  );
}

function TransformFields({
  clip,
  project,
  edit,
  previewControl,
}: {
  clip: VisualClip;
  project: Project;
  edit: EditFn;
  previewControl: PreviewControl;
}) {
  const sliders: { key: keyof ClipTransform; label: string; min: number; max: number; step: number }[] = [
    { key: "x", label: "Position X", min: -project.width, max: project.width, step: 1 },
    { key: "y", label: "Position Y", min: -project.height, max: project.height, step: 1 },
    { key: "scale", label: "Scale", min: 0.05, max: 5, step: 0.01 },
    { key: "opacity", label: "Opacity", min: 0, max: 1, step: 0.01 },
  ];
  return (
    <fieldset>
      <legend>Transform</legend>
      {sliders.map(({ key, ...range }) => (
        <Slider
          key={key}
          {...range}
          value={clip.transform[key]}
          onPreview={(value) => previewControl.preview(clip.id, "transform", key, value)}
          onCommit={(value) =>
            previewControl.commit(
              clip.id,
              "transform",
              key,
              value === clip.transform[key] ? [] : [{ type: "set_transform", clipId: clip.id, transform: { [key]: value } }],
            )
          }
        />
      ))}
      <button
        disabled={isIdentityTransform(clip.transform)}
        onClick={() => edit([{ type: "set_transform", clipId: clip.id, transform: IDENTITY_TRANSFORM }])}
      >
        Reset transform
      </button>
    </fieldset>
  );
}

function TextFields({ clip, edit }: { clip: TextClip; edit: EditFn }) {
  const [text, setText] = useState(clip.text);
  useEffect(() => setText(clip.text), [clip.text]);
  const style = (patch: Partial<TextClip["style"]>) => edit([{ type: "update_text", clipId: clip.id, style: patch }]);
  return (
    <fieldset>
      <legend>Text</legend>
      <textarea
        value={text}
        rows={3}
        aria-label="Caption text"
        onChange={(event) => setText(event.target.value)}
        onBlur={() => text !== clip.text && edit([{ type: "update_text", clipId: clip.id, text }])}
      />
      <Field label="Size">
        <NumberInput value={clip.style.fontSize} min={8} step={1} onCommit={(fontSize) => style({ fontSize })} />
      </Field>
      <Field label="Position">
        <select
          value={clip.style.position}
          onChange={(event) => style({ position: event.target.value as TextClip["style"]["position"] })}
        >
          <option value="top">Top</option>
          <option value="center">Centre</option>
          <option value="bottom">Bottom</option>
        </select>
      </Field>
      <Field label="Colour">
        <input type="color" value={toHexColor(clip.style.color)} onChange={(event) => style({ color: event.target.value })} />
      </Field>
      <Field label="Background">
        <input
          type="text"
          defaultValue={clip.style.backgroundColor}
          key={clip.style.backgroundColor}
          onBlur={(event) => style({ backgroundColor: event.target.value })}
          onKeyDown={blurOnEnter}
        />
      </Field>
    </fieldset>
  );
}

function SceneFields({ clip, scene, edit }: { clip: SceneClip; scene: SceneMeta | undefined; edit: EditFn }) {
  return (
    <fieldset>
      <legend>Scene: {scene?.name ?? clip.sceneId}</legend>
      {scene?.description && <p className="muted">{scene.description}</p>}
      {Object.entries(clip.props).map(([key, value]) => (
        <Field key={key} label={key}>
          <PropInput
            value={value}
            onCommit={(next) => edit([{ type: "set_scene_props", clipId: clip.id, props: { [key]: next } }])}
          />
        </Field>
      ))}
    </fieldset>
  );
}

/** An input that fits the prop's type: number, boolean, colour, text or JSON. */
function PropInput({ value, onCommit }: { value: unknown; onCommit: (value: unknown) => void }) {
  if (typeof value === "number") return <NumberInput value={value} onCommit={onCommit} />;
  if (typeof value === "boolean") return <input type="checkbox" checked={value} onChange={(e) => onCommit(e.target.checked)} />;
  if (typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value)) {
    return <input type="color" value={value} onChange={(e) => onCommit(e.target.value)} />;
  }
  if (typeof value === "string") {
    return (
      <input
        type="text"
        defaultValue={value}
        key={value}
        onBlur={(e) => e.target.value !== value && onCommit(e.target.value)}
        onKeyDown={blurOnEnter}
      />
    );
  }
  return (
    <input
      type="text"
      defaultValue={JSON.stringify(value)}
      key={JSON.stringify(value)}
      onKeyDown={blurOnEnter}
      onBlur={(e) => {
        try {
          onCommit(JSON.parse(e.target.value));
        } catch {
          e.target.value = JSON.stringify(value);
        }
      }}
    />
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}

/** A number box that sends its value on Enter or when it loses focus. */
function NumberInput({
  value,
  min,
  step = 0.01,
  onCommit,
}: {
  value: number;
  min?: number;
  step?: number;
  onCommit: (value: number) => void;
}) {
  const [text, setText] = useState(String(round(value)));
  useEffect(() => setText(String(round(value))), [value]);
  const commit = () => {
    const parsed = Number(text);
    if (Number.isFinite(parsed) && round(parsed) !== round(value)) onCommit(parsed);
    else setText(String(round(value)));
  };
  return (
    <input
      type="number"
      value={text}
      min={min}
      step={step}
      onChange={(event) => setText(event.target.value)}
      onBlur={commit}
      onKeyDown={blurOnEnter}
    />
  );
}

/**
 * A slider. Each change goes to `onPreview`; the value goes to `onCommit` once
 * on pointer release or key release.
 */
function Slider({
  label,
  value,
  min,
  max,
  step,
  onPreview,
  onCommit,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onPreview?: (value: number) => void;
  onCommit: (value: number) => void;
}) {
  const [local, setLocal] = useState(value);
  const pending = useRef<number | null>(null);
  useEffect(() => setLocal(value), [value]);
  const commit = () => {
    if (pending.current === null) return;
    const next = pending.current;
    pending.current = null;
    onCommit(next);
  };
  return (
    <label className="field slider">
      <span>{label}</span>
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={local}
        onChange={(event) => {
          const next = Number(event.target.value);
          pending.current = next;
          setLocal(next);
          onPreview?.(next);
        }}
        onPointerUp={(event) => {
          commit();
          event.currentTarget.blur();
        }}
        onKeyUp={commit}
        onBlur={commit}
      />
      <output>{round(local)}</output>
    </label>
  );
}

/** Enter commits a text box by leaving it, which runs its onBlur. */
function blurOnEnter(event: React.KeyboardEvent<HTMLInputElement>) {
  if (event.key === "Enter") event.currentTarget.blur();
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function toHexColor(color: string): string {
  return /^#[0-9a-f]{6}$/i.test(color) ? color : "#ffffff";
}
