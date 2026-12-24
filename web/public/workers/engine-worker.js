// Single-threaded ES Module Web Worker driving Vyuha WASM via chunked iterative deepening
// or strength-limited MultiPV softmax sampling (for lower-Elo bots).

import initWasm, { VyuhaEngine } from "/wasm/vyuha_wasm.js";

let engine = null;
let activeReqId = 0;
let cancelRequested = false;

self.onmessage = async (event) => {
  const msg = event.data;
  if (!msg || typeof msg.type !== "string") return;

  try {
    if (msg.type === "init") {
      const t0 = performance.now();
      await initWasm({ module_or_path: "/wasm/vyuha_wasm_bg.wasm?v=3" });
      engine = new VyuhaEngine(32);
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

    if (msg.type === "stop") {
      cancelRequested = true;
      const stoppedId = activeReqId;
      activeReqId += 1;
      self.postMessage({ type: "stopped", reqId: stoppedId });
      return;
    }

    if (msg.type === "explain") {
      const raw = engine.explain_move(
        msg.fen,
        JSON.stringify(msg.moves || []),
        msg.moveUci,
        msg.depth || 2
      );
      self.postMessage({ type: "trace", reqId: msg.reqId, trace: JSON.parse(raw) });
      return;
    }

    if (msg.type === "go") {
      cancelRequested = false;
      const reqId = msg.reqId;
      activeReqId = reqId;
      engine.set_position(msg.fen, JSON.stringify(msg.moves || []));

      let maxDepth = msg.maxDepth || 0;
      let maxNodes = msg.maxNodes || 0;
      const thinkMs = msg.thinkMs || 700;
      const noiseCp = msg.noiseCp || 0;
      const multipv = msg.multipv || 1;
      const tempCp = msg.tempCp || 0;
      const mistakeElo = msg.mistakeElo || 0;
      const elo = typeof msg.elo === "number" ? Math.max(100, Math.min(3200, Math.round(msg.elo))) : 0;
      const useEloCurve = Boolean(msg.useEloCurve) && elo > 0;
      const wantTopLines = Boolean(msg.wantTopLines);
      const startTime = performance.now();

      // Canonical Elo curve path: Rust StrengthKnobs::from_elo(100..=3000+) drives both
      // human-calibrated bots and the adjustable Vyuha slider bot cleanly.
      if (useEloCurve && elo < 1950) {
        setTimeout(() => {
          if (cancelRequested || activeReqId !== reqId) return;
          const seed = BigInt(Math.floor(Math.random() * 1e12) + Date.now());
          const raw = engine.search_by_elo(elo, seed);
          const res = JSON.parse(raw);
          const elapsedMs = Math.max(1, performance.now() - startTime);
          self.postMessage({
            type: "info",
            reqId,
            depth: res.depth,
            seldepth: res.seldepth,
            score: res.score,
            mate: res.mate,
            nodes: res.nodes,
            nps: Math.round((res.nodes * 1000) / elapsedMs),
            hashfull: res.hashfull,
            pv: res.pv,
            bestMove: res.bestMove,
          });
          self.postMessage({
            type: "bestmove",
            reqId,
            bestMove: res.bestMove,
            score: res.score,
            mate: res.mate,
            depth: res.depth,
            nodes: res.nodes,
            pv: res.pv,
            topLines: Array.isArray(res.topLines) ? res.topLines : undefined,
          });
        }, 0);
        return;
      }

      if (useEloCurve) {
        try {
          const k = JSON.parse(engine.knobs_for_elo_json(elo));
          maxDepth = k.maxDepth || 0;
          maxNodes = k.maxNodes || 0;
        } catch {
          // Fall back to caller caps.
        }
      }

      // Legacy MultiPV + noise + blind-spot weakening path (when caller does not set useEloCurve).
      if (!useEloCurve && (multipv > 1 || noiseCp > 0 || tempCp > 0 || mistakeElo > 0)) {
        setTimeout(() => {
          if (cancelRequested || activeReqId !== reqId) return;
          const seed = BigInt(Math.floor(Math.random() * 1e12) + Date.now());
          const raw = engine.search_limited(
            maxDepth || 2,
            BigInt(maxNodes || 0),
            noiseCp,
            multipv,
            tempCp,
            seed,
            mistakeElo
          );
          const res = JSON.parse(raw);
          const elapsedMs = Math.max(1, performance.now() - startTime);
          self.postMessage({
            type: "info",
            reqId,
            depth: res.depth,
            seldepth: res.seldepth,
            score: res.score,
            mate: res.mate,
            nodes: res.nodes,
            nps: Math.round((res.nodes * 1000) / elapsedMs),
            hashfull: res.hashfull,
            pv: res.pv,
            bestMove: res.bestMove,
          });
          self.postMessage({
            type: "bestmove",
            reqId,
            bestMove: res.bestMove,
            score: res.score,
            mate: res.mate,
            depth: res.depth,
            nodes: res.nodes,
            pv: res.pv,
            topLines: Array.isArray(res.topLines) ? res.topLines : undefined,
          });
        }, 0);
        return;
      }

      // Full-strength or node/depth-capped chunked iterative deepening.
      const depthCap = maxDepth > 0 ? maxDepth : 64;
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
        const hitDepth = depth >= depthCap;

        if (hitMate || hitNodes || hitTime || hitDepth || !res.bestMove || res.bestMove === "0000") {
          let topLines;
          if (wantTopLines && !hitMate && lastResult.bestMove && lastResult.bestMove !== "0000") {
            try {
              const candRaw = engine.top_candidates_json(
                Math.min(4, Math.max(2, lastResult.depth || 2)),
                BigInt(2500),
                6
              );
              const parsed = JSON.parse(candRaw);
              const merged = [{ move: lastResult.bestMove, score: lastResult.score }];
              for (const c of parsed) {
                if (c && c.move && c.move !== lastResult.bestMove && merged.length < 6) {
                  merged.push(c);
                }
              }
              topLines = merged;
            } catch {
              // Non-fatal: fall back to raw bestMove.
            }
          }
          self.postMessage({
            type: "bestmove",
            reqId,
            bestMove: lastResult.bestMove,
            score: lastResult.score,
            mate: lastResult.mate,
            depth: lastResult.depth,
            nodes: lastResult.nodes,
            pv: lastResult.pv,
            topLines,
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
