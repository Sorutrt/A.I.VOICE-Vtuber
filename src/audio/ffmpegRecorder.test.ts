import assert from "node:assert/strict";
import test from "node:test";
import { resolveFfmpegRecordArgs } from "./ffmpegRecorder.js";

test("resolveFfmpegRecordArgs records Windows dshow microphone to mono wav", () => {
  const args = resolveFfmpegRecordArgs({
    outputPath: "C:\\tmp\\utterance.wav",
    deviceName: "Microphone Array",
  });

  assert.deepEqual(args, [
    "-hide_banner",
    "-loglevel",
    "error",
    "-f",
    "dshow",
    "-i",
    "audio=Microphone Array",
    "-ac",
    "1",
    "-ar",
    "16000",
    "-y",
    "C:\\tmp\\utterance.wav",
  ]);
});

test("resolveFfmpegRecordArgs uses env default device", () => {
  const args = resolveFfmpegRecordArgs({
    outputPath: "out.wav",
    env: { AKANELIVE_MIC_DEVICE: "default" },
  });

  assert.ok(args.includes("audio=default"));
});
