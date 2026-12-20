/**
 * Renders a project as a Remotion composition. The same component drives the
 * live preview (Remotion Player) and the MP4 export (Remotion renderer).
 */
import { Component, type ComponentType, type ReactNode } from "react";
import { AbsoluteFill, Audio, OffthreadVideo, Sequence } from "remotion";
import { colorFilterId, colorMatrix, isNeutral } from "../shared/colorMatrix";
import { transformStyle } from "../shared/transform";
import {
  clipDuration,
  type AudioClip,
  type Clip,
  type MediaAsset,
  type Project,
  type SceneClip,
  type TextClip,
  type Track,
  type TrackType,
  type VideoClip,
} from "../shared/project";

/** The serialisable props: what the renderer sends as input props. */
export type ProjectRenderProps = {
  project: Project;
  /** URL prefix the media files are served under, ending in "/". */
  mediaBaseUrl: string;
};

export type ProjectVideoProps = ProjectRenderProps & {
  /** Scene components by scene id. */
  scenes: Record<string, ComponentType<Record<string, unknown>>>;
};

/** Track types from bottom layer to top layer. */
const LAYER_ORDER: TrackType[] = ["video", "scene", "text", "audio"];

export const ProjectVideo: React.FC<ProjectVideoProps> = ({ project, mediaBaseUrl, scenes }) => {
  const tracks = LAYER_ORDER.flatMap((type) => project.tracks.filter((track) => track.type === type && !track.hidden));
  return (
    <AbsoluteFill style={{ backgroundColor: "black" }}>
      {tracks.map((track) => (
        <AbsoluteFill key={track.id}>
          {track.clips.map((clip) => (
            <ClipSequence key={clip.id} clip={clip} fps={project.fps}>
              <ClipTransformLayer clip={clip}>
                <ClipView
                  clip={clip}
                  track={track}
                  media={project.media}
                  mediaBaseUrl={mediaBaseUrl}
                  scenes={scenes}
                  fps={project.fps}
                />
              </ClipTransformLayer>
            </ClipSequence>
          ))}
        </AbsoluteFill>
      ))}
    </AbsoluteFill>
  );
};

const ClipSequence: React.FC<{ clip: Clip; fps: number; children: ReactNode }> = ({ clip, fps, children }) => {
  const from = Math.round(clip.timelineStart * fps);
  const durationInFrames = Math.max(1, Math.round(clipDuration(clip) * fps));
  return (
    <Sequence from={from} durationInFrames={durationInFrames} name={clip.id} premountFor={fps}>
      {children}
    </Sequence>
  );
};

/** Full-frame layer that moves, scales and fades a visual clip. Audio clips pass through. */
const ClipTransformLayer: React.FC<{ clip: Clip; children: ReactNode }> = ({ clip, children }) => {
  if (clip.kind === "audio") return <>{children}</>;
  return <AbsoluteFill style={transformStyle(clip.transform)}>{children}</AbsoluteFill>;
};

interface ClipViewProps {
  clip: Clip;
  track: Track;
  media: MediaAsset[];
  mediaBaseUrl: string;
  scenes: ProjectVideoProps["scenes"];
  fps: number;
}

const ClipView: React.FC<ClipViewProps> = ({ clip, track, media, mediaBaseUrl, scenes, fps }) => {
  switch (clip.kind) {
    case "video":
      return (
        <VideoClipView clip={clip} muted={track.muted} fps={fps} src={mediaUrl(media, clip.mediaId, mediaBaseUrl)} />
      );
    case "audio":
      return (
        <AudioClipView clip={clip} muted={track.muted} fps={fps} src={mediaUrl(media, clip.mediaId, mediaBaseUrl)} />
      );
    case "text":
      return <TextClipView clip={clip} />;
    case "scene":
      return <SceneClipView clip={clip} scenes={scenes} />;
  }
};

function mediaUrl(media: MediaAsset[], mediaId: string, baseUrl: string): string | undefined {
  const asset = media.find((m) => m.id === mediaId);
  return asset ? `${baseUrl}${encodeURIComponent(asset.file)}` : undefined;
}

