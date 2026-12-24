//! Native Rust chess engine worker thread for Tauri v2.
//!
//! Mirrors the Web Worker message protocol (`ready`, `info`, `trace`, `stopped`, `bestmove`, `error`)
//! over Tauri events (`"vyuha-engine"`), so the shared React UI drives either native machine code
//! (desktop/Android) or WASM (web browser) seamlessly.

use serde::Deserialize;
use std::sync::{
    atomic::{AtomicBool, AtomicU64, Ordering},
    mpsc::{self, Sender},
    Arc, Mutex,
};
use std::time::{Instant, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, State};
use vyuha_core::{Board, Move};
use vyuha_search::{
    generate_trace, score_to_mate_moves, search_with_strength_candidates, top_candidates,
    SearchLimits, Searcher, StrengthKnobs,
};

const EVENT_NAME: &str = "vyuha-engine";

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GoRequest {
    pub req_id: u64,
    pub fen: String,
    #[serde(default)]
    pub moves: Vec<String>,
    #[serde(default)]
    pub max_depth: u8,
    #[serde(default)]
    pub max_nodes: u64,
    #[serde(default)]
    pub think_ms: u64,
    #[serde(default)]
    pub noise_cp: u32,
    #[serde(default = "default_multipv")]
    pub multipv: usize,
    #[serde(default)]
    pub temp_cp: u32,
    #[serde(default)]
    pub mistake_elo: u16,
    #[serde(default)]
    pub elo: u16,
    #[serde(default)]
    pub use_elo_curve: bool,
    #[serde(default)]
    pub want_top_lines: bool,
}

fn default_multipv() -> usize {
    1
}

enum EngineCmd {
    Init,
    NewGame,
    SetPosition {
        fen: String,
        moves: Vec<String>,
    },
    Explain {
        req_id: u64,
        fen: String,
        moves: Vec<String>,
        move_uci: String,
        depth: u8,
    },
    Go(GoRequest, Arc<AtomicBool>),
}

pub struct EngineState {
    tx: Sender<EngineCmd>,
    cancel: Mutex<Arc<AtomicBool>>,
    active_req_id: Arc<AtomicU64>,
}

fn smp_thread_count() -> usize {
    #[cfg(mobile)]
    {
        1
    }
    #[cfg(not(mobile))]
    {
        std::thread::available_parallelism()
            .map(|n| (n.get() / 2).clamp(1, 4))
            .unwrap_or(1)
    }
}

fn build_board(fen: &str, moves: &[String]) -> Result<Board, String> {
    let mut board = if fen == "startpos" || fen.trim().is_empty() {
        Board::startpos()
    } else {
        Board::from_fen(fen)?
    };
    for mv_str in moves {
        let mv = Move::from_uci(&board, mv_str)
            .ok_or_else(|| format!("illegal move: {mv_str}"))?;
        board.make_move(mv);
    }
    Ok(board)
}

fn emit_json(app: &AppHandle, payload: serde_json::Value) {
    let _ = app.emit(EVENT_NAME, payload);
}

fn emit_error(app: &AppHandle, msg: impl Into<String>) {
    emit_json(
        app,
        serde_json::json!({
            "type": "error",
            "message": msg.into(),
        }),
    );
}

