/**
 * Interfaces for the heavy outside work the server needs. The server depends
 * only on these; real implementations live in their own files and tests use
 * fakes.
 */
import type { TimedWord } from "../shared/captions";
import type { Project } from "../shared/project";

export interface ProbeResult {
  duration: number;
  width: number;
  height: number;
  hasVideo: boolean;
  hasAudio: boolean;
}

/** Reads duration, size and streams of a media file. */
export interface MediaProbe {
  probe(filePath: string): Promise<ProbeResult>;
}

/** Turns the speech in a media file into timed words. */
export interface Transcriber {
  transcribe(filePath: string, onProgress?: (progress: number, message?: string) => void): Promise<TimedWord[]>;
}

/** Renders the project to a video file or to one still frame. */
export interface VideoRenderer {
  renderVideo(project: Project, outputPath: string, onProgress: (progress: number) => void): Promise<void>;
  renderStill(project: Project, timeSeconds: number, outputPath: string): Promise<void>;
}
