import fs from "node:fs/promises";
import path from "node:path";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { AivoiceService } from "./aivoice.js";
import { FfmpegRecorder } from "./audio/ffmpegRecorder.js";
import { SpeechPipeline } from "./pipeline/speechPipeline.js";
import { MoonshineVoiceSttService } from "./stt/moonshineVoice.js";

async function main(): Promise<void> {
  const workDir = path.resolve(process.cwd(), "voice", "recorded");
  const recorder = new FfmpegRecorder();
  const pipeline = new SpeechPipeline({
    workDir,
    stt: new MoonshineVoiceSttService(),
    tts: new AivoiceService({
      voicePreset: process.env.AIVOICE_VOICE_PRESET,
    }),
    voicePreset: process.env.AIVOICE_VOICE_PRESET,
  });
  const rl = readline.createInterface({ input, output });

  console.log("AkaneLive headless mode");
  console.log("Enter: 録音開始 / 無音が続くと自動で A.I.VOICE 再生 / 録音中 Enter: 手動停止 / q: 終了");
  console.log("マイクは AKANELIVE_MIC_DEVICE で指定できます。未指定時は ffmpeg の default を使います。");

  try {
    while (true) {
      const start = await rl.question("> ");
      if (start.trim().toLowerCase() === "q") {
        break;
      }

      const wavPath = path.join(workDir, `utterance-${Date.now()}.wav`);
      console.log("録音中...");
      await recorder.start(wavPath);

      const stop = await waitForStopInputOrSilence(rl, recorder);
      if (stop.type === "manual") {
        await recorder.stop();
      } else {
        console.log("無音を検知して録音停止");
      }
      if (stop.type === "manual" && stop.value.trim().toLowerCase() === "q") {
        break;
      }

      const wavBuffer = await fs.readFile(wavPath);
      await fs.unlink(wavPath).catch(() => undefined);
      console.log("STT -> A.I.VOICE 再生中...");
      const result = await pipeline.process({ wavBuffer });
      console.log(`認識: ${result.text}`);
    }
  } finally {
    await recorder.stop();
    rl.close();
  }
}

type StopInput = { type: "manual"; value: string } | { type: "silence" };

async function waitForStopInputOrSilence(
  rl: readline.Interface,
  recorder: FfmpegRecorder
): Promise<StopInput> {
  const abortController = new AbortController();
  const manualStop = rl
    .question("停止するには Enter > ", { signal: abortController.signal })
    .then((value): StopInput => ({ type: "manual", value }))
    .catch((error): StopInput => {
      if (error instanceof Error && error.name === "AbortError") {
        return { type: "silence" };
      }
      throw error;
    });
  const silenceStop = recorder.waitForStop().then((): StopInput => ({ type: "silence" }));
  const stop = await Promise.race([manualStop, silenceStop]);
  if (stop.type === "silence") {
    abortController.abort();
  }
  return stop;
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(message);
  process.exitCode = 1;
});
