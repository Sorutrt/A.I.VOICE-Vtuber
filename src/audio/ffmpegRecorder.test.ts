import assert from "node:assert/strict";
import test from "node:test";
import { resolveFfmpegRecordArgs } from "./ffmpegRecorder.js";

test("resolveFfmpegRecordArgs records OpenAL default microphone to mono wav by default", () => {
  const args = resolveFfmpegRecordArgs({
    outputPath: "C:\\tmp\\utterance.wav",
  });

  assert.deepEqual(args, [
    "-hide_banner",
    "-loglevel",
    "error",
    "-f",
    "openal",
    "-i",
    "",
    "-ac",
    "1",
    "-ar",
    "16000",
    "-y",
    "C:\\tmp\\utterance.wav",
  ]);
});

test("resolveFfmpegRecordArgs records named OpenAL microphone", () => {
  const args = resolveFfmpegRecordArgs({
    outputPath: "out.wav",
    env: { AKANELIVE_MIC_DEVICE: "OpenAL Soft on マイク (Razer Seiren Mini)" },
  });

  assert.ok(args.includes("OpenAL Soft on マイク (Razer Seiren Mini)"));
});

test("resolveFfmpegRecordArgs still supports explicit dshow microphone", () => {
  const args = resolveFfmpegRecordArgs({
    outputPath: "out.wav",
    deviceName: "Microphone Array",
    backend: "dshow",
  });

  assert.ok(args.includes("dshow"));
  assert.ok(args.includes("audio=Microphone Array"));
});
