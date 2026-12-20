/** MediaProbe that reads media files with the ffprobe command. */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { MediaProbe, ProbeResult } from "../services";

const run = promisify(execFile);

interface FfprobeOutput {
  format?: { duration?: string };
  streams?: { codec_type?: string; width?: number; height?: number; duration?: string }[];
}

export class FfprobeMediaProbe implements MediaProbe {
  constructor(private readonly command = "ffprobe") {}

  async probe(filePath: string): Promise<ProbeResult> {
    const { stdout } = await run(this.command, [
      "-v",
      "error",
      "-print_format",
      "json",
      "-show_format",
      "-show_streams",
      filePath,
    ]);
    const output = JSON.parse(stdout) as FfprobeOutput;
    const streams = output.streams ?? [];
    const video = streams.find((stream) => stream.codec_type === "video");
    const hasAudio = streams.some((stream) => stream.codec_type === "audio");
    const duration = Number(output.format?.duration ?? video?.duration ?? 0);
    if (!(duration > 0)) throw new Error("no duration found; is this a video or audio file?");
    return {
      duration,
      width: video?.width ?? 0,
      height: video?.height ?? 0,
      hasVideo: Boolean(video),
      hasAudio,
    };
  }
}
