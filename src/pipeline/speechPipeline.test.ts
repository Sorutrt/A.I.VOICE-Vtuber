import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { SpeechPipeline } from "./speechPipeline.js";

async function tempDir() {
  return fs.mkdtemp(path.join(os.tmpdir(), "akanelive-pipeline-"));
}

test("SpeechPipeline serializes utterances and returns synthesized wav", async () => {
  const dir = await tempDir();
  const observed: string[] = [];
  const pipeline = new SpeechPipeline({
    workDir: dir,
    stt: {
      async transcribe(wavPath) {
        observed.push(`stt:${path.basename(wavPath)}`);
        return "  こんにちは   ";
      },
    },
    tts: {
      async synthesizeToFile(input) {
        observed.push(`tts:${input.text}`);
        const out = path.join(dir, `${observed.length}.wav`);
        await fs.writeFile(out, Buffer.from("RIFFtest"));
        return out;
      },
    },
  });

  const [first, second] = await Promise.all([
    pipeline.process({ wavBuffer: Buffer.from("a") }),
    pipeline.process({ wavBuffer: Buffer.from("b") }),
  ]);

  assert.equal(first.text, "こんにちは");
  assert.equal(first.audioMimeType, "audio/wav");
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
      async synthesizeToFile() {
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