impl EngineState {
    pub fn spawn(app: AppHandle) -> Self {
        let (tx, rx) = mpsc::channel::<EngineCmd>();
        let cancel = Mutex::new(Arc::new(AtomicBool::new(false)));
        let active_req_id = Arc::new(AtomicU64::new(0));

        let active_worker = Arc::clone(&active_req_id);

        std::thread::Builder::new()
            .name("vyuha-engine".to_string())
            .stack_size(8 * 1024 * 1024)
            .spawn(move || {
                let mut searcher: Option<Searcher> = None;

                while let Ok(cmd) = rx.recv() {
                    match cmd {
                        EngineCmd::Init => {
                            let t0 = Instant::now();
                            let _ = vyuha_core::attacks::tables();
                            if searcher.is_none() {
                                #[cfg(mobile)]
                                let hash_mb = 16;
                                #[cfg(not(mobile))]
                                let hash_mb = 32;
                                searcher = Some(Searcher::new(hash_mb));
                            }
                            let load_ms = t0.elapsed().as_millis() as u64;
                            emit_json(
                                &app,
                                serde_json::json!({
                                    "type": "ready",
                                    "loadMs": load_ms,
                                    "native": true,
                                }),
                            );
                        }
                        EngineCmd::NewGame => {
                            if let Some(s) = searcher.as_mut() {
                                s.clear();
                            }
                        }
                        EngineCmd::SetPosition { fen, moves } => {
                            if let Err(err) = build_board(&fen, &moves) {
                                emit_error(&app, err);
                            }
                        }
                        EngineCmd::Explain {
                            req_id,
                            fen,
                            moves,
                            move_uci,
                            depth,
                        } => {
                            let Some(s) = searcher.as_mut() else {
                                emit_error(&app, "Engine not initialized yet");
                                continue;
                            };
                            let mut b = match build_board(&fen, &moves) {
                                Ok(b) => b,
                                Err(err) => {
                                    emit_error(&app, err);
                                    continue;
                                }
                            };
                            let Some(target) = Move::from_uci(&b, &move_uci) else {
                                emit_error(&app, format!("illegal target move: {move_uci}"));
                                continue;
                            };
                            s.clear_stop_flag();
                            let trace = generate_trace(s, &mut b, target, depth.clamp(1, 3));
                            match serde_json::from_str::<serde_json::Value>(&trace.to_json()) {
                                Ok(val) => emit_json(
                                    &app,
                                    serde_json::json!({
                                        "type": "trace",
                                        "reqId": req_id,
                                        "trace": val,
                                    }),
                                ),
                                Err(err) => emit_error(&app, format!("trace parse failed: {err}")),
                            }
                        }
                        EngineCmd::Go(req, req_cancel) => {
                            let Some(s) = searcher.as_mut() else {
                                emit_error(&app, "Engine not initialized yet");
                                continue;
                            };
                            if req_cancel.load(Ordering::SeqCst)
                                || active_worker.load(Ordering::SeqCst) != req.req_id
                            {
                                continue;
                            }
                            let mut board = match build_board(&req.fen, &req.moves) {
                                Ok(b) => b,
                                Err(err) => {
                                    emit_error(&app, err);
                                    continue;
                                }
                            };

                            let start = Instant::now();
                            let use_elo = req.use_elo_curve && req.elo >= 100;
                            let curve_knobs = if use_elo {
                                Some(StrengthKnobs::from_elo(req.elo.clamp(100, 3200)))
                            } else {
                                None
                            };
                            let limited = match curve_knobs {
                                Some(_) => req.elo < 1950,
                                None => {
                                    req.multipv > 1
                                        || req.noise_cp > 0
                                        || req.temp_cp > 0
                                        || req.mistake_elo > 0
                                }
                            };

                            if limited {
                                let seed = SystemTime::now()
                                    .duration_since(UNIX_EPOCH)
                                    .map(|d| d.as_nanos() as u64)
                                    .unwrap_or(0x5659_5548_4100_0001)
                                    ^ req.req_id.wrapping_mul(0x9E37_79B9_7F4A_7C15);
                                let mut knobs = if let Some(k) = curve_knobs {
                                    k
                                } else if (100..1950).contains(&req.mistake_elo) {
                                    let mut k = StrengthKnobs::from_elo(req.mistake_elo);
                                    if req.max_depth > 0 {
                                        k.max_depth = req.max_depth;
                                    }
                                    if req.max_nodes > 0 {
                                        k.max_nodes = req.max_nodes;
                                    }
                                    k
                                } else {
                                    StrengthKnobs {
                                        max_depth: if req.max_depth > 0 { req.max_depth } else { 2 },
                                        max_nodes: req.max_nodes,
                                        eval_noise_cp: req.noise_cp,
                                        multipv_count: req.multipv.max(1),
                                        softmax_temp_cp: req.temp_cp,
                                        book_max_ply: 0,
                                        rng_seed: seed,
                                        mistake_elo: req.mistake_elo,
                                        ..StrengthKnobs::default()
                                    }
                                };
                                knobs.rng_seed = seed;
                                let limits = SearchLimits {
                                    max_depth: if knobs.max_depth > 0 {
                                        Some(knobs.max_depth)
                                    } else {
                                        Some(2)
                                    },
                                    max_nodes: if knobs.max_nodes > 0 {
                                        Some(knobs.max_nodes)
                                    } else {
                                        None
                                    },
                                    ..SearchLimits::default()
                                };
                                s.set_stop_flag(Arc::clone(&req_cancel));
                                let (res, top_raw) =
                                    search_with_strength_candidates(s, &mut board, &limits, &knobs);
                                s.clear_stop_flag();
                                if req_cancel.load(Ordering::SeqCst)
                                    || active_worker.load(Ordering::SeqCst) != req.req_id
                                {
                                    continue;
                                }
                                let elapsed_ms = start.elapsed().as_millis().max(1) as u64;
                                let nps = res.nodes.saturating_mul(1000) / elapsed_ms;
                                let pv: Vec<String> =
                                    res.pv.iter().map(|m| m.to_uci()).collect();
                                let mate = score_to_mate_moves(res.score);
                                let bm = res.best_move.to_uci();
                                let top_lines: Vec<serde_json::Value> = top_raw
                                    .iter()
                                    .map(|c| {
                                        serde_json::json!({
                                            "move": c.mv.to_uci(),
                                            "score": c.score,
                                        })
                                    })
                                    .collect();
                                emit_json(
                                    &app,
                                    serde_json::json!({
                                        "type": "info",
                                        "reqId": req.req_id,
                                        "depth": res.depth,
                                        "seldepth": res.seldepth,
                                        "score": res.score,
                                        "mate": mate,
                                        "nodes": res.nodes,
                                        "nps": nps,
                                        "hashfull": res.hashfull,
                                        "pv": pv,
                                        "bestMove": bm,
                                    }),
                                );
                                emit_json(
                                    &app,
                                    serde_json::json!({
                                        "type": "bestmove",
                                        "reqId": req.req_id,
                                        "bestMove": bm,
                                        "score": res.score,
                                        "mate": mate,
                                        "depth": res.depth,
                                        "nodes": res.nodes,
                                        "pv": pv,
                                        "topLines": top_lines,
                                    }),
                                );
                                continue;
                            }

                            let (eff_depth, eff_nodes) = match curve_knobs {
                                Some(k) => (k.max_depth, k.max_nodes),
                                None => (req.max_depth, req.max_nodes),
                            };
                            let depth_cap = if eff_depth > 0 { eff_depth } else { 64 };
                            let think_ms = if req.think_ms > 0 { req.think_ms } else { 700 };
                            let threads = if eff_nodes > 0 && eff_nodes < 10_000 {
                                1
                            } else {
                                smp_thread_count()
                            };

                            let limits = SearchLimits {
                                max_depth: Some(depth_cap),
                                max_nodes: if eff_nodes > 0 {
                                    Some(eff_nodes)
                                } else {
                                    None
                                },
                                movetime_ms: if eff_nodes > 0 {
                                    None
                                } else {
                                    Some(think_ms)
                                },
                                ..SearchLimits::default()
                            };

                            s.set_stop_flag(Arc::clone(&req_cancel));
                            let res = s.search_smp_with_info(&mut board, &limits, threads, |info| {
                                if active_worker.load(Ordering::SeqCst) != req.req_id {
                                    return;
                                }
                                let pv: Vec<String> =
                                    info.pv.iter().map(|m| m.to_uci()).collect();
                                let mate = score_to_mate_moves(info.score);
                                let bm = pv.first().cloned().unwrap_or_default();
                                emit_json(
                                    &app,
                                    serde_json::json!({
                                        "type": "info",
                                        "reqId": req.req_id,
                                        "depth": info.depth,
                                        "seldepth": info.seldepth,
                                        "score": info.score,
                                        "mate": mate,
                                        "nodes": info.nodes,
                                        "nps": info.nps,
                                        "hashfull": info.hashfull,
                                        "pv": pv,
                                        "bestMove": bm,
                                    }),
                                );
                            });
                            s.clear_stop_flag();

                            if active_worker.load(Ordering::SeqCst) != req.req_id {
                                continue;
                            }
                            let mate = score_to_mate_moves(res.score);
                            let bm = res.best_move.to_uci();
                            let pv: Vec<String> = res.pv.iter().map(|m| m.to_uci()).collect();
                            let top_lines: Vec<serde_json::Value> = if req.want_top_lines
                                && mate.is_none()
                                && !bm.is_empty()
                                && bm != "0000"
                            {
                                let (cands, _) = top_candidates(
                                    s,
                                    &mut board,
                                    res.depth.clamp(2, 4),
                                    2_500,
                                    6,
                                );
                                let mut merged = Vec::with_capacity(6);
                                merged.push(serde_json::json!({
                                    "move": bm,
                                    "score": res.score,
                                }));
                                for c in cands {
                                    let u = c.mv.to_uci();
                                    if u != bm && merged.len() < 6 {
                                        merged.push(serde_json::json!({
                                            "move": u,
                                            "score": c.score,
                                        }));
                                    }
                                }
                                merged
                            } else {
                                Vec::new()
                            };
                            emit_json(
                                &app,
                                serde_json::json!({
                                    "type": "bestmove",
                                    "reqId": req.req_id,
                                    "bestMove": bm,
                                    "score": res.score,
                                    "mate": mate,
                                    "depth": res.depth,
                                    "nodes": res.nodes,
                                    "pv": pv,
                                    "topLines": top_lines,
                                }),
                            );
                        }
                    }
                }
            })
            .expect("failed to spawn vyuha engine thread");

        Self {
            tx,
            cancel,
            active_req_id,
        }
    }
}

