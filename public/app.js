const backendStatus = document.querySelector("#backendStatus");
const micStatus = document.querySelector("#micStatus");
const vtsStatus = document.querySelector("#vtsStatus");
const startMicButton = document.querySelector("#startMicButton");
const stopMicButton = document.querySelector("#stopMicButton");
const connectVtsButton = document.querySelector("#connectVtsButton");
const resetMouthButton = document.querySelector("#resetMouthButton");
const voicePresetInput = document.querySelector("#voicePresetInput");
const vtsUrlInput = document.querySelector("#vtsUrlInput");
const micMeterBar = document.querySelector("#micMeterBar");
const mouthMeterBar = document.querySelector("#mouthMeterBar");
const logList = document.querySelector("#logList");
const waveCanvas = document.querySelector("#waveCanvas");
const waveCtx = waveCanvas.getContext("2d");

const vadConfig = {
  startThreshold: 0.028,
  silenceThreshold: 0.018,
  minSpeechMs: 350,
  silenceMs: 650,
  maxSpeechMs: 12_000,
};

let micStream = null;
let micContext = null;
let processor = null;
let micSource = null;
let recording = false;
let busy = false;
let speechStartedAt = 0;
let lastSpeechAt = 0;
let recordingChunks = [];
let latestWave = new Float32Array(512);
let vtsClient = null;

setStatus(backendStatus, "Backend: 確認中", "warn");
checkBackend();
drawWaveform();

startMicButton.addEventListener("click", () => {
  startMic().catch((error) => {
    log(`マイク開始に失敗: ${readError(error)}`);
    setStatus(micStatus, "Mic: エラー", "error");
  });
});

stopMicButton.addEventListener("click", () => {
  stopMic();
});

connectVtsButton.addEventListener("click", () => {
  connectVTubeStudio().catch((error) => {
    log(`VTube Studio 接続に失敗: ${readError(error)}`);
    setStatus(vtsStatus, "VTube Studio: エラー", "error");
  });
});

resetMouthButton.addEventListener("click", () => {
  sendMouthOpen(0);
});

async function checkBackend() {
  try {
    const response = await fetch("/api/health");
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    setStatus(backendStatus, "Backend: 接続済み", "ok");
  } catch (error) {
    setStatus(backendStatus, "Backend: 未接続", "error");
    log(`backendを確認できません: ${readError(error)}`);
  }
}

async function startMic() {
  if (micContext) {
    return;
  }
  micStream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      channelCount: 1,
    },
  });
  micContext = new AudioContext();
  micSource = micContext.createMediaStreamSource(micStream);
  processor = micContext.createScriptProcessor(2048, 1, 1);
  processor.onaudioprocess = handleMicAudio;
  micSource.connect(processor);
  processor.connect(micContext.destination);
  startMicButton.disabled = true;
  stopMicButton.disabled = false;
  setStatus(micStatus, "Mic: 待機中", "ok");
  log("マイクを開始しました。");
}

function stopMic() {
  if (processor) {
    processor.disconnect();
    processor.onaudioprocess = null;
  }
  if (micSource) {
    micSource.disconnect();
  }
  if (micContext) {
    micContext.close().catch(() => undefined);
  }
  if (micStream) {
    for (const track of micStream.getTracks()) {
      track.stop();
    }
  }
  processor = null;
  micSource = null;
  micContext = null;
  micStream = null;
  recording = false;
  busy = false;
  recordingChunks = [];
  micMeterBar.style.width = "0%";
  startMicButton.disabled = false;
  stopMicButton.disabled = true;
  setStatus(micStatus, "Mic: 停止中", "");
  log("マイクを停止しました。");
}

function handleMicAudio(event) {
  const input = event.inputBuffer.getChannelData(0);
  latestWave = new Float32Array(input);
  const rms = calculateRms(input);
  micMeterBar.style.width = `${Math.min(100, Math.round(rms * 500))}%`;

  if (busy) {
    return;
  }

  const now = performance.now();
  if (!recording && rms >= vadConfig.startThreshold) {
    recording = true;
    speechStartedAt = now;
    lastSpeechAt = now;
    recordingChunks = [];
    setStatus(micStatus, "Mic: 録音中", "warn");
  }

  if (!recording) {
    return;
  }

  recordingChunks.push(new Float32Array(input));
  if (rms >= vadConfig.silenceThreshold) {
    lastSpeechAt = now;
  }

  const durationMs = now - speechStartedAt;
  const silentMs = now - lastSpeechAt;
  if (
    (durationMs >= vadConfig.minSpeechMs && silentMs >= vadConfig.silenceMs) ||
    durationMs >= vadConfig.maxSpeechMs
  ) {
    const chunks = recordingChunks;
    recording = false;
    recordingChunks = [];
    setStatus(micStatus, "Mic: 処理中", "warn");
    processRecordedSpeech(chunks, micContext.sampleRate).catch((error) => {
      busy = false;
      setStatus(micStatus, "Mic: 待機中", "ok");
      log(`処理に失敗: ${readError(error)}`);
    });
  }
}