interface MediaClipViewProps<C> {
  clip: C;
  muted: boolean;
  src: string | undefined;
  fps: number;
}

const VideoClipView: React.FC<MediaClipViewProps<VideoClip>> = ({ clip, muted, src, fps }) => {
  if (!src) return <Placeholder text={`Missing media ${clip.mediaId}`} />;
  const graded = !isNeutral(clip.color);
  const matrix = colorMatrix(clip.color);
  const filterId = colorFilterId(clip.id, matrix);
  return (
    <AbsoluteFill>
      {graded && (
        <svg width="0" height="0" style={{ position: "absolute" }}>
          <filter id={filterId} colorInterpolationFilters="sRGB">
            <feColorMatrix type="matrix" values={matrix.join(" ")} />
          </filter>
        </svg>
      )}
      <OffthreadVideo
        src={src}
        style={{ width: "100%", height: "100%", objectFit: "contain", filter: graded ? `url(#${filterId})` : undefined }}
        volume={muted ? 0 : clip.volume}
        trimBefore={sourceStartFrame(clip, fps)}
      />
    </AbsoluteFill>
  );
};

const AudioClipView: React.FC<MediaClipViewProps<AudioClip>> = ({ clip, muted, src, fps }) => {
  if (!src) return null;
  return <Audio src={src} volume={muted ? 0 : clip.volume} trimBefore={sourceStartFrame(clip, fps)} />;
};

/** Where in the source media a clip starts, in frames of the composition. */
function sourceStartFrame(clip: VideoClip | AudioClip, fps: number): number {
  return Math.round(clip.sourceStart * fps);
}

const POSITION_STYLE: Record<TextClip["style"]["position"], React.CSSProperties> = {
  top: { justifyContent: "flex-start", paddingTop: "6%" },
  center: { justifyContent: "center" },
  bottom: { justifyContent: "flex-end", paddingBottom: "7%" },
};

const TextClipView: React.FC<{ clip: TextClip }> = ({ clip }) => (
  <AbsoluteFill style={{ alignItems: "center", ...POSITION_STYLE[clip.style.position] }}>
    <div
      style={{
        maxWidth: "85%",
        padding: "0.2em 0.5em",
        borderRadius: "0.25em",
        textAlign: "center",
        fontFamily: "Inter, Helvetica, Arial, sans-serif",
        fontSize: clip.style.fontSize,
        fontWeight: clip.style.fontWeight,
        color: clip.style.color,
        backgroundColor: clip.style.backgroundColor,
        lineHeight: 1.2,
        whiteSpace: "pre-wrap",
      }}
    >
      {clip.text}
    </div>
  </AbsoluteFill>
);

const SceneClipView: React.FC<{ clip: SceneClip; scenes: ProjectVideoProps["scenes"] }> = ({ clip, scenes }) => {
  const Scene = scenes[clip.sceneId];
  if (!Scene) return <Placeholder text={`Missing scene "${clip.sceneId}"`} />;
  return (
    <SceneErrorBoundary sceneId={clip.sceneId}>
      <Scene {...clip.props} />
    </SceneErrorBoundary>
  );
};

/** Keeps a broken scene from breaking the whole preview or render. */
class SceneErrorBoundary extends Component<{ sceneId: string; children: ReactNode }, { error?: Error }> {
  state: { error?: Error } = {};

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidUpdate(previous: { children: ReactNode }) {
    if (previous.children !== this.props.children && this.state.error) this.setState({ error: undefined });
  }

  render() {
    if (this.state.error) return <Placeholder text={`Scene "${this.props.sceneId}" failed: ${this.state.error.message}`} />;
    return this.props.children;
  }
}

const Placeholder: React.FC<{ text: string }> = ({ text }) => (
  <AbsoluteFill
    style={{
      justifyContent: "center",
      alignItems: "center",
      color: "#ff8080",
      fontSize: 36,
      fontFamily: "monospace",
      background: "repeating-linear-gradient(45deg, #222 0 20px, #2a2a2a 20px 40px)",
    }}
  >
    {text}
  </AbsoluteFill>
);
