/**
 * Transcriber that runs whisper.cpp locally. On first use it installs
 * whisper.cpp and downloads the model into the given folder.
 */
import { execFile } from "node:child_process";
import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import {
  downloadWhisperModel,
  installWhisperCpp,
  toCaptions,
  transcribe,
  type WhisperModel,
} from "@remotion/install-whisper-cpp";
import { mergeTokensIntoWords, type TimedWord } from "../../shared/captions";
import type { Transcriber } from "../services";

const run = promisify(execFile);

export interface WhisperOptions {
  /** Folder for whisper.cpp and its models. */
  dir: string;
  model: WhisperModel;
  /** whisper.cpp release; 1.5.5 builds with plain `make`. */
  version: string;
}

export class WhisperTranscriber implements Transcriber {
  private setup: Promise<void> | undefined;

  constructor(private readonly options: WhisperOptions) {}

  private get whisperPath(): string {
    return join(this.options.dir, `whisper.cpp-${this.options.version}`);
  }

  /** Installs whisper.cpp and the model once; later calls reuse them. */
  ensureInstalled(onProgress?: (progress: number, message?: string) => void): Promise<void> {
    this.setup ??= (async () => {
      await mkdir(this.options.dir, { recursive: true });
      onProgress?.(0, "Installing whisper.cpp (first run only)");
      await installWhisperCpp({ to: this.whisperPath, version: this.options.version, printOutput: false });
      onProgress?.(0, `Downloading Whisper model ${this.options.model} (first run only)`);
      await downloadWhisperModel({
        model: this.options.model,
        folder: this.whisperPath,
        printOutput: false,
        onProgress: (downloaded, total) => onProgress?.(total ? (downloaded / total) * 0.3 : 0, "Downloading model"),
      });
    })().catch((error) => {
      this.setup = undefined;
      throw error;
    });
    return this.setup;
  }

  async transcribe(filePath: string, onProgress?: (progress: number, message?: string) => void): Promise<TimedWord[]> {
    await this.ensureInstalled(onProgress);
    const wavPath = `${filePath}.16k.wav`;
    onProgress?.(0.3, "Extracting audio");
    await run("ffmpeg", ["-y", "-i", filePath, "-vn", "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", wavPath]);
    try {
      const output = await transcribe({
        inputPath: wavPath,
        whisperPath: this.whisperPath,
        whisperCppVersion: this.options.version,
        model: this.options.model,
        tokenLevelTimestamps: true,
        printOutput: false,
        onProgress: (progress) => onProgress?.(0.3 + progress * 0.7, "Transcribing"),
      });
      const tokens = toCaptions({ whisperCppOutput: output }).captions.map((caption) => ({
        text: caption.text,
        start: caption.startMs / 1000,
        end: caption.endMs / 1000,
      }));
      return mergeTokensIntoWords(tokens);
    } finally {
      await rm(wavPath, { force: true });
    }
  }
}
