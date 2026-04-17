import { spawn } from "node:child_process";
import fs from "node:fs";
import {
  getMoonshineTimeoutMs,
  resolveMoonshineCommandSpec,
  type ResolveMoonshineCommandOptions,
} from "./moonshineVoiceConfig.js";

export type SttService = {
  transcribe(wavPath: string): Promise<string>;
};

export type MoonshineVoiceSttOptions = ResolveMoonshineCommandOptions & {
  timeoutMs?: number;
};

export class MoonshineVoiceSttService implements SttService {
  private readonly options: MoonshineVoiceSttOptions;

  constructor(options: MoonshineVoiceSttOptions = {}) {
    this.options = options;
  }

  async transcribe(wavPath: string): Promise<string> {
    if (!fs.existsSync(wavPath)) {
      throw new Error(`STT入力WAVが見つかりません: ${wavPath}`);
    }

    const spec = resolveMoonshineCommandSpec(wavPath, this.options);
    const timeoutMs = this.options.timeoutMs ?? getMoonshineTimeoutMs(this.options.env);
    return runCommandForText(spec.command, spec.args, timeoutMs);
  }
}

async function runCommandForText(
  command: string,
  args: string[],
  timeoutMs: number
): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) {
        return;
      }
      settled = true;
      child.kill();
      reject(new Error(`Moonshine Voiceがタイムアウトしました (${timeoutMs}ms)。`));
    }, timeoutMs);

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("error", (error) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      if (code !== 0) {
        reject(new Error(`Moonshine Voiceが失敗しました (code=${code}): ${stderr.trim()}`));
        return;
      }
      resolve(stdout.trim());
    });
  });
}
