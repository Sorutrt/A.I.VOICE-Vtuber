import fs from "node:fs";
import path from "node:path";

export const HOST_STATUS = {
  NotRunning: 0,
  NotConnected: 1,
  Idle: 2,
  Busy: 3,
} as const;

export type HostStatusValue = (typeof HOST_STATUS)[keyof typeof HOST_STATUS];

export type AivoiceState = {
  initialized: boolean;
  serviceName?: string;
  connectPromise: Promise<void> | null;
};

export type TtsControlLike = {
  GetAvailableHostNames: () => string[];
  Initialize: (serviceName: string) => unknown;
  StartHost: () => unknown;
  Connect: () => unknown;
  Status: HostStatusValue;
  Version?: string;
  VoiceNames: string[];
  VoicePresetNames: string[];
  CurrentVoicePresetName: string;
  Text: string;
  Play: () => unknown;
  Stop: () => unknown;
  SaveAudioToFile: (savePath: string) => unknown;
};

export type AivoiceServiceOptions = {
  outputDir?: string;
  voicePreset?: string;
  controlFactory?: () => Promise<TtsControlLike> | TtsControlLike;
  outputTimeoutMs?: number;
  playbackTimeoutMs?: number;
  pollIntervalMs?: number;
};

export type SynthesizeInput = {
  text: string;
  voicePreset?: string;
};

export type SpeakInput = SynthesizeInput;

const DEFAULT_OUTPUT_TIMEOUT_MS = 15_000;
const DEFAULT_PLAYBACK_TIMEOUT_MS = 120_000;
const DEFAULT_POLL_INTERVAL_MS = 100;
const defaultState = createAivoiceState();

let defaultControl: TtsControlLike | null = null;

export function createAivoiceState(): AivoiceState {
  return { initialized: false, serviceName: undefined, connectPromise: null };
}

function resolveHostName(control: TtsControlLike): string {
  const hostNames = control.GetAvailableHostNames();
  if (!hostNames || hostNames.length === 0) {
    throw new Error("利用可能なA.I.VOICEのホストが見つかりません。");
  }
  return hostNames[0];
}

export function resolveVoicePresetName(
  voicePresetNames: string[],
  voiceNames: string[],
  voicePreset?: string
): string {
  const trimmedPreset = (voicePreset ?? "").trim();
  const normalizedPreset = trimmedPreset.toLowerCase() === "auto" ? "" : trimmedPreset;
  const hasPreset =
    normalizedPreset &&
    (voicePresetNames.includes(normalizedPreset) || voiceNames.includes(normalizedPreset));
  if (hasPreset) {
    return normalizedPreset;
  }
  return voiceNames[0] ?? "";
}

export async function ensureAivoiceConnected(
  control: TtsControlLike,
  state: AivoiceState
): Promise<void> {
  if (state.connectPromise) {
    return state.connectPromise;
  }

  state.connectPromise = (async () => {
    if (!state.initialized) {
      const serviceName = resolveHostName(control);
      state.serviceName = serviceName;
      await Promise.resolve(control.Initialize(serviceName));
      state.initialized = true;
    }

    if (control.Status === HOST_STATUS.NotRunning) {
      await Promise.resolve(control.StartHost());
    }

    if (control.Status === HOST_STATUS.NotConnected) {
      await Promise.resolve(control.Connect());
    }
  })();

  try {
    await state.connectPromise;
  } finally {
    state.connectPromise = null;
  }
}

async function createDefaultTtsControl(): Promise<TtsControlLike> {
  if (defaultControl) {
    return defaultControl;
  }
  let winaxModule: unknown;
  try {
    winaxModule = await import("winax");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(
      `winaxを読み込めません。A.I.VOICE連携にはWindowsでwinaxのビルドが必要です: ${message}`
    );
  }
  const activeX = (winaxModule as { default?: unknown }).default ?? winaxModule;
  const factory = activeX as { Object?: new (name: string) => unknown };
  if (typeof factory.Object !== "function") {
    throw new Error("winaxのActiveX Objectファクトリが見つかりません。");
  }
  defaultControl = new factory.Object("AI.Talk.Editor.Api.TtsControl") as TtsControlLike;
  return defaultControl;
}

