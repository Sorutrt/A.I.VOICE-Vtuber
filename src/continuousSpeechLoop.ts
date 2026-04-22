import fs from "node:fs/promises";
import path from "node:path";

export type ContinuousRecorder = {
  start(outputPath: string): Promise<void>;
  stop(): Promise<void>;
  waitForStop(): Promise<void>;
};

export type ContinuousPipeline = {
  process(input: { wavBuffer: Buffer }): Promise<{ text: string }>;
};

export type StopInput = { type: "manual"; value: string } | { type: "silence" };

export type StopInputReader = (input: { signal: AbortSignal }) => Promise<string>;

export type ContinuousSpeechLoopOptions = {
  workDir: string;
  recorder: ContinuousRecorder;
  pipeline: ContinuousPipeline;
  readStopInput: StopInputReader;
  now?: () => number;
  log?: (message: string) => void;
  maxUtterances?: number;
};

export async function runContinuousSpeechLoop(
  options: ContinuousSpeechLoopOptions
): Promise<void> {
  const now = options.now ?? Date.now;
  const log = options.log ?? (() => undefined);
  let processedUtterances = 0;

  if (options.maxUtterances !== undefined && options.maxUtterances <= 0) {
    return;
  }

  while (true) {
    const wavPath = path.join(options.workDir, `utterance-${now()}.wav`);
    let wavBuffer: Buffer | null = null;

    try {
      log("録音中...");
      await options.recorder.start(wavPath);

      const stop = await waitForStopInputOrSilence({
        recorder: options.recorder,
        readStopInput: options.readStopInput,
      });

      if (stop.type === "manual") {
        await options.recorder.stop();
        if (stop.value.trim().toLowerCase() === "q") {
          break;
        }
      } else {
        log("無音を検知して録音停止");
      }

      wavBuffer = await fs.readFile(wavPath);
    } finally {
      await fs.unlink(wavPath).catch(() => undefined);
    }

    if (!wavBuffer) {
      continue;
    }

    log("STT -> A.I.VOICE 再生中...");
    try {
      const result = await options.pipeline.process({ wavBuffer });
      log(`認識: ${result.text}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      log(`処理失敗: ${message}`);
    }

    processedUtterances += 1;
    if (
      options.maxUtterances !== undefined &&
      processedUtterances >= options.maxUtterances
    ) {
      break;
    }
  }
}

export async function waitForStopInputOrSilence(input: {
  recorder: ContinuousRecorder;
  readStopInput: StopInputReader;
}): Promise<StopInput> {
  const abortController = new AbortController();
  const manualStop = input
    .readStopInput({ signal: abortController.signal })
    .then((value): StopInput => ({ type: "manual", value }))
    .catch((error): StopInput => {
      if (error instanceof Error && error.name === "AbortError") {
        return { type: "silence" };
      }
      throw error;
    });
  const silenceStop = input.recorder.waitForStop().then((): StopInput => ({ type: "silence" }));
  const stop = await Promise.race([manualStop, silenceStop]);
  if (stop.type === "silence") {
    abortController.abort();
  }
  return stop;
}
