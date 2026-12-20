// Optional on-device Kokoro-82M Neural TTS Web Worker (Apache 2.0, zero API cost).
// Serializes synthesis calls so ONNX Runtime WASM never rejects overlapping runs,
// skips superseded requests, and runs entirely off the main UI thread.

let tts = null;
let loadPromise = null;
let latestReqId = 0;
let queueChain = Promise.resolve();

async function ensureModel(devicePref) {
  if (tts) return tts;
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    self.postMessage({ type: "status", status: "loading", progress: 5, detail: "Fetching neural speech runtime…" });
    const mod = await import("https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/dist/kokoro.web.min.js");
    const KokoroTTS = mod.KokoroTTS;
    if (!KokoroTTS) throw new Error("KokoroTTS export unavailable");

    let device = devicePref || "wasm";
    if (device === "auto") {
      device = typeof navigator !== "undefined" && "gpu" in navigator ? "webgpu" : "wasm";
    }
    const dtype = device === "webgpu" ? "fp32" : "q8";

    try {
      tts = await KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", {
        dtype,
        device,
        progress_callback: (info) => {
          if (info && typeof info.progress === "number") {
            self.postMessage({
              type: "status",
              status: "loading",
              progress: Math.max(5, Math.min(99, Math.round(info.progress))),
              detail: info.file ? `Downloading ${info.file.split("/").pop()}…` : "Downloading voice model…",
            });
          }
        },
      });
    } catch {
      device = "wasm";
      tts = await KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", {
        dtype: "q8",
        device: "wasm",
        progress_callback: (info) => {
          if (info && typeof info.progress === "number") {
            self.postMessage({
              type: "status",
              status: "loading",
              progress: Math.max(5, Math.min(99, Math.round(info.progress))),
              detail: info.file ? `Downloading ${info.file.split("/").pop()}…` : "Downloading voice model…",
            });
          }
        },
      });
    }

    self.postMessage({ type: "status", status: "ready", progress: 100, device });
    return tts;
  })().catch((err) => {
    loadPromise = null;
    self.postMessage({
      type: "status",
      status: "error",
      progress: 0,
      error: err instanceof Error ? err.message : String(err),
    });
    throw err;
  });

  return loadPromise;
}

self.onmessage = (event) => {
  const msg = event.data;
  if (!msg || typeof msg.type !== "string") return;

  if (msg.type === "warmup") {
    void ensureModel(msg.device || "auto").catch(() => {});
    return;
  }

  if (msg.type === "cancel") {
    latestReqId = Math.max(latestReqId, (msg.reqId || latestReqId) + 1);
    return;
  }

  if (msg.type === "speak") {
    latestReqId = msg.reqId;
    queueChain = queueChain
      .then(async () => {
        if (msg.reqId !== latestReqId) return; // superseded while queued
        const model = await ensureModel(msg.device || "auto");
        if (msg.reqId !== latestReqId) return;
        const audio = await model.generate(msg.text, {
          voice: msg.voice || "af_heart",
          speed: msg.speed || 1.0,
        });
        if (msg.reqId !== latestReqId) return;
        const blob = await audio.toBlob();
        const buffer = await blob.arrayBuffer();
        self.postMessage(
          {
            type: "audio",
            reqId: msg.reqId,
            cacheKey: msg.cacheKey,
            mimeType: blob.type || "audio/wav",
            buffer,
          },
          [buffer]
        );
      })
      .catch((err) => {
        self.postMessage({
          type: "error",
          reqId: msg.reqId,
          error: err instanceof Error ? err.message : String(err),
        });
      });
  }
};
