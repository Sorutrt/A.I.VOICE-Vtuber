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
  console.log("Enter: 録音開始 / もう一度 Enter: 録音停止して A.I.VOICE 再生 / q: 終了");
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

      const stop = await rl.question("停止するには Enter > ");
      await recorder.stop();
      if (stop.trim().toLowerCase() === "q") {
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

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(message);
  process.exitCode = 1;
});
