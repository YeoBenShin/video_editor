/**
 * Remotion scene files. Each scene is a TSX file in the scenes folder with a
 * default-exported React component. The library keeps a manifest of scene
 * metadata and writes `index.ts`, which imports every scene so the preview
 * and the renderer can use it.
 */
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { transform } from "esbuild";
import { z } from "zod";
import { OperationError } from "../shared/operations";
import type { SceneMeta } from "../shared/messages";

export const SceneInputSchema = z.object({
  id: z
    .string()
    .regex(/^[a-z][a-z0-9-]{0,63}$/, "Scene id must be lowercase letters, digits and dashes, starting with a letter."),
  name: z.string().min(1),
  description: z.string().default(""),
  defaultDuration: z.number().positive().default(3),
  defaultProps: z.record(z.string(), z.unknown()).default({}),
  code: z.string().min(1),
});
export type SceneInput = z.input<typeof SceneInputSchema>;

const ManifestSchema = z.array(
  z.object({
    id: z.string(),
    name: z.string(),
    description: z.string(),
    defaultDuration: z.number(),
    defaultProps: z.record(z.string(), z.unknown()),
  }),
);

const MANIFEST_FILE = "manifest.json";
const INDEX_FILE = "index.ts";

export class SceneLibrary {
  constructor(private readonly scenesDir: string) {}

  /** Makes sure the folder, manifest and registry exist. */
  async init(): Promise<void> {
    await mkdir(this.scenesDir, { recursive: true });
    const scenes = await this.list();
    await this.writeManifest(scenes);
    await this.writeIndex(scenes);
  }

  async list(): Promise<SceneMeta[]> {
    try {
      return ManifestSchema.parse(JSON.parse(await readFile(join(this.scenesDir, MANIFEST_FILE), "utf8")));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }
  }

  async get(id: string): Promise<(SceneMeta & { code: string }) | undefined> {
    const meta = (await this.list()).find((scene) => scene.id === id);
    if (!meta) return undefined;
    return { ...meta, code: await readFile(this.sceneFile(id), "utf8") };
  }

  /** Checks the code compiles and has a default export, then writes the scene. */
  async save(input: SceneInput): Promise<SceneMeta> {
    const parsed = SceneInputSchema.safeParse(input);
    if (!parsed.success) throw new OperationError(z.prettifyError(parsed.error));
    const { code, ...meta } = parsed.data;
    await checkSceneCode(code);
    await writeAtomically(this.sceneFile(meta.id), code);
    const scenes = (await this.list()).filter((scene) => scene.id !== meta.id);
    scenes.push(meta);
    scenes.sort((a, b) => a.id.localeCompare(b.id));
    await this.writeManifest(scenes);
    await this.writeIndex(scenes);
    return meta;
  }

  async remove(id: string): Promise<void> {
    const scenes = await this.list();
    if (!scenes.some((scene) => scene.id === id)) throw new OperationError(`No scene "${id}".`);
    const remaining = scenes.filter((scene) => scene.id !== id);
    await this.writeManifest(remaining);
    await this.writeIndex(remaining);
    await rm(this.sceneFile(id), { force: true });
  }

  private sceneFile(id: string): string {
    return join(this.scenesDir, `${id}.tsx`);
  }

  private async writeManifest(scenes: SceneMeta[]): Promise<void> {
    await writeAtomically(join(this.scenesDir, MANIFEST_FILE), JSON.stringify(scenes, null, 2) + "\n");
  }

  private async writeIndex(scenes: SceneMeta[]): Promise<void> {
    const imports = scenes.map((scene, index) => `import Scene${index} from "./${scene.id}";`);
    const entries = scenes.map((scene, index) => `  ${JSON.stringify(scene.id)}: Scene${index},`);
    const source = [
      "// Written by the scene library on every scene change. Do not edit by hand.",
      'import type { ComponentType } from "react";',
      ...imports,
      "",
      "// Each scene has its own props type.",
      "export const sceneComponents: Record<string, ComponentType<any>> = {",
      ...entries,
      "};",
      "",
    ].join("\n");
    await writeAtomically(join(this.scenesDir, INDEX_FILE), source);
  }
}

/** Throws OperationError if the TSX does not compile or has no default export. */
async function checkSceneCode(code: string): Promise<void> {
  let compiled: string;
  try {
    compiled = (await transform(code, { loader: "tsx", format: "esm", jsx: "automatic" })).code;
  } catch (error) {
    throw new OperationError(`Scene code does not compile:\n${(error as Error).message}`);
  }
  if (!/export\s+default\b|as\s+default\b/.test(compiled)) {
    throw new OperationError("Scene code needs a default export: the React component to render.");
  }
}

async function writeAtomically(filePath: string, content: string): Promise<void> {
  const temp = `${filePath}.${process.pid}.tmp`;
  await writeFile(temp, content);
  await rename(temp, filePath);
}