#[tauri::command]
pub fn engine_init(state: State<'_, EngineState>) -> Result<(), String> {
    state.tx.send(EngineCmd::Init).map_err(|e| e.to_string())
}

fn cancel_active(state: &EngineState) {
    if let Ok(flag) = state.cancel.lock() {
        flag.store(true, Ordering::SeqCst);
    }
    state.active_req_id.fetch_add(1, Ordering::SeqCst);
}

#[tauri::command]
pub fn engine_new_game(state: State<'_, EngineState>) -> Result<(), String> {
    cancel_active(&state);
    state.tx.send(EngineCmd::NewGame).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn engine_set_position(
    state: State<'_, EngineState>,
    fen: String,
    moves: Vec<String>,
) -> Result<(), String> {
    cancel_active(&state);
    state
        .tx
        .send(EngineCmd::SetPosition { fen, moves })
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn engine_stop(app: AppHandle, state: State<'_, EngineState>) -> Result<(), String> {
    let stopped_id = state.active_req_id.load(Ordering::SeqCst);
    cancel_active(&state);
    emit_json(
        &app,
        serde_json::json!({
            "type": "stopped",
            "reqId": stopped_id,
        }),
    );
    Ok(())
}

#[tauri::command]
pub fn engine_explain(
    state: State<'_, EngineState>,
    req_id: u64,
    fen: String,
    moves: Vec<String>,
    move_uci: String,
    depth: u8,
) -> Result<(), String> {
    state
        .tx
        .send(EngineCmd::Explain {
            req_id,
            fen,
            moves,
            move_uci,
            depth,
        })
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn engine_go(state: State<'_, EngineState>, req: GoRequest) -> Result<(), String> {
    let req_cancel = Arc::new(AtomicBool::new(false));
    if let Ok(mut slot) = state.cancel.lock() {
        slot.store(true, Ordering::SeqCst);
        *slot = Arc::clone(&req_cancel);
    }
    state.active_req_id.store(req.req_id, Ordering::SeqCst);
    state
        .tx
        .send(EngineCmd::Go(req, req_cancel))
        .map_err(|e| e.to_string())
}
