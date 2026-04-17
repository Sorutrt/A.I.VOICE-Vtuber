export type MouthOpenOptions = {
  noiseFloor?: number;
  gain?: number;
};

export type SmootherOptions = {
  attack?: number;
  release?: number;
};

export type VTubeStudioInjectMessage = {
  apiName: "VTubeStudioPublicAPI";
  apiVersion: "1.0";
  requestID: string;
  messageType: "InjectParameterDataRequest";
  data: {
    faceFound: false;
    mode: "set";
    parameterValues: Array<{ id: "MouthOpen"; value: number }>;
  };
};

export function rmsToMouthOpen(rms: number, options: MouthOpenOptions = {}): number {
  const noiseFloor = options.noiseFloor ?? 0.015;
  const gain = options.gain ?? 6;
  const normalized = (rms - noiseFloor) * gain;
  return clamp01(Number.isFinite(normalized) ? normalized : 0);
}

export function createMouthOpenSmoother(options: SmootherOptions = {}) {
  const attack = options.attack ?? 0.65;
  const release = options.release ?? 0.25;
  let current = 0;

  return (target: number): number => {
    const clampedTarget = clamp01(target);
    const amount = clampedTarget > current ? attack : release;
    current += (clampedTarget - current) * amount;
    current = Math.round(current * 1000) / 1000;
    return current;
  };
}

export function createVTubeStudioInjectMessage(
  requestID: string,
  mouthOpen: number
): VTubeStudioInjectMessage {
  return {
    apiName: "VTubeStudioPublicAPI",
    apiVersion: "1.0",
    requestID,
    messageType: "InjectParameterDataRequest",
    data: {
      faceFound: false,
      mode: "set",
      parameterValues: [{ id: "MouthOpen", value: clamp01(mouthOpen) }],
    },
  };
}

function clamp01(value: number): number {
  if (value <= 0) {
    return 0;
  }
  if (value >= 1) {
    return 1;
  }
  return value;
}
