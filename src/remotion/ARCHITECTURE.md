# src/remotion

## How it works

- `ProjectVideo.tsx`: draws a project. Layers from bottom to top: video, scene, text tracks. Audio has no picture. Each clip is a `<Sequence>`. Video and audio use `trimBefore` for the source start. A colour grade is an SVG filter. Its id holds a hash of the matrix (`colorFilterId`). Scenes come from the `scenes` prop inside an error boundary. Inside each `<Sequence>`, video, text and scene clips sit in a full-frame layer (`ClipTransformLayer`) styled with `transformStyle(clip.transform)`. It moves, scales and fades the whole clip.
- `Root.tsx` and `index.ts`: Remotion entry for the renderer. The size, fps and length come from the `project` input prop through `calculateMetadata`.

## Decisions

- **Scene components are a prop, not an import inside `ProjectVideo`.** The Player gets them from the Vite module graph, so they hot-reload. The renderer gets them from its own bundle.
- **Error boundary per scene.** A broken agent-written scene shows a striped placeholder with the error and does not stop the preview or the export.
- **Scenes draw over the video.** The scene layer is above the video layer, and scene components fill the frame. A scene with an opaque background hides the video. So built-in scenes use a transparent background by default, and `set_transform` can shrink or fade a scene.
- **The transform wraps the clip view, not the media element.** One layer works for every clip kind, and the colour filter stays on the `<video>` element inside it.
- **Filter id changes with the grade.** Safari (WebKit) repaints a filtered `<video>` only when its CSS `filter` value changes. When only the `feColorMatrix` values of the same filter id change, the preview keeps the old grade. A new id per grade gives a new `filter` value, so every browser repaints.
