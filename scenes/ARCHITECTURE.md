# scenes

## How it works

Each `<id>.tsx` default-exports a React component that renders one frame of a scene with Remotion hooks. `manifest.json` (name, description, default duration and props) and `index.ts` (imports every scene) are written by the scene library. Do not edit them by hand. Add or change scenes through the editor (`save_scene` or `POST /api/scenes`).

## Decisions

- **The generated `index.ts` uses static imports, not `import.meta.glob`.** Vite and the Remotion webpack bundler both understand static imports.
