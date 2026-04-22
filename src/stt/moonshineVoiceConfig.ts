import path from "node:path";

export type MoonshineEnv = Record<string, string | undefined>;

export type CommandSpec = {
  command: string;
  args: string[];
};

export type ResolveMoonshineCommandOptions = {
  cwd?: string;
  env?: MoonshineEnv;
};

const DEFAULT_TIMEOUT_SEC = 30;

export function getDefaultMoonshineProjectDir(cwd: string = process.cwd()): string {
  return path.resolve(cwd, "tools", "moonshine-voice");
}

function parseExtraArgs(raw: string | undefined): string[] {
  if (!raw) {
    return [];
  }
  return raw
    .split(/\s+/)
    .map((arg) => arg.trim())
    .filter(Boolean);
}

export function resolveMoonshineCommandSpec(
  wavPath: string,
  options: ResolveMoonshineCommandOptions = {}
): CommandSpec {
  const cwd = options.cwd ?? process.cwd();
  const env = options.env ?? process.env;
  const extraArgs = parseExtraArgs(env.MOONSHINE_VOICE_ARGS);
  const explicitBin = env.MOONSHINE_VOICE_BIN?.trim();
  if (explicitBin) {
    return { command: explicitBin, args: [...extraArgs, wavPath] };
  }

  const projectDir = env.MOONSHINE_VOICE_UV_PROJECT?.trim() || getDefaultMoonshineProjectDir(cwd);
  const uvBin = env.MOONSHINE_VOICE_UV_BIN?.trim() || "uv";
  const uvPython = env.MOONSHINE_VOICE_UV_PYTHON?.trim() || "3.12.12";
  const scriptPath = path.resolve(projectDir, "moonshine_voice_cli.py");
  const languageArgs = extraArgs.includes("--language") ? [] : ["--language", "ja"];

  return {
    command: uvBin,
    args: [
      "run",
      "--project",
      projectDir,
      "--python",
      uvPython,
      "python",
      scriptPath,
      ...languageArgs,
      ...extraArgs,
      wavPath,
    ],
  };
}

export function getMoonshineTimeoutMs(env: MoonshineEnv = process.env): number {
  const parsed = Number.parseInt(env.MOONSHINE_VOICE_TIMEOUT_SEC ?? "", 10);
  if (Number.isFinite(parsed) && parsed > 0) {
    return parsed * 1000;
  }
  return DEFAULT_TIMEOUT_SEC * 1000;
}
