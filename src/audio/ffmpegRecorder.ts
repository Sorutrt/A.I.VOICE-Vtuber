import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";

export type FfmpegRecorderEnv = Record<string, string | undefined>;

export type FfmpegRecordOptions = {
  outputPath: string;
  deviceName?: string;
  ffmpegBin?: string;
  backend?: "openal" | "dshow";
  silenceStop?: SilenceStopConfig | null;
  env?: FfmpegRecorderEnv;
};

export type SilenceStopConfig = {
  durationSec: number;
  noiseDb: number;
};

export type SilenceStopState = {
  heardSpeech: boolean;
  shouldStop: boolean;
  partialLine: string;
};

const DEFAULT_SILENCE_STOP_SEC = 1;
const DEFAULT_SILENCE_NOISE_DB = -45;

export function resolveFfmpegRecordArgs(options: FfmpegRecordOptions): string[] {
  const env = options.env ?? process.env;
  const backend = options.backend ?? readBackend(env);
  const deviceName = options.deviceName ?? env.AKANELIVE_MIC_DEVICE;
  const input = backend === "dshow" ? `audio=${deviceName ?? ""}` : deviceName ?? "";
  const silenceStop =
    options.silenceStop === undefined ? getSilenceStopConfig(env) : options.silenceStop;
  return [
    "-hide_banner",
    "-loglevel",
    silenceStop ? "info" : "error",
    "-f",
    backend,
    "-i",
    input,
    "-ac",
    "1",
    "-ar",
    "16000",
    ...(silenceStop
      ? [
          "-af",
          `silencedetect=noise=${silenceStop.noiseDb}dB:d=${silenceStop.durationSec}`,
        ]
      : []),
    "-y",
    options.outputPath,
  ];
}

function readBackend(env: FfmpegRecorderEnv): "openal" | "dshow" {
  const raw = env.AKANELIVE_AUDIO_BACKEND?.trim().toLowerCase();
  return raw === "dshow" ? "dshow" : "openal";
}

export function getSilenceStopConfig(
  env: FfmpegRecorderEnv = process.env
): SilenceStopConfig | null {
  const durationSec = parsePositiveNumber(
    env.AKANELIVE_SILENCE_STOP_SEC,
    DEFAULT_SILENCE_STOP_SEC
  );
  if (durationSec <= 0) {
    return null;
  }

  return {
    durationSec,
    noiseDb: parseNumber(env.AKANELIVE_SILENCE_NOISE_DB, DEFAULT_SILENCE_NOISE_DB),
  };
}

function parsePositiveNumber(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === "") {
    return fallback;
  }
  const parsed = Number.parseFloat(raw);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }
  return parsed;
}

function parseNumber(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === "") {
    return fallback;
  }
  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function createSilenceStopState(): SilenceStopState {
  return {
    heardSpeech: false,
    shouldStop: false,
    partialLine: "",
  };
}

export function updateSilenceStopState(state: SilenceStopState, chunk: string): boolean {
  const text = `${state.partialLine}${chunk}`;
  state.partialLine = text.slice(-200);

  for (const match of text.matchAll(/silence_(start|end):\s*([0-9.]+)/g)) {
    if (match[1] === "end") {
      state.heardSpeech = true;
      continue;
    }

    const startSec = Number.parseFloat(match[2] ?? "");
    if (Number.isFinite(startSec) && (state.heardSpeech || startSec > 0)) {
      state.shouldStop = true;
    }
  }

  return state.shouldStop;
}

export class FfmpegRecorder {
  private process: ReturnType<typeof spawn> | null = null;
  private readonly ffmpegBin: string;
  private readonly deviceName?: string;
  private readonly backend?: "openal" | "dshow";
  private readonly silenceStop: SilenceStopConfig | null;
  private closePromise: Promise<void> | null = null;
  private resolveClose: (() => void) | null = null;
  private stopping = false;

  constructor(
    options: {
      ffmpegBin?: string;
      deviceName?: string;
      backend?: "openal" | "dshow";
      silenceStop?: SilenceStopConfig | null;
    } = {}
  ) {
    this.ffmpegBin = options.ffmpegBin ?? process.env.FFMPEG_BIN ?? "ffmpeg";
    this.deviceName = options.deviceName ?? process.env.AKANELIVE_MIC_DEVICE;
    this.backend = options.backend ?? readBackend(process.env);
    this.silenceStop =
      options.silenceStop === undefined ? getSilenceStopConfig(process.env) : options.silenceStop;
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
      backend: this.backend,
      silenceStop: this.silenceStop,
    });
    const child = spawn(this.ffmpegBin, args, {
      windowsHide: true,
      stdio: ["pipe", "ignore", "pipe"],
    });
    this.process = child;
    this.stopping = false;
    this.closePromise = new Promise<void>((resolve) => {
      this.resolveClose = resolve;
    });

    let stderr = "";
    const silenceState = this.silenceStop ? createSilenceStopState() : null;
    child.stderr?.setEncoding("utf8");
    child.stderr?.on("data", (chunk) => {
      stderr += chunk;
      if (stderr.length > 8_000) {
        stderr = stderr.slice(-8_000);
      }
      if (silenceState && !this.stopping && updateSilenceStopState(silenceState, chunk)) {
        void this.stop();
      }
    });
    child.once("exit", (code) => {
      if (this.process && code !== 0 && code !== null && !this.stopping) {
        console.error(`ffmpeg録音が終了しました code=${code}: ${stderr.trim()}`);
      }
      this.process = null;
    });
    child.once("close", () => {
      this.resolveClose?.();
      this.resolveClose = null;
      this.closePromise = null;
      this.stopping = false;
    });
    await new Promise((resolve) => setTimeout(resolve, 300));
    if (!this.process) {
      throw new Error(`ffmpeg録音を開始できませんでした: ${stderr.trim()}`);
    }
  }

  async waitForStop(): Promise<void> {
    await this.closePromise;
  }

  async stop(): Promise<void> {
    const child = this.process;
    if (!child) {
      await this.closePromise;
      return;
    }
    this.stopping = true;
    await new Promise<void>((resolve) => {
      child.once("close", () => resolve());
      child.stdin?.write("q");
      child.stdin?.end();
      const timer = setTimeout(() => {
        if (!child.killed) {
          child.kill();
        }
      }, 2_000);
      timer.unref();
    });
    this.process = null;
  }
}