async function processRecordedSpeech(chunks, sampleRate) {
  busy = true;
  const pcm = mergeFloat32Chunks(chunks);
  const wav = encodeWav(pcm, sampleRate);
  log("STT と A.I.VOICE へ送信しました。");
  const response = await fetch("/api/utterance", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      wavBase64: arrayBufferToBase64(wav),
      voicePreset: voicePresetInput.value.trim() || undefined,
    }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || !payload.ok) {
    throw new Error(payload.error || `HTTP ${response.status}`);
  }

  log(`認識: ${payload.text}`);
  await playAivoiceAudio(payload.audioBase64, payload.audioMimeType || "audio/wav");
  setStatus(micStatus, "Mic: 待機中", "ok");
  busy = false;
}

async function playAivoiceAudio(audioBase64, mimeType) {
  const audioContext = new AudioContext();
  const blob = new Blob([base64ToArrayBuffer(audioBase64)], { type: mimeType });
  const audio = new Audio(URL.createObjectURL(blob));
  const source = audioContext.createMediaElementSource(audio);
  const analyser = audioContext.createAnalyser();
  analyser.fftSize = 1024;
  source.connect(analyser);
  analyser.connect(audioContext.destination);

  const data = new Float32Array(analyser.fftSize);
  let stopped = false;
  const smooth = createMouthOpenSmoother({ attack: 0.65, release: 0.22 });
  let lastSentAt = 0;

  const tick = () => {
    if (stopped) {
      return;
    }
    analyser.getFloatTimeDomainData(data);
    const mouthOpen = smooth(rmsToMouthOpen(calculateRms(data), { noiseFloor: 0.012, gain: 7 }));
    mouthMeterBar.style.width = `${Math.round(mouthOpen * 100)}%`;
    const now = performance.now();
    if (now - lastSentAt >= 33) {
      sendMouthOpen(mouthOpen);
      lastSentAt = now;
    }
    requestAnimationFrame(tick);
  };

  const playbackDone = new Promise((resolve, reject) => {
    audio.addEventListener("ended", resolve, { once: true });
    audio.addEventListener(
      "error",
      () => reject(new Error("A.I.VOICE音声の再生に失敗しました。")),
      { once: true }
    );
  });

  audio.addEventListener("ended", () => {
    stopped = true;
    sendMouthOpen(0);
    mouthMeterBar.style.width = "0%";
    URL.revokeObjectURL(audio.src);
    audioContext.close().catch(() => undefined);
  });
  audio.addEventListener("error", () => {
    stopped = true;
    sendMouthOpen(0);
    URL.revokeObjectURL(audio.src);
    audioContext.close().catch(() => undefined);
  });

  setStatus(micStatus, "Mic: 再生中", "warn");
  await audioContext.resume();
  tick();
  await audio.play();
  await playbackDone;
}

async function connectVTubeStudio() {
  const url = vtsUrlInput.value.trim() || "ws://localhost:8001";
  vtsClient = new VTubeStudioClient(url, {
    pluginName: "AkaneLive",
    pluginDeveloper: "akanelive",
    onStatus: (message, kind) => setStatus(vtsStatus, `VTube Studio: ${message}`, kind),
    onLog: log,
  });
  await vtsClient.connect();
}

function sendMouthOpen(value) {
  mouthMeterBar.style.width = `${Math.round(value * 100)}%`;
  if (vtsClient?.isReady()) {
    vtsClient.sendMouthOpen(value);
  }
}

class VTubeStudioClient {
  constructor(url, options) {
    this.url = url;
    this.options = options;
    this.socket = null;
    this.ready = false;
    this.pending = new Map();
    this.tokenKey = "akanelive.vtsToken";
    this.nextId = 0;
  }

  isReady() {
    return this.ready && this.socket?.readyState === WebSocket.OPEN;
  }

  async connect() {
    this.options.onStatus("接続中", "warn");
    this.socket = new WebSocket(this.url);
    this.socket.addEventListener("message", (event) => this.handleMessage(event));
    this.socket.addEventListener("close", () => {
      this.ready = false;
      this.options.onStatus("切断", "warn");
    });
    this.socket.addEventListener("error", () => {
      this.ready = false;
      this.options.onStatus("エラー", "error");
    });
    await new Promise((resolve, reject) => {
      this.socket.addEventListener("open", resolve, { once: true });
      this.socket.addEventListener("error", reject, { once: true });
    });

    let token = localStorage.getItem(this.tokenKey);
    if (!token) {
      this.options.onLog("VTube Studio 側で AkaneLive の認証を許可してください。");
      token = await this.requestToken();
      localStorage.setItem(this.tokenKey, token);
    }
    await this.authenticate(token);
    this.ready = true;
    this.options.onStatus("接続済み", "ok");
  }

  requestToken() {
    return this.request("AuthenticationTokenRequest", {
      pluginName: this.options.pluginName,
      pluginDeveloper: this.options.pluginDeveloper,
    }).then((data) => data.authenticationToken);
  }