export class AivoiceService {
  private readonly outputDir: string;
  private readonly voicePreset?: string;
  private readonly outputTimeoutMs: number;
  private readonly playbackTimeoutMs: number;
  private readonly pollIntervalMs: number;
  private readonly controlFactory: () => Promise<TtsControlLike> | TtsControlLike;
  private readonly state = defaultState;

  constructor(options: AivoiceServiceOptions) {
    this.outputDir = options.outputDir ?? path.resolve(process.cwd(), "voice", "generated");
    this.voicePreset = options.voicePreset;
    this.outputTimeoutMs = options.outputTimeoutMs ?? DEFAULT_OUTPUT_TIMEOUT_MS;
    this.playbackTimeoutMs = options.playbackTimeoutMs ?? DEFAULT_PLAYBACK_TIMEOUT_MS;
    this.pollIntervalMs = options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
    this.controlFactory = options.controlFactory ?? createDefaultTtsControl;
  }

  async speak(input: SpeakInput): Promise<void> {
    await this.playText(input);
  }

  async playText(input: SpeakInput): Promise<void> {
    const control = await this.prepareControl(input.voicePreset);
    await waitUntilNotBusy(control, this.playbackTimeoutMs, this.pollIntervalMs);

    control.Text = input.text;
    await Promise.resolve(control.Play());
    await waitUntilNotBusy(control, this.playbackTimeoutMs, this.pollIntervalMs);
  }

  async synthesizeToFile(input: SynthesizeInput): Promise<string> {
    await fs.promises.mkdir(this.outputDir, { recursive: true });
    const control = await this.prepareControl(input.voicePreset);

    const startedAt = Date.now();
    control.Text = input.text;
    await Promise.resolve(control.SaveAudioToFile(this.outputDir));

    const wavPath = await waitForLatestWavFileAfter(
      this.outputDir,
      startedAt,
      this.outputTimeoutMs
    );
    if (!wavPath) {
      throw new Error(`A.I.VOICEのWAV出力が見つかりません: ${this.outputDir}`);
    }
    return wavPath;
  }

  private async prepareControl(voicePreset?: string): Promise<TtsControlLike> {
    const control = await this.controlFactory();
    await ensureAivoiceConnected(control, this.state);

    const resolvedPreset = resolveVoicePresetName(
      control.VoicePresetNames ?? [],
      control.VoiceNames ?? [],
      voicePreset ?? this.voicePreset
    );
    if (resolvedPreset) {
      control.CurrentVoicePresetName = resolvedPreset;
    }
    return control;
  }
}

async function waitUntilNotBusy(
  control: TtsControlLike,
  timeoutMs: number,
  pollIntervalMs: number
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (control.Status === HOST_STATUS.Busy) {
    if (Date.now() >= deadline) {
      await Promise.resolve(control.Stop());
      throw new Error("A.I.VOICEの再生完了待ちがタイムアウトしました。");
    }
    await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
  }
}

export async function waitForLatestWavFileAfter(
  dir: string,
  sinceMs: number,
  timeoutMs: number
): Promise<string | null> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() <= deadline) {
    const wavPath = findLatestWavFileAfter(dir, sinceMs);
    if (wavPath) {
      return wavPath;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return null;
}

export function findLatestWavFileAfter(dir: string, sinceMs: number): string | null {
  if (!fs.existsSync(dir)) {
    return null;
  }
  const latest = fs
    .readdirSync(dir)
    .filter((fileName) => fileName.toLowerCase().endsWith(".wav"))
    .map((fileName) => {
      const filePath = path.resolve(dir, fileName);
      const stat = fs.statSync(filePath);
      return stat.isFile() ? { filePath, mtimeMs: stat.mtimeMs } : null;
    })
    .filter((item): item is { filePath: string; mtimeMs: number } => item !== null)
    .filter((item) => item.mtimeMs >= sinceMs)
    .sort((a, b) => a.mtimeMs - b.mtimeMs)
    .pop();
  return latest?.filePath ?? null;
}
