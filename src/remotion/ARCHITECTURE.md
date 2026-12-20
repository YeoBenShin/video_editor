# src/remotion

## How it works

- `ProjectVideo.tsx`: draws a project. Layers from bottom to top: video, scene, text tracks. Audio has no picture. Each clip is a `<Sequence>`. Video and audio use `trimBefore` for the source start. A colour grade is an SVG filter. Scenes come from the `scenes` prop inside an error boundary.
- `Root.tsx` and `index.ts`: Remotion entry for the renderer. The size, fps and length come from the `project` input prop through `calculateMetadata`.

## Decisions

- **Scene components are a prop, not an import inside `ProjectVideo`.** The Player gets them from the Vite module graph, so they hot-reload. The renderer gets them from its own bundle.
- **Error boundary per scene.** A broken agent-written scene shows a striped placeholder with the error and does not stop the preview or the export.
