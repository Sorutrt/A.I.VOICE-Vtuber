import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { SpeechPipeline, normalizeSttText } from "./speechPipeline.js";

async function tempDir() {
  return fs.mkdtemp(path.join(os.tmpdir(), "akanelive-pipeline-"));
}

test("normalizeSttText removes all whitespace from STT text", () => {
  assert.equal(normalizeSttText(" こ ん\u3000に\tち\nは "), "こんにちは");
});

test("SpeechPipeline serializes utterances and asks A.I.VOICE to play text", async () => {
  const dir = await tempDir();
  const observed: string[] = [];
  const pipeline = new SpeechPipeline({
    workDir: dir,
    stt: {
      async transcribe(wavPath) {
        observed.push(`stt:${path.basename(wavPath)}`);
        return "  こ ん に ち は   ";
      },
    },
    tts: {
      async speak(input) {
        observed.push(`tts:${input.text}`);
      },
    },
  });

  const [first, second] = await Promise.all([
    pipeline.process({ wavBuffer: Buffer.from("a") }),
    pipeline.process({ wavBuffer: Buffer.from("b") }),
  ]);

  assert.equal(first.text, "こんにちは");
  assert.equal(second.text, "こんにちは");
  assert.deepEqual(observed, [
    "stt:utterance-1.wav",
    "tts:こんにちは",
    "stt:utterance-2.wav",
    "tts:こんにちは",
  ]);
});

test("SpeechPipeline rejects empty STT results before TTS", async () => {
  const dir = await tempDir();
  let ttsCalled = false;
  const pipeline = new SpeechPipeline({
    workDir: dir,
    stt: {
      async transcribe() {
        return "   ";
      },
    },
    tts: {
      async speak() {
        ttsCalled = true;
        throw new Error("should not be called");
      },
    },
  });

  await assert.rejects(
    () => pipeline.process({ wavBuffer: Buffer.from("a") }),
    /音声認識結果が空です/
  );
  assert.equal(ttsCalled, false);
});
