/**
 * A video clip with its colour grade. In the browser preview a WebGL canvas
 * over the playing <video> draws each frame through the colour matrix. While
 * rendering, or without WebGL, the <video> gets an SVG feColorMatrix filter.
 * A neutral grade draws the plain video.
 */
import { useEffect, useRef, useState } from "react";
import { OffthreadVideo, useRemotionEnvironment } from "remotion";
import { colorFilterId, colorMatrix, isNeutral } from "../shared/colorMatrix";
import type { ColorAdjustments } from "../shared/project";
import { ColorGradeRenderer } from "./colorGradeGl";

interface GradedVideoProps {
  clipId: string;
  src: string;
  color: ColorAdjustments;
  volume: number;
  trimBefore: number;
}

const FILL: React.CSSProperties = { position: "absolute", inset: 0, width: "100%", height: "100%" };

export const GradedVideo: React.FC<GradedVideoProps> = ({ clipId, src, color, volume, trimBefore }) => {
  const environment = useRemotionEnvironment();
  const [webGlFailed, setWebGlFailed] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const graded = !isNeutral(color);
  const matrix = colorMatrix(color);
  const useWebGl = graded && !environment.isRendering && !webGlFailed;
  const useSvg = graded && !useWebGl;
  const filterId = colorFilterId(clipId, matrix);
  return (
    <div ref={containerRef} style={FILL}>
      {useSvg && (
        <svg width="0" height="0" style={{ position: "absolute" }}>
          <filter id={filterId} colorInterpolationFilters="sRGB">
            <feColorMatrix type="matrix" values={matrix.join(" ")} />
          </filter>
        </svg>
      )}
      <OffthreadVideo
        src={src}
        style={{ ...FILL, objectFit: "contain", filter: useSvg ? `url(#${filterId})` : undefined }}
        volume={volume}
        trimBefore={trimBefore}
      />
      {useWebGl && (
        <GradeCanvas containerRef={containerRef} src={src} matrix={matrix} onUnavailable={() => setWebGlFailed(true)} />
      )}
    </div>
  );
};

interface GradeCanvasProps {
  containerRef: React.RefObject<HTMLDivElement | null>;
  src: string;
  matrix: number[];
  onUnavailable: () => void;
}

/** A canvas over the container's <video> that redraws each new frame with the matrix. */
const GradeCanvas: React.FC<GradeCanvasProps> = ({ containerRef, src, matrix, onUnavailable }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const matrixRef = useRef(matrix);
  const redrawRef = useRef<() => void>(() => {});
  const onUnavailableRef = useRef(onUnavailable);
  onUnavailableRef.current = onUnavailable;

  useEffect(() => {
    const canvas = canvasRef.current;
    const video = containerRef.current?.querySelector("video");
    if (!canvas || !video) return;
    const renderer = ColorGradeRenderer.create(canvas);
    if (!renderer) {
      onUnavailableRef.current();
      return;
    }
    let disposed = false;
    let frameRequest = 0;
    let animationRequest = 0;
    const redraw = () => {
      if (!disposed) renderer.draw(video, matrixRef.current);
    };
    redrawRef.current = redraw;

    const onVideoFrame = () => {
      redraw();
      frameRequest = video.requestVideoFrameCallback(onVideoFrame);
    };
    const onAnimationFrame = () => {
      if (!video.paused) redraw();
      animationRequest = requestAnimationFrame(onAnimationFrame);
    };
    if ("requestVideoFrameCallback" in video) frameRequest = video.requestVideoFrameCallback(onVideoFrame);
    else animationRequest = requestAnimationFrame(onAnimationFrame);

    const events = ["loadeddata", "seeked", "timeupdate", "resize"] as const;
    for (const event of events) video.addEventListener(event, redraw);
    const onContextLost = (event: Event) => {
      event.preventDefault();
      onUnavailableRef.current();
    };
    canvas.addEventListener("webglcontextlost", onContextLost);
    redraw();

    return () => {
      disposed = true;
      redrawRef.current = () => {};
      if ("cancelVideoFrameCallback" in video) video.cancelVideoFrameCallback(frameRequest);
      cancelAnimationFrame(animationRequest);
      for (const event of events) video.removeEventListener(event, redraw);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      renderer.dispose();
    };
  }, [containerRef, src]);

  const matrixKey = matrix.join(" ");
  useEffect(() => {
    matrixRef.current = matrix;
    redrawRef.current();
  }, [matrixKey]);

  return <canvas ref={canvasRef} style={{ ...FILL, objectFit: "contain", pointerEvents: "none" }} />;
};
