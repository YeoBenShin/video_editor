# src/shared

## How it works

- `project.ts`: zod schema of the project (media, tracks, clips) and small queries (`clipDuration`, `findClip`, `projectDuration`).
- `operations.ts`: `OperationSchema` (one zod object per edit) and `applyOperations(project, ops)`. It clones the project, applies each operation, checks that no clips overlap, bumps the version and returns the result. It is a pure function and throws `OperationError` with a message meant for people and LLMs.
- `colorPresets.ts`: named looks as full colour adjustments.
- `colorMatrix.ts`: turns colour adjustments into one 4x5 SVG `feColorMatrix`.
- `captions.ts`: joins Whisper tokens into words and groups words into timeline captions for one clip.
- `messages.ts`: types of the WebSocket messages and agent events.

## Decisions

- **Patch schemas have no zod defaults.** `ColorAdjustmentsSchema.partial()` with defaults would fill every left-out field with its default and reset values on each partial update.
- **One colour matrix, not CSS filter functions.** CSS has no temperature filter, and a chain of filters is harder to keep the same between the Player and the renderer. A single matrix (gain → temperature → saturation → hue → contrast) is exact and can be tested.
- **Rec.709 luma weights** for saturation and hue, so greys stay grey.
