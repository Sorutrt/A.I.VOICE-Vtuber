import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { runContinuousSpeechLoop } from "./continuousSpeechLoop.js";

async function tempDir() {
  return fs.mkdtemp(path.join(os.tmpdir(), "akanelive-continuous-"));
}

function abortError(): Error {
  const error = new Error("aborted");
  error.name = "AbortError";
  return error;
}

test("runContinuousSpeechLoop restarts recording after each silence stop", async () => {
  const dir = await tempDir();
  const started: string[] = [];
  const processed: string[] = [];
  let now = 1000;

  const recorder = {
    async start(wavPath: string) {
      started.push(path.basename(wavPath));
      await fs.writeFile(wavPath, `audio-${started.length}`);
    },
    async stop() {},
    async waitForStop() {},
  };

  await runContinuousSpeechLoop({
    workDir: dir,
    recorder,
    pipeline: {
      async process(input) {
        processed.push(input.wavBuffer.toString("utf8"));
        return { text: `text-${processed.length}` };
      },
    },
    readStopInput({ signal }) {
      return new Promise<string>((_, reject) => {
        signal.addEventListener("abort", () => reject(abortError()), { once: true });
      });
    },
    now: () => now++,
    log: () => undefined,
    maxUtterances: 2,
  });

  assert.deepEqual(started, ["utterance-1000.wav", "utterance-1001.wav"]);
  assert.deepEqual(processed, ["audio-1", "audio-2"]);
});

test("runContinuousSpeechLoop quits without processing when q is entered during recording", async () => {
  const dir = await tempDir();
  let stopped = false;
  let processed = false;

  await runContinuousSpeechLoop({
    workDir: dir,
    recorder: {
      async start(wavPath) {
        await fs.writeFile(wavPath, "audio");
      },
      async stop() {
        stopped = true;
      },
      async waitForStop() {
        return new Promise(() => undefined);
      },
    },
    pipeline: {
      async process() {
        processed = true;
        return { text: "should not process" };
      },
    },
    async readStopInput() {
      return "q";
    },
    now: () => 1,
    log: () => undefined,
  });

  assert.equal(stopped, true);
  assert.equal(processed, false);
});
