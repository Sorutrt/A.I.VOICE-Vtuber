import assert from "node:assert/strict";
import test from "node:test";
import {
  getDefaultMoonshineProjectDir,
  getMoonshineTimeoutMs,
  resolveMoonshineCommandSpec,
} from "./moonshineVoiceConfig.js";

test("default project dir points to tools/moonshine-voice", () => {
  assert.equal(
    getDefaultMoonshineProjectDir("C:\\workspace\\akanelive"),
    "C:\\workspace\\akanelive\\tools\\moonshine-voice"
  );
});

test("resolveMoonshineCommandSpec uses uv project by default", () => {
  const spec = resolveMoonshineCommandSpec("C:\\audio\\sample.wav", {
    cwd: "C:\\workspace\\akanelive",
    env: {},
  });

  assert.equal(spec.command, "uv");
  assert.deepEqual(spec.args, [
    "run",
    "--project",
    "C:\\workspace\\akanelive\\tools\\moonshine-voice",
    "--python",
    "3.12.12",
    "python",
    "C:\\workspace\\akanelive\\tools\\moonshine-voice\\moonshine_voice_cli.py",
    "--language",
    "ja",
    "C:\\audio\\sample.wav",
  ]);
});

test("resolveMoonshineCommandSpec supports explicit uv python version", () => {
  const spec = resolveMoonshineCommandSpec("C:\\audio\\sample.wav", {
    cwd: "C:\\workspace\\akanelive",
    env: { MOONSHINE_VOICE_UV_PYTHON: "3.12" },
  });

  assert.deepEqual(spec.args.slice(3, 5), ["--python", "3.12"]);
});

test("resolveMoonshineCommandSpec supports explicit binary and extra args", () => {
  const spec = resolveMoonshineCommandSpec("C:\\audio\\sample.wav", {
    cwd: "C:\\workspace\\akanelive",
    env: {
      MOONSHINE_VOICE_BIN: "C:\\tools\\moonshine-voice.cmd",
      MOONSHINE_VOICE_ARGS: "--model tiny --foo",
    },
  });

  assert.equal(spec.command, "C:\\tools\\moonshine-voice.cmd");
  assert.deepEqual(spec.args, ["--model", "tiny", "--foo", "C:\\audio\\sample.wav"]);
});

test("getMoonshineTimeoutMs defaults and accepts seconds from env", () => {
  assert.equal(getMoonshineTimeoutMs({}), 30_000);
  assert.equal(getMoonshineTimeoutMs({ MOONSHINE_VOICE_TIMEOUT_SEC: "7" }), 7_000);
});
