# src/shared

## How it works

- `project.ts`: zod schema of the project (name, media, tracks, clips) and small queries (`clipDuration`, `findClip`, `projectDuration`). Video, text and scene clips have a `transform` (`x`, `y` offset in composition pixels from the centre, `scale`, `opacity`). It defaults to `IDENTITY_TRANSFORM`. Audio clips have none.
- `operations.ts`: `OperationSchema` (one zod object per edit) and `applyOperations(project, ops)`. It clones the project, applies each operation, checks that no clips overlap, bumps the version and returns the result. It is a pure function and throws `OperationError` with a message meant for people and LLMs.
- `colorPresets.ts`: named looks as full colour adjustments.
- `colorMatrix.ts`: turns colour adjustments into one 4x5 SVG `feColorMatrix`.
- `transform.ts`: `transformStyle(transform)` turns a clip transform into plain CSS (`translate(...) scale(...)`, `opacity`). It is empty for the identity transform. `isIdentityTransform` checks for it.
- `captions.ts`: joins Whisper tokens into words and groups words into timeline captions for one clip.
- `messages.ts`: types of the WebSocket messages (project, project list, media library, scenes, jobs, chat) and agent events.

## Decisions

- **Patch schemas have no zod defaults.** `ColorAdjustmentsSchema.partial()` with defaults would fill every left-out field with its default and reset values on each partial update.
- **One colour matrix, not CSS filter functions.** CSS has no temperature filter, and a chain of filters is harder to keep the same between the Player and the renderer. A single matrix (gain → temperature → saturation → hue → contrast) is exact and can be tested.
- **Transform fields have zod defaults on the clip, not in the patch.** `transform: ClipTransformSchema.default(IDENTITY_TRANSFORM)` lets project files saved before transforms existed load. `set_transform` takes `ClipTransformSchema.partial()` and merges over the identity, then the clip's value.
- **Transform is an offset from the centre in composition pixels.** `x = 0, y = 0` keeps a clip where it is, so the identity transform changes nothing. Pixels of the composition, not of the screen, so the Player (any size) and the renderer agree. Scale is about the frame centre.
- **Transform is plain CSS on a full-frame layer.** CSS `transform` and `opacity` render the same in the Player and in headless Chrome. No browser-specific feature is needed.
- **Audio clips have no transform.** They are not drawn. `set_transform` on one fails with a message that says which clip kinds take one.
- **The project name has a zod default.** Project files saved before names existed load as "Untitled project". `rename_project` is an operation, so a rename is versioned, undoable and pushed like any edit.
- **Rec.709 luma weights** for saturation and hue, so greys stay grey.
