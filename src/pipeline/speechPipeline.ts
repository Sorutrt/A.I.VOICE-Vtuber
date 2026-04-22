import fs from "node:fs/promises";
import path from "node:path";
import type { SpeakInput } from "../aivoice.js";
import type { SttService } from "../stt/moonshineVoice.js";

export type TtsService = {
  speak(input: SpeakInput): Promise<void>;
};

export type SpeechPipelineOptions = {
  workDir: string;
  stt: SttService;
  tts: TtsService;
  voicePreset?: string;
};

export type ProcessUtteranceInput = {
  wavBuffer: Buffer;
  voicePreset?: string;
};

export type ProcessUtteranceResult = {
  text: string;
};

export class SpeechPipeline {
  private readonly workDir: string;
  private readonly stt: SttService;
  private readonly tts: TtsService;
  private readonly voicePreset?: string;
  private tail: Promise<void> = Promise.resolve();
  private nextId = 0;

  constructor(options: SpeechPipelineOptions) {
    this.workDir = options.workDir;
    this.stt = options.stt;
    this.tts = options.tts;
    this.voicePreset = options.voicePreset;
  }

  process(input: ProcessUtteranceInput): Promise<ProcessUtteranceResult> {
    const utteranceId = this.nextUtteranceId();
    const task = this.tail.then(() => this.processNow(utteranceId, input));
    this.tail = task.then(
      () => undefined,
      () => undefined
    );
    return task;
  }

  private nextUtteranceId(): string {
    this.nextId += 1;
    return `utterance-${this.nextId}`;
  }

  private async processNow(
    utteranceId: string,
    input: ProcessUtteranceInput
  ): Promise<ProcessUtteranceResult> {
    await fs.mkdir(this.workDir, { recursive: true });
    const wavPath = path.join(this.workDir, `${utteranceId}.wav`);
    await fs.writeFile(wavPath, input.wavBuffer);

    try {
      const rawText = await this.stt.transcribe(wavPath);
      const text = normalizeSttText(rawText);
      if (!text) {
        throw new Error("音声認識結果が空です。");
      }

      await this.tts.speak({
        text,
        voicePreset: input.voicePreset ?? this.voicePreset,
      });
      return { text };
    } finally {
      await fs.unlink(wavPath).catch(() => undefined);
    }
  }
}

export function normalizeSttText(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}
