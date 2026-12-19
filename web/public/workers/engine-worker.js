// Single-threaded ES Module Web Worker driving Vyuha WASM via chunked iterative deepening.
// Uses setTimeout(0) between depth steps so `stop` cancels immediately without SharedArrayBuffer.

import initWasm, { VyuhaEngine } from "/wasm/vyuha_wasm.js";

let engine = null;
let activeReqId = 0;
let cancelRequested = false;
let currentStrength = {
  maxDepth: 8,
  maxNodes: 60000,
  thinkMs: 700,
};

self.onmessage = async (event) => {
  const msg = event.data;
  if (!msg || typeof msg.type !== "string") return;

  try {
    if (msg.type === "init") {
      const t0 = performance.now();
      await initWasm({ module_or_path: "/wasm/vyuha_wasm_bg.wasm" });
      engine = new VyuhaEngine(16);
      const loadMs = Math.round(performance.now() - t0);
      self.postMessage({ type: "ready", loadMs });
      return;
    }

    if (!engine) {
      self.postMessage({ type: "error", message: "Engine not initialized yet" });
      return;
    }

    if (msg.type === "newGame") {
      cancelRequested = true;
      activeReqId += 1;
      engine.new_game();
      return;
    }

    if (msg.type === "setPosition") {
      cancelRequested = true;
      activeReqId += 1;
      engine.set_position(msg.fen, JSON.stringify(msg.moves || []));
      return;
    }

    if (msg.type === "setStrength") {
      currentStrength = msg.strength;
      return;
    }

    if (msg.type === "stop") {
      cancelRequested = true;
      const stoppedId = activeReqId;
      activeReqId += 1;
      self.postMessage({ type: "stopped", reqId: stoppedId });
      return;
    }

    if (msg.type === "go") {
      cancelRequested = false;
      const reqId = msg.reqId;
      activeReqId = reqId;
      engine.set_position(msg.fen, JSON.stringify(msg.moves || []));

      const maxDepth = msg.maxDepth || currentStrength.maxDepth;
      const maxNodes = msg.maxNodes ?? currentStrength.maxNodes;
      const thinkMs = msg.thinkMs || currentStrength.thinkMs;
      const startTime = performance.now();

      let depth = 1;
      let lastResult = null;

      const runSlice = () => {
        if (cancelRequested || activeReqId !== reqId) {
          return;
        }
        const raw = engine.search_step(depth, BigInt(maxNodes || 0));
        const res = JSON.parse(raw);
        const elapsedMs = Math.max(1, performance.now() - startTime);
        const nps = Math.round((res.nodes * 1000) / elapsedMs);
        lastResult = res;

        self.postMessage({
          type: "info",
          reqId,
          depth: res.depth,
          seldepth: res.seldepth,
          score: res.score,
          mate: res.mate,
          nodes: res.nodes,
          nps,
          hashfull: res.hashfull,
          pv: res.pv,
          bestMove: res.bestMove,
        });

        const hitMate = res.mate !== null;
        const hitNodes = maxNodes > 0 && res.nodes >= maxNodes;
        const hitTime = thinkMs > 0 && elapsedMs >= thinkMs;
        const hitDepth = depth >= maxDepth;

        if (hitMate || hitNodes || hitTime || hitDepth || !res.bestMove || res.bestMove === "0000") {
          self.postMessage({
            type: "bestmove",
            reqId,
            bestMove: lastResult.bestMove,
            score: lastResult.score,
            mate: lastResult.mate,
            depth: lastResult.depth,
            nodes: lastResult.nodes,
            pv: lastResult.pv,
          });
          return;
        }

        depth += 1;
        setTimeout(runSlice, 0);
      };

      setTimeout(runSlice, 0);
    }
  } catch (err) {
    self.postMessage({
      type: "error",
      message: err instanceof Error ? err.message : String(err),
    });
  }
};
