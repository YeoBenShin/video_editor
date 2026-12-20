# scenes

## How it works

Each `<id>.tsx` default-exports a React component that renders one frame of a scene with Remotion hooks. `manifest.json` (name, description, default duration and props) and `index.ts` (imports every scene) are written by the scene library. Do not edit them by hand. Add or change scenes through the editor (`save_scene` or `POST /api/scenes`).

Scenes draw on top of the video layer. The built-in scenes are overlays: `title-card` has `background: "transparent"` by default and a text shadow so the title reads over any video. Give `background` a colour for a full-screen card. `lower-third` draws only its bar.

## Decisions

- **Scenes are overlays by default.** A full-frame opaque background hid the whole video under every scene clip. A transparent default keeps the video visible. Clip position, size and opacity come from the clip `transform` (`set_transform`), not from scene props, so they work the same for every scene.
- **The generated `index.ts` uses static imports, not `import.meta.glob`.** Vite and the Remotion webpack bundler both understand static imports.
