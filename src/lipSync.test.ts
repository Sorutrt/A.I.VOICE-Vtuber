import assert from "node:assert/strict";
import test from "node:test";
import {
  createMouthOpenSmoother,
  createVTubeStudioInjectMessage,
  rmsToMouthOpen,
} from "./lipSync.js";

test("rmsToMouthOpen maps silence to zero and clamps loud values", () => {
  assert.equal(rmsToMouthOpen(0), 0);
  assert.equal(rmsToMouthOpen(0.01, { noiseFloor: 0.02, gain: 8 }), 0);
  assert.equal(rmsToMouthOpen(1, { noiseFloor: 0.02, gain: 8 }), 1);
});

test("rmsToMouthOpen scales values between noise floor and max", () => {
  const value = rmsToMouthOpen(0.08, { noiseFloor: 0.02, gain: 5 });
  assert.ok(value > 0.25 && value < 0.35);
});

test("createMouthOpenSmoother rises faster than it falls", () => {
  const smooth = createMouthOpenSmoother({ attack: 0.8, release: 0.2 });

  const rising = smooth(1);
  const falling = smooth(0);

  assert.equal(rising, 0.8);
  assert.equal(falling, 0.64);
});

test("createVTubeStudioInjectMessage targets MouthOpen in set mode", () => {
  const message = createVTubeStudioInjectMessage("req-1", 0.42);

  assert.equal(message.apiName, "VTubeStudioPublicAPI");
  assert.equal(message.messageType, "InjectParameterDataRequest");
  assert.equal(message.data.mode, "set");
  assert.deepEqual(message.data.parameterValues, [{ id: "MouthOpen", value: 0.42 }]);
});