  async authenticate(token) {
    const data = await this.request("AuthenticationRequest", {
      pluginName: this.options.pluginName,
      pluginDeveloper: this.options.pluginDeveloper,
      authenticationToken: token,
    });
    if (!data.authenticated) {
      localStorage.removeItem(this.tokenKey);
      throw new Error("VTube Studio authentication failed.");
    }
  }

  sendMouthOpen(value) {
    if (!this.isReady()) {
      return;
    }
    this.send("InjectParameterDataRequest", {
      faceFound: false,
      mode: "set",
      parameterValues: [{ id: "MouthOpen", value: clamp01(value) }],
    });
  }

  request(messageType, data) {
    const requestID = this.createRequestId();
    this.send(messageType, data, requestID);
    return new Promise((resolve, reject) => {
      this.pending.set(requestID, { resolve, reject });
      setTimeout(() => {
        if (!this.pending.has(requestID)) {
          return;
        }
        this.pending.delete(requestID);
        reject(new Error(`${messageType} timed out.`));
      }, 10_000);
    });
  }

  send(messageType, data, requestID = this.createRequestId()) {
    this.socket.send(
      JSON.stringify({
        apiName: "VTubeStudioPublicAPI",
        apiVersion: "1.0",
        requestID,
        messageType,
        data,
      })
    );
  }

  handleMessage(event) {
    let message;
    try {
      message = JSON.parse(event.data);
    } catch {
      return;
    }
    const pending = this.pending.get(message.requestID);
    if (!pending) {
      return;
    }
    this.pending.delete(message.requestID);
    if (message.messageType === "APIError") {
      pending.reject(new Error(message.data?.message || "VTube Studio API error."));
      return;
    }
    pending.resolve(message.data || {});
  }

  createRequestId() {
    this.nextId += 1;
    return `akanelive-${Date.now()}-${this.nextId}`;
  }
}

function calculateRms(samples) {
  let sum = 0;
  for (let i = 0; i < samples.length; i += 1) {
    sum += samples[i] * samples[i];
  }
  return Math.sqrt(sum / samples.length);
}

function rmsToMouthOpen(rms, options = {}) {
  const noiseFloor = options.noiseFloor ?? 0.015;
  const gain = options.gain ?? 6;
  return clamp01((rms - noiseFloor) * gain);
}

function createMouthOpenSmoother(options = {}) {
  const attack = options.attack ?? 0.65;
  const release = options.release ?? 0.25;
  let current = 0;
  return (target) => {
    const clampedTarget = clamp01(target);
    const amount = clampedTarget > current ? attack : release;
    current += (clampedTarget - current) * amount;
    return current;
  };
}

function mergeFloat32Chunks(chunks) {
  const totalLength = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const output = new Float32Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.length;
  }
  return output;
}

function encodeWav(samples, sampleRate) {
  const bytesPerSample = 2;
  const blockAlign = bytesPerSample;
  const buffer = new ArrayBuffer(44 + samples.length * bytesPerSample);
  const view = new DataView(buffer);
  writeAscii(view, 0, "RIFF");
  view.setUint32(4, 36 + samples.length * bytesPerSample, true);
  writeAscii(view, 8, "WAVE");
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, "data");
  view.setUint32(40, samples.length * bytesPerSample, true);
  let offset = 44;
  for (let i = 0; i < samples.length; i += 1) {
    const sample = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
    offset += 2;
  }
  return buffer;
}

function writeAscii(view, offset, text) {
  for (let i = 0; i < text.length; i += 1) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToArrayBuffer(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function drawWaveform() {
  const width = waveCanvas.width;
  const height = waveCanvas.height;
  waveCtx.clearRect(0, 0, width, height);
  waveCtx.fillStyle = "#f8fbfa";
  waveCtx.fillRect(0, 0, width, height);
  waveCtx.strokeStyle = "#0f766e";
  waveCtx.lineWidth = 2;
  waveCtx.beginPath();
  for (let x = 0; x < width; x += 1) {
    const index = Math.floor((x / width) * latestWave.length);
    const y = height / 2 + latestWave[index] * (height * 0.42);
    if (x === 0) {
      waveCtx.moveTo(x, y);
    } else {
      waveCtx.lineTo(x, y);
    }
  }
  waveCtx.stroke();
  requestAnimationFrame(drawWaveform);
}

function setStatus(element, text, kind) {
  element.textContent = text;
  element.classList.remove("ok", "warn", "error");
  if (kind) {
    element.classList.add(kind);
  }
}

function log(message) {
  const item = document.createElement("li");
  item.textContent = `${new Date().toLocaleTimeString()} ${message}`;
  logList.prepend(item);
  while (logList.children.length > 80) {
    logList.lastElementChild.remove();
  }
}

function readError(error) {
  return error instanceof Error ? error.message : String(error);
}

function clamp01(value) {
  if (!Number.isFinite(value) || value <= 0) {
    return 0;
  }
  if (value >= 1) {
    return 1;
  }
  return value;
}
