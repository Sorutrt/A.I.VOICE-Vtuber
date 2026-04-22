import fs from "node:fs/promises";
import path from "node:path";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { AivoiceService } from "./aivoice.js";
import { FfmpegRecorder } from "./audio/ffmpegRecorder.js";
import { runContinuousSpeechLoop } from "./continuousSpeechLoop.js";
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
  console.log("起動後すぐ録音します。無音が続くと自動で A.I.VOICE 再生し、次の録音へ戻ります。");
  console.log("録音中 Enter: 手動停止 / q + Enter: 終了");
  console.log("マイクは AKANELIVE_MIC_DEVICE で指定できます。未指定時は ffmpeg の default を使います。");

  try {
    await runContinuousSpeechLoop({
      workDir,
      recorder,
      pipeline,
      readStopInput: ({ signal }) => rl.question("", { signal }),
      log: (message) => console.log(message),
    });
  } finally {
    await recorder.stop();
    rl.close();
  }
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(message);
  process.exitCode = 1;
});
