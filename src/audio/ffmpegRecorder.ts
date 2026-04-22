import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";

export type FfmpegRecorderEnv = Record<string, string | undefined>;

export type FfmpegRecordOptions = {
  outputPath: string;
  deviceName?: string;
  ffmpegBin?: string;
  env?: FfmpegRecorderEnv;
};

export function resolveFfmpegRecordArgs(options: FfmpegRecordOptions): string[] {
  const env = options.env ?? process.env;
  const deviceName = options.deviceName ?? env.AKANELIVE_MIC_DEVICE ?? "default";
  return [
    "-hide_banner",
    "-loglevel",
    "error",
    "-f",
    "dshow",
    "-i",
    `audio=${deviceName}`,
    "-ac",
    "1",
    "-ar",
    "16000",
    "-y",
    options.outputPath,
  ];
}

export class FfmpegRecorder {
  private process: ReturnType<typeof spawn> | null = null;
  private readonly ffmpegBin: string;
  private readonly deviceName?: string;

  constructor(options: { ffmpegBin?: string; deviceName?: string } = {}) {
    this.ffmpegBin = options.ffmpegBin ?? process.env.FFMPEG_BIN ?? "ffmpeg";
    this.deviceName = options.deviceName ?? process.env.AKANELIVE_MIC_DEVICE;
  }

  async start(outputPath: string): Promise<void> {
    if (this.process) {
      throw new Error("録音はすでに開始されています。");
    }
    await fs.mkdir(path.dirname(outputPath), { recursive: true });

    const args = resolveFfmpegRecordArgs({
      outputPath,
      deviceName: this.deviceName,
      ffmpegBin: this.ffmpegBin,
    });
    const child = spawn(this.ffmpegBin, args, {
      windowsHide: true,
      stdio: ["pipe", "ignore", "pipe"],
    });
    this.process = child;

    let stderr = "";
    child.stderr?.setEncoding("utf8");
    child.stderr?.on("data", (chunk) => {
      stderr += chunk;
    });
    child.once("exit", (code) => {
      if (this.process && code !== 0 && code !== null) {
        console.error(`ffmpeg録音が終了しました code=${code}: ${stderr.trim()}`);
      }
      this.process = null;
    });
    await new Promise((resolve) => setTimeout(resolve, 300));
    if (!this.process) {
      throw new Error(`ffmpeg録音を開始できませんでした: ${stderr.trim()}`);
    }
  }

  async stop(): Promise<void> {
    const child = this.process;
    if (!child) {
      return;
    }
    await new Promise<void>((resolve) => {
      child.once("close", () => resolve());
      child.stdin?.write("q");
      child.stdin?.end();
      setTimeout(() => {
        if (!child.killed) {
          child.kill();
        }
      }, 2_000);
    });
    this.process = null;
  }
}
