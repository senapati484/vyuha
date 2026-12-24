"use client";

import { isTauri } from "@/lib/platform";
import type { WorkerCommand, WorkerResponse } from "./protocol";

export interface EngineClient {
  postMessage: (msg: WorkerCommand) => void;
  onmessage: ((event: MessageEvent<WorkerResponse>) => void) | null;
  onerror: ((err: { message: string }) => void) | null;
  terminate: () => void;
  readonly isNative: boolean;
}

const TAURI_ENGINE_EVENT = "vyuha-engine";

function createTauriEngineClient(): EngineClient {
  let disposed = false;
  let unlisten: (() => void) | null = null;
  let readyPromise: Promise<void> | null = null;

  const client: EngineClient = {
    onmessage: null,
    onerror: null,
    isNative: true,
    postMessage(msg: WorkerCommand) {
      if (disposed) return;
      const send = async () => {
        if (disposed) return;
        const { invoke } = await import("@tauri-apps/api/core");
        switch (msg.type) {
          case "init":
            await invoke("engine_init");
            break;
          case "newGame":
            await invoke("engine_new_game");
            break;
          case "setPosition":
            await invoke("engine_set_position", { fen: msg.fen, moves: msg.moves });
            break;
          case "stop":
            await invoke("engine_stop");
            break;
          case "explain":
            await invoke("engine_explain", {
              reqId: msg.reqId,
              fen: msg.fen,
              moves: msg.moves,
              moveUci: msg.moveUci,
              depth: msg.depth ?? 2,
            });
            break;
          case "go":
            await invoke("engine_go", {
              req: {
                reqId: msg.reqId,
                fen: msg.fen,
                moves: msg.moves,
                maxDepth: msg.maxDepth,
                maxNodes: msg.maxNodes,
                thinkMs: msg.thinkMs,
                noiseCp: msg.noiseCp ?? 0,
                multipv: msg.multipv ?? 1,
                tempCp: msg.tempCp ?? 0,
                mistakeElo: msg.mistakeElo ?? 0,
                elo: msg.elo ?? 0,
                useEloCurve: Boolean(msg.useEloCurve),
                wantTopLines: Boolean(msg.wantTopLines),
              },
            });
            break;
          case "setStrength":
            // Strength knobs are passed per `go` request.
            break;
        }
      };

      if (!readyPromise) {
        readyPromise = (async () => {
          const { listen } = await import("@tauri-apps/api/event");
          const fn = await listen<WorkerResponse>(TAURI_ENGINE_EVENT, (event) => {
            if (disposed) return;
            client.onmessage?.({ data: event.payload } as MessageEvent<WorkerResponse>);
          });
          if (disposed) {
            fn();
          } else {
            unlisten = fn;
          }
        })();
      }

      void readyPromise
        .then(send)
        .catch((err: unknown) => {
          if (disposed) return;
          client.onerror?.({
            message: err instanceof Error ? err.message : String(err),
          });
        });
    },
    terminate() {
      disposed = true;
      unlisten?.();
      unlisten = null;
      void import("@tauri-apps/api/core")
        .then(({ invoke }) => invoke("engine_stop"))
        .catch(() => {});
    },
  };

  return client;
}

function createWebWorkerClient(): EngineClient {
  const worker = new Worker("/workers/engine-worker.js?v=3", { type: "module" });
  const client: EngineClient = {
    isNative: false,
    onmessage: null,
    onerror: null,
    postMessage(msg: WorkerCommand) {
      worker.postMessage(msg);
    },
    terminate() {
      worker.terminate();
    },
  };
  worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
    client.onmessage?.(event);
  };
  worker.onerror = (err: ErrorEvent) => {
    client.onerror?.({ message: err.message || "Engine worker crashed" });
  };
  return client;
}

/**
 * Uses the embedded native Rust engine thread inside Tauri v2 (desktop & Android),
 * and falls back to the single-threaded WASM Web Worker in standard browsers.
 */
export function createEngineClient(): EngineClient {
  if (isTauri()) {
    return createTauriEngineClient();
  }
  return createWebWorkerClient();
}
