/** Saves the words of each transcribed media file, so a file is transcribed only once. */
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { TimedWord } from "../shared/captions";
import type { Transcriber } from "./services";

export class TranscriptCache {
  constructor(
    private readonly dir: string,
    private readonly transcriber: Transcriber,
  ) {}

  async wordsFor(
    mediaId: string,
    mediaPath: string,
    onProgress?: (progress: number, message?: string) => void,
  ): Promise<TimedWord[]> {
    const cacheFile = join(this.dir, `${mediaId}.json`);
    try {
      return JSON.parse(await readFile(cacheFile, "utf8")) as TimedWord[];
    } catch {
      const words = await this.transcriber.transcribe(mediaPath, onProgress);
      await mkdir(this.dir, { recursive: true });
      await writeFile(cacheFile, JSON.stringify(words));
      return words;
    }
  }

  /** Deletes the saved words of a media file, if any. */
  async remove(mediaId: string): Promise<void> {
    await rm(join(this.dir, `${mediaId}.json`), { force: true });
  }
}
