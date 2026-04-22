import assert from "node:assert/strict";
import test from "node:test";
import {
  createSilenceStopState,
  getSilenceStopConfig,
  resolveFfmpegRecordArgs,
  updateSilenceStopState,
} from "./ffmpegRecorder.js";

test("resolveFfmpegRecordArgs records OpenAL default microphone to mono wav by default", () => {
  const args = resolveFfmpegRecordArgs({
    outputPath: "C:\\tmp\\utterance.wav",
    silenceStop: null,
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

test("resolveFfmpegRecordArgs adds silence detection when enabled", () => {
  const args = resolveFfmpegRecordArgs({
    outputPath: "out.wav",
    env: {
      AKANELIVE_SILENCE_STOP_SEC: "1.5",
      AKANELIVE_SILENCE_NOISE_DB: "-50",
    },
  });

  assert.ok(args.includes("info"));
  assert.ok(args.includes("-af"));
  assert.ok(args.includes("silencedetect=noise=-50dB:d=1.5"));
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
    silenceStop: null,
  });

  assert.ok(args.includes("dshow"));
  assert.ok(args.includes("audio=Microphone Array"));
});

test("getSilenceStopConfig defaults to one second and can be disabled", () => {
  assert.deepEqual(getSilenceStopConfig({}), { durationSec: 1, noiseDb: -45 });
  assert.equal(getSilenceStopConfig({ AKANELIVE_SILENCE_STOP_SEC: "0" }), null);
});

test("updateSilenceStopState ignores initial silence before speech", () => {
  const state = createSilenceStopState();

  assert.equal(updateSilenceStopState(state, "[silencedetect] silence_start: 0"), false);
  assert.equal(updateSilenceStopState(state, "[silencedetect] silence_end: 2.1 | silence_duration: 2.1"), false);
  assert.equal(updateSilenceStopState(state, "[silencedetect] silence_start: 4.2"), true);
});

test("updateSilenceStopState stops when silence starts after immediate speech", () => {
  const state = createSilenceStopState();

  assert.equal(updateSilenceStopState(state, "[silencedetect] silence_start: 3.4"), true);
});
