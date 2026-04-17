import http, { type IncomingMessage, type ServerResponse } from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AivoiceService } from "./aivoice.js";
import { SpeechPipeline } from "./pipeline/speechPipeline.js";
import { MoonshineVoiceSttService } from "./stt/moonshineVoice.js";

type JsonRecord = Record<string, unknown>;

type ServerOptions = {
  port?: number;
  publicDir?: string;
  voiceDir?: string;
};

const DEFAULT_PORT = 3780;
const MAX_JSON_BODY_BYTES = 30 * 1024 * 1024;
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function createAkaneLiveServer(options: ServerOptions = {}) {
  const publicDir = options.publicDir ?? path.resolve(process.cwd(), "public");
  const voiceDir = options.voiceDir ?? path.resolve(process.cwd(), "voice");
  const pipeline = new SpeechPipeline({
    workDir: path.resolve(voiceDir, "recorded"),
    stt: new MoonshineVoiceSttService(),
    tts: new AivoiceService({
      outputDir: path.resolve(voiceDir, "generated"),
      voicePreset: process.env.AIVOICE_VOICE_PRESET,
    }),
    voicePreset: process.env.AIVOICE_VOICE_PRESET,
  });

  return http.createServer(async (req, res) => {
    try {
      await routeRequest(req, res, { publicDir, pipeline });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error("[SERVER]", error);
      sendJson(res, 500, { ok: false, error: message });
    }
  });
}

async function routeRequest(
  req: IncomingMessage,
  res: ServerResponse,
  context: { publicDir: string; pipeline: SpeechPipeline }
): Promise<void> {
  const method = req.method ?? "GET";
  const requestUrl = new URL(req.url ?? "/", "http://localhost");

  if (method === "GET" && requestUrl.pathname === "/api/health") {
    sendJson(res, 200, { ok: true });
    return;
  }

  if (method === "POST" && requestUrl.pathname === "/api/utterance") {
    const body = await readJsonBody(req);
    const wavBase64 = readString(body.wavBase64);
    const voicePreset = readOptionalString(body.voicePreset);
    if (!wavBase64) {
      sendJson(res, 400, { ok: false, error: "wavBase64 is required." });
      return;
    }

    const result = await context.pipeline.process({
      wavBuffer: decodeBase64Payload(wavBase64),
      voicePreset,
    });
    sendJson(res, 200, {
      ok: true,
      text: result.text,
      audioMimeType: result.audioMimeType,
      audioBase64: result.audioBuffer.toString("base64"),
    });
    return;
  }

  if (method === "GET" || method === "HEAD") {
    await serveStaticFile(req, res, context.publicDir, requestUrl.pathname);
    return;
  }

  sendJson(res, 405, { ok: false, error: "Method not allowed." });
}

async function readJsonBody(req: IncomingMessage): Promise<JsonRecord> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buffer.length;
    if (total > MAX_JSON_BODY_BYTES) {
      throw new Error("Request body is too large.");
    }
    chunks.push(buffer);
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw.trim()) {
    return {};
  }
  const parsed = JSON.parse(raw) as unknown;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("JSON body must be an object.");
  }
  return parsed as JsonRecord;
}

function readString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function readOptionalString(value: unknown): string | undefined {
  const text = readString(value);
  return text || undefined;
}

function decodeBase64Payload(value: string): Buffer {
  const base64 = value.includes(",") ? value.slice(value.indexOf(",") + 1) : value;
  return Buffer.from(base64, "base64");
}

async function serveStaticFile(
  req: IncomingMessage,
  res: ServerResponse,
  publicDir: string,
  pathname: string
): Promise<void> {
  const publicRoot = path.resolve(publicDir);
  const relativePath = pathname === "/" ? "index.html" : decodeURIComponent(pathname.slice(1));
  const requestedPath = path.resolve(publicRoot, relativePath);
  if (requestedPath !== publicRoot && !requestedPath.startsWith(`${publicRoot}${path.sep}`)) {
    sendText(res, 403, "Forbidden");
    return;
  }
  const stat = await fs.promises.stat(requestedPath).catch(() => null);
  if (!stat?.isFile()) {
    sendText(res, 404, "Not found");
    return;
  }
  res.writeHead(200, {
    "content-type": getContentType(requestedPath),
    "cache-control": "no-store",
  });
  if (req.method === "HEAD") {
    res.end();
    return;
  }
  fs.createReadStream(requestedPath).pipe(res);
}

function sendJson(res: ServerResponse, status: number, payload: JsonRecord): void {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

function sendText(res: ServerResponse, status: number, text: string): void {
  res.writeHead(status, { "content-type": "text/plain; charset=utf-8" });
  res.end(text);
}

function getContentType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".html") {
    return "text/html; charset=utf-8";
  }
  if (ext === ".css") {
    return "text/css; charset=utf-8";
  }
  if (ext === ".js") {
    return "text/javascript; charset=utf-8";
  }
  if (ext === ".png") {
    return "image/png";
  }
  if (ext === ".jpg" || ext === ".jpeg") {
    return "image/jpeg";
  }
  return "application/octet-stream";
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const port = Number.parseInt(process.env.PORT ?? "", 10) || DEFAULT_PORT;
  const server = createAkaneLiveServer({ port });
  server.listen(port, () => {
    console.log(`AkaneLive listening on http://localhost:${port}`);
  });
}
