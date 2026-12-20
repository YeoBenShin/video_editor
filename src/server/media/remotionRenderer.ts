/**
 * VideoRenderer that renders the project with Remotion in headless Chrome.
 * The Remotion bundle is built once and built again when a scene file changes.
 */
import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { bundle } from "@remotion/bundler";
import { renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import type { Project } from "../../shared/project";
import type { ProjectRenderProps } from "../../remotion/ProjectVideo";
import type { VideoRenderer } from "../services";

export interface RemotionRendererOptions {
  /** The Remotion entry file (src/remotion/index.ts). */
  entryPoint: string;
  scenesDir: string;
  /** Address of the editor server, which serves the media files to Chrome. */
  editorUrl: () => string;
}

const COMPOSITION_ID = "Project";

export class RemotionRenderer implements VideoRenderer {
  private bundled: { key: string; location: Promise<string> } | undefined;

  constructor(private readonly options: RemotionRendererOptions) {}

  async renderVideo(project: Project, outputPath: string, onProgress: (progress: number) => void): Promise<void> {
    const { serveUrl, composition, inputProps } = await this.prepare(project);
    await renderMedia({
      serveUrl,
      composition,
      inputProps,
      codec: "h264",
      outputLocation: outputPath,
      onProgress: ({ progress }) => onProgress(progress),
    });
  }

  async renderStill(project: Project, timeSeconds: number, outputPath: string): Promise<void> {
    const { serveUrl, composition, inputProps } = await this.prepare(project);
    const frame = Math.min(Math.round(timeSeconds * project.fps), composition.durationInFrames - 1);
    await renderStill({ serveUrl, composition, inputProps, frame: Math.max(0, frame), output: outputPath });
  }

  private async prepare(project: Project) {
    const serveUrl = await this.bundleLocation();
    const inputProps: ProjectRenderProps = { project, mediaBaseUrl: `${this.options.editorUrl()}/media/` };
    const composition = await selectComposition({ serveUrl, id: COMPOSITION_ID, inputProps });
    return { serveUrl, composition, inputProps };
  }

  /** Bundles again only when a scene file is added, removed or changed. */
  private async bundleLocation(): Promise<string> {
    const key = await this.scenesKey();
    if (this.bundled?.key !== key) {
      const location = bundle({ entryPoint: this.options.entryPoint });
      location.catch(() => {
        if (this.bundled?.location === location) this.bundled = undefined;
      });
      this.bundled = { key, location };
    }
    return this.bundled.location;
  }

  private async scenesKey(): Promise<string> {
    const files = (await readdir(this.options.scenesDir)).sort();
    const stamps = await Promise.all(
      files.map(async (file) => `${file}:${(await stat(join(this.options.scenesDir, file))).mtimeMs}`),
    );
    return stamps.join("|");
  }
}
