import assert from "node:assert/strict";
import test from "node:test";
import {
  HOST_STATUS,
  createAivoiceState,
  ensureAivoiceConnected,
  resolveVoicePresetName,
  type HostStatusValue,
  type TtsControlLike,
} from "./aivoice.js";

function createControl(overrides: Partial<{
  hostNames: string[];
  status: HostStatusValue;
  voiceNames: string[];
  voicePresetNames: string[];
}> = {}): TtsControlLike & { calls: string[] } {
  const calls: string[] = [];
  const control: TtsControlLike & { calls: string[] } = {
    calls,
    Status: overrides.status ?? HOST_STATUS.NotRunning,
    Version: "test-version",
    VoiceNames: overrides.voiceNames ?? ["琴葉 茜", "琴葉 葵"],
    VoicePresetNames: overrides.voicePresetNames ?? ["琴葉 茜", "琴葉 葵"],
    CurrentVoicePresetName: "",
    Text: "",
    Play() {
      calls.push("Play");
      control.Status = HOST_STATUS.Busy;
      setTimeout(() => {
        control.Status = HOST_STATUS.Idle;
      }, 0);
    },
    Stop() {
      calls.push("Stop");
      control.Status = HOST_STATUS.Idle;
    },
    GetAvailableHostNames() {
      calls.push("GetAvailableHostNames");
      return overrides.hostNames ?? ["AI.Talk.Editor.Api"];
    },
    Initialize(serviceName: string) {
      calls.push(`Initialize:${serviceName}`);
    },
    StartHost() {
      calls.push("StartHost");
      control.Status = HOST_STATUS.NotConnected;
    },
    Connect() {
      calls.push("Connect");
      control.Status = HOST_STATUS.Idle;
    },
    SaveAudioToFile(savePath: string) {
      calls.push(`SaveAudioToFile:${savePath}`);
    },
  };
  return control;
}

test("ensureAivoiceConnected initializes, starts host, and connects", async () => {
  const control = createControl();
  const state = createAivoiceState();

  await ensureAivoiceConnected(control, state);

  assert.deepEqual(control.calls, [
    "GetAvailableHostNames",
    "Initialize:AI.Talk.Editor.Api",
    "StartHost",
    "Connect",
  ]);
});

test("ensureAivoiceConnected initializes only once per state", async () => {
  const control = createControl({ status: HOST_STATUS.NotConnected });
  const state = createAivoiceState();

  await ensureAivoiceConnected(control, state);
  control.Status = HOST_STATUS.Idle;
  await ensureAivoiceConnected(control, state);

  assert.deepEqual(control.calls, [
    "GetAvailableHostNames",
    "Initialize:AI.Talk.Editor.Api",
    "Connect",
  ]);
});

test("ensureAivoiceConnected fails when no A.I.VOICE host is available", async () => {
  const control = createControl({ hostNames: [] });
  const state = createAivoiceState();

  await assert.rejects(
    () => ensureAivoiceConnected(control, state),
    /利用可能なA\.I\.VOICEのホストが見つかりません/
  );
});

test("resolveVoicePresetName uses exact preset and falls back for auto or unknown", () => {
  const voiceNames = ["琴葉 茜", "琴葉 葵"];
  const presetNames = ["琴葉 茜 - 配信用", "琴葉 葵"];

  assert.equal(
    resolveVoicePresetName(presetNames, voiceNames, "琴葉 茜 - 配信用"),
    "琴葉 茜 - 配信用"
  );
  assert.equal(resolveVoicePresetName(presetNames, voiceNames, "auto"), "琴葉 茜");
  assert.equal(resolveVoicePresetName(presetNames, voiceNames, ""), "琴葉 茜");
  assert.equal(resolveVoicePresetName(presetNames, voiceNames, "弦巻 マキ"), "琴葉 茜");
});

test("AivoiceService.playText sets text, voice preset, and starts playback without saving wav", async () => {
  const control = createControl({ status: HOST_STATUS.NotConnected });
  const { AivoiceService } = await import("./aivoice.js");
  const service = new AivoiceService({
    voicePreset: "琴葉 葵",
    controlFactory: () => control,
    playbackTimeoutMs: 100,
    pollIntervalMs: 1,
  });

  await service.playText({ text: "こんにちは" });

  assert.equal(control.Text, "こんにちは");
  assert.equal(control.CurrentVoicePresetName, "琴葉 葵");
  assert.ok(control.calls.includes("Play"));
  assert.equal(control.calls.some((call) => call.startsWith("SaveAudioToFile")), false);
});
