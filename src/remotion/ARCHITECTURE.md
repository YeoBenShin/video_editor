# src/remotion

## How it works

- `ProjectVideo.tsx`: draws a project. Layers from bottom to top: video, scene, text tracks. Audio has no picture. Each clip is a `<Sequence>`. Video and audio use `trimBefore` for the source start. Video clips draw through `GradedVideo.tsx`. Scenes come from the `scenes` prop inside an error boundary. Inside each `<Sequence>`, video, text and scene clips sit in a full-frame layer (`ClipTransformLayer`) styled with `transformStyle(clip.transform)`. It moves, scales and fades the whole clip.
- `GradedVideo.tsx`: one video clip with its colour grade (`colorMatrix`, 20 feColorMatrix values).
  - Neutral grade: the plain `<OffthreadVideo>`.
  - Browser preview (Remotion Player): the `<video>` plays and seeks as usual. A WebGL `<canvas>` on top of it (`object-fit: contain`, same letterbox) draws each frame through the matrix. It redraws on each new video frame (`requestVideoFrameCallback`, else `requestAnimationFrame` while playing), on `loadeddata`, `seeked`, `timeupdate` and `resize`, and when the matrix changes. So slider values from the live preview show at once.
  - Rendering (`useRemotionEnvironment().isRendering`: export and `preview_frame`), or no WebGL: an SVG `<filter><feColorMatrix>` with `colorInterpolationFilters="sRGB"` on the video. Its id holds a hash of the matrix (`colorFilterId`).
- `colorGradeGl.ts`: the WebGL renderer. The fragment shader computes `clamp(M * rgba + offset, 0, 1)` on the sRGB values, the same as feColorMatrix. `colorMatrixUniforms` (src/shared) turns the 20 values into a column-major mat4 and a vec4 offset.
- `Root.tsx` and `index.ts`: Remotion entry for the renderer. The size, fps and length come from the `project` input prop through `calculateMetadata`.

## Decisions

- **Scene components are a prop, not an import inside `ProjectVideo`.** The Player gets them from the Vite module graph, so they hot-reload. The renderer gets them from its own bundle.
- **Error boundary per scene.** A broken agent-written scene shows a striped placeholder with the error and does not stop the preview or the export.
- **Scenes draw over the video.** The scene layer is above the video layer, and scene components fill the frame. A scene with an opaque background hides the video. So built-in scenes use a transparent background by default, and `set_transform` can shrink or fade a scene.
- **The transform wraps the clip view, not the media element.** One layer works for every clip kind, and the grade canvas or the colour filter stays with the `<video>` element inside it.
- **WebGL grade in the preview, SVG filter in the render.** Real Safari (27.2, macOS 27.2) applies a CSS `filter: url(#id)` to a `<video>` only sometimes. With the correct DOM (valid id, greyscale matrix) the video showed in full colour, also after a reload and a forced repaint, and repeated id swaps gave random results. CSS filter functions such as `grayscale(1)` applied reliably, but they cannot express the full matrix. Chrome applies the SVG filter correctly, and the export runs in headless Chrome. A WebGL canvas applies the same matrix in every browser, so the preview matches the export. The renderer keeps the SVG filter: it is proven in export and needs no GPU context per frame.
- **The video stays in the DOM under the canvas.** Remotion drives playback, seeking and audio through the `<video>`. `display: none` can stop frame decoding, so the canvas covers the video instead.
- **Filter id changes with the grade.** For the SVG path (render, and preview without WebGL), a new id per grade gives a new CSS `filter` value, so a browser that caches the filter by id draws the new matrix.
