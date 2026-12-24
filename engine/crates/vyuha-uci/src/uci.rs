//! Threaded UCI protocol implementation for Vyuha.

use std::io::{self, BufRead, Write};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::thread::{self, JoinHandle};

use vyuha_core::{Board, Move};
use vyuha_search::{
    run_bench, score_to_mate_moves, search_with_strength, SearchInfo, SearchLimits, Searcher,
    StrengthKnobs,
};

pub const ENGINE_NAME: &str = "Vyuha";
pub const ENGINE_AUTHOR: &str = "Sayan Senapati";
pub const ENGINE_VERSION: &str = env!("CARGO_PKG_VERSION");

#[derive(Clone, Debug)]
pub struct UciOptions {
    pub hash_mb: usize,
    pub threads: usize,
    pub move_overhead_ms: u64,
    pub multi_pv: usize,
    pub limit_strength: bool,
    pub uci_elo: u16,
    pub custom_knobs: Option<StrengthKnobs>,
}

impl Default for UciOptions {
    fn default() -> Self {
        Self {
            hash_mb: 64,
            threads: 1,
            move_overhead_ms: 20,
            multi_pv: 1,
            limit_strength: false,
            uci_elo: 1500,
            custom_knobs: None,
        }
    }
}

impl UciOptions {
    pub fn effective_knobs(&self) -> Option<StrengthKnobs> {
        if !self.limit_strength {
            return None;
        }
        Some(self.custom_knobs.unwrap_or_else(|| StrengthKnobs::from_elo(self.uci_elo)))
    }
}

pub fn format_info(info: &SearchInfo) -> String {
    let score_str = if let Some(m) = score_to_mate_moves(info.score) {
        format!("mate {m}")
    } else {
        format!("cp {}", info.score)
    };
    let pv_str = info
        .pv
        .iter()
        .map(|m| m.to_uci())
        .collect::<Vec<_>>()
        .join(" ");
    format!(
        "info depth {} seldepth {} score {} nodes {} nps {} hashfull {} time {} pv {}",
        info.depth,
        info.seldepth,
        score_str,
        info.nodes,
        info.nps,
        info.hashfull,
        info.elapsed_ms,
        pv_str
    )
}

pub fn parse_position(line: &str) -> Result<Board, String> {
    let tokens: Vec<&str> = line.split_whitespace().collect();
    if tokens.len() < 2 || tokens[0] != "position" {
        return Err("expected `position ...`".to_string());
    }

    let (mut board, mut idx) = if tokens[1] == "startpos" {
        (Board::startpos(), 2)
    } else if tokens[1] == "fen" {
        let mut fen_end = 2;
        while fen_end < tokens.len() && tokens[fen_end] != "moves" {
            fen_end += 1;
        }
        let fen = tokens[2..fen_end].join(" ");
        (Board::from_fen(&fen)?, fen_end)
    } else {
        return Err(format!("unknown position specifier: {}", tokens[1]));
    };

    if idx < tokens.len() && tokens[idx] == "moves" {
        idx += 1;
        for mv_str in &tokens[idx..] {
            let mv = Move::from_uci(&board, mv_str)
                .ok_or_else(|| format!("illegal or unknown move '{mv_str}'"))?;
            board.make_move(mv);
        }
    }

    Ok(board)
}

pub fn parse_go(line: &str, overhead_ms: u64) -> SearchLimits {
    let tokens: Vec<&str> = line.split_whitespace().collect();
    let mut limits = SearchLimits {
        move_overhead_ms: overhead_ms,
        ..SearchLimits::default()
    };

    let mut i = 1;
    while i < tokens.len() {
        match tokens[i] {
            "depth" => {
                if let Some(v) = tokens.get(i + 1).and_then(|s| s.parse().ok()) {
                    limits.max_depth = Some(v);
                    i += 1;
                }
            }
            "nodes" => {
                if let Some(v) = tokens.get(i + 1).and_then(|s| s.parse().ok()) {
                    limits.max_nodes = Some(v);
                    i += 1;
                }
            }
            "movetime" => {
                if let Some(v) = tokens.get(i + 1).and_then(|s| s.parse().ok()) {
                    limits.movetime_ms = Some(v);
                    i += 1;
                }
            }
            "wtime" => {
                if let Some(v) = tokens.get(i + 1).and_then(|s| s.parse().ok()) {
                    limits.wtime_ms = Some(v);
                    i += 1;
                }
            }
            "btime" => {
                if let Some(v) = tokens.get(i + 1).and_then(|s| s.parse().ok()) {
                    limits.btime_ms = Some(v);
                    i += 1;
                }
            }
            "winc" => {
                if let Some(v) = tokens.get(i + 1).and_then(|s| s.parse().ok()) {
                    limits.winc_ms = Some(v);
                    i += 1;
                }
            }
            "binc" => {
                if let Some(v) = tokens.get(i + 1).and_then(|s| s.parse().ok()) {
                    limits.binc_ms = Some(v);
                    i += 1;
                }
            }
            "movestogo" => {
                if let Some(v) = tokens.get(i + 1).and_then(|s| s.parse().ok()) {
                    limits.movestogo = Some(v);
                    i += 1;
                }
            }
            "mate" => {
                if let Some(v) = tokens.get(i + 1).and_then(|s| s.parse::<u8>().ok()) {
                    limits.max_depth = Some(v.saturating_mul(2).saturating_add(1));
                    i += 1;
                }
            }
            "infinite" => {
                limits.infinite = true;
            }
            _ => {}
        }
        i += 1;
    }

    limits
}

pub fn apply_option(options: &mut UciOptions, searcher: &mut Searcher, line: &str) {
    // Syntax: setoption name <name...> [value <value...>]
    let tokens: Vec<&str> = line.split_whitespace().collect();
    if tokens.len() < 3 || !tokens[1].eq_ignore_ascii_case("name") {
        return;
    }
    let val_idx = tokens.iter().position(|t| t.eq_ignore_ascii_case("value"));
    let name_end = val_idx.unwrap_or(tokens.len());
    let name = tokens[2..name_end].join(" ").to_ascii_lowercase();
    let value = val_idx.map(|idx| tokens[(idx + 1)..].join(" ")).unwrap_or_default();

    match name.as_str() {
        "hash" => {
            if let Ok(mb) = value.parse::<usize>() {
                options.hash_mb = mb.clamp(1, 2048);
                searcher.resize_tt(options.hash_mb);
            }
        }
        "threads" => {
            if let Ok(t) = value.parse::<usize>() {
                options.threads = t.clamp(1, 64);
            }
        }
        "move overhead" => {
            if let Ok(ms) = value.parse::<u64>() {
                options.move_overhead_ms = ms.clamp(0, 500);
            }
        }
        "multipv" => {
            if let Ok(mpv) = value.parse::<usize>() {
                options.multi_pv = mpv.clamp(1, 10);
            }
        }
        "uci_limitstrength" => {
            options.limit_strength = value.eq_ignore_ascii_case("true");
        }
        "uci_elo" => {
            if let Ok(elo) = value.parse::<u16>() {
                options.uci_elo = elo.clamp(100, 3200);
                options.custom_knobs = None;
            }
        }
        "skilldepth" => {
            if let Ok(d) = value.parse::<u8>() {
                let mut k = options.custom_knobs.unwrap_or_else(|| StrengthKnobs::from_elo(options.uci_elo));
                k.max_depth = d;
                options.custom_knobs = Some(k);
                options.limit_strength = true;
            }
        }
        "skillnodes" => {
            if let Ok(n) = value.parse::<u64>() {
                let mut k = options.custom_knobs.unwrap_or_else(|| StrengthKnobs::from_elo(options.uci_elo));
                k.max_nodes = n;
                options.custom_knobs = Some(k);
                options.limit_strength = true;
            }
        }
        "skillnoise" => {
            if let Ok(cp) = value.parse::<u32>() {
                let mut k = options.custom_knobs.unwrap_or_else(|| StrengthKnobs::from_elo(options.uci_elo));
                k.eval_noise_cp = cp;
                options.custom_knobs = Some(k);
                options.limit_strength = true;
            }
        }
        "skillmultipv" => {
            if let Ok(m) = value.parse::<usize>() {
                let mut k = options.custom_knobs.unwrap_or_else(|| StrengthKnobs::from_elo(options.uci_elo));
                k.multipv_count = m.clamp(1, 20);
                options.custom_knobs = Some(k);
                options.limit_strength = true;
            }
        }
        "skilltemp" => {
            if let Ok(t) = value.parse::<u32>() {
                let mut k = options.custom_knobs.unwrap_or_else(|| StrengthKnobs::from_elo(options.uci_elo));
                k.softmax_temp_cp = t;
                options.custom_knobs = Some(k);
                options.limit_strength = true;
            }
        }
        _ => {}
    }
}

pub fn print_uci_id<W: Write>(out: &mut W) -> io::Result<()> {
    writeln!(out, "id name {ENGINE_NAME} {ENGINE_VERSION}")?;
    writeln!(out, "id author {ENGINE_AUTHOR}")?;
    writeln!(out, "option name Hash type spin default 64 min 1 max 2048")?;
    writeln!(out, "option name Threads type spin default 1 min 1 max 64")?;
    writeln!(out, "option name Move Overhead type spin default 20 min 0 max 500")?;
    writeln!(out, "option name MultiPV type spin default 1 min 1 max 10")?;
    writeln!(out, "option name UCI_LimitStrength type check default false")?;
    writeln!(out, "option name UCI_Elo type spin default 1500 min 100 max 3200")?;
    writeln!(out, "option name SkillDepth type spin default 0 min 0 max 64")?;
    writeln!(out, "option name SkillNodes type spin default 0 min 0 max 10000000")?;
    writeln!(out, "option name SkillNoise type spin default 0 min 0 max 1000")?;
    writeln!(out, "option name SkillMultiPV type spin default 1 min 1 max 20")?;
    writeln!(out, "option name SkillTemp type spin default 0 min 0 max 1000")?;
    writeln!(out, "uciok")?;
    out.flush()
}

/// Runs the blocking UCI stdin/stdout loop.
pub fn run_uci_loop() {
    let stdin = io::stdin();
    let stdout = io::stdout();
    let mut options = UciOptions::default();
    let mut board = Board::startpos();
    let mut searcher = Some(Searcher::new(options.hash_mb));
    let mut stop_flag = Arc::new(AtomicBool::new(false));
    let mut worker: Option<JoinHandle<Searcher>> = None;

    let stop_worker = |flag: &Arc<AtomicBool>,
                       handle: &mut Option<JoinHandle<Searcher>>,
                       slot: &mut Option<Searcher>| {
        if let Some(h) = handle.take() {
            flag.store(true, Ordering::Relaxed);
            if let Ok(returned) = h.join() {
                *slot = Some(returned);
            }
            flag.store(false, Ordering::Relaxed);
        }
    };

    for line_res in stdin.lock().lines() {
        let Ok(raw) = line_res else {
            break;
        };
        let line = raw.trim();
        if line.is_empty() {
            continue;
        }
        let cmd = line.split_whitespace().next().unwrap_or("");

        match cmd {
            "uci" => {
                let mut out = stdout.lock();
                let _ = print_uci_id(&mut out);
            }
            "isready" => {
                let mut out = stdout.lock();
                let _ = writeln!(out, "readyok").and_then(|_| out.flush());
            }
            "ucinewgame" => {
                stop_worker(&stop_flag, &mut worker, &mut searcher);
                if let Some(s) = searcher.as_mut() {
                    s.clear();
                }
                board = Board::startpos();
            }
            "setoption" => {
                stop_worker(&stop_flag, &mut worker, &mut searcher);
                if let Some(s) = searcher.as_mut() {
                    apply_option(&mut options, s, line);
                }
            }
            "position" => {
                stop_worker(&stop_flag, &mut worker, &mut searcher);
                match parse_position(line) {
                    Ok(b) => board = b,
                    Err(err) => eprintln!("info string position error: {err}"),
                }
            }
            "go" => {
                stop_worker(&stop_flag, &mut worker, &mut searcher);
                let limits = parse_go(line, options.move_overhead_ms);
                let knobs = options.effective_knobs();
                let threads = options.threads;
                let mut b_clone = board.clone();
                let mut s = searcher.take().expect("searcher available");
                stop_flag = Arc::new(AtomicBool::new(false));
                let flag_clone = stop_flag.clone();
                s.set_stop_flag(flag_clone);

                worker = Some(thread::spawn(move || {
                    let is_unrestricted = match &knobs {
                        None => true,
                        Some(k) => {
                            k.max_depth == 0
                                && k.max_nodes == 0
                                && k.multipv_count <= 1
                                && k.eval_noise_cp == 0
                                && k.softmax_temp_cp == 0
                                && k.slip_prob_pct == 0
                        }
                    };
                    let res = if !is_unrestricted {
                        let k = knobs.unwrap();
                        let r = search_with_strength(&mut s, &mut b_clone, &limits, &k);
                        let line = format_info(&SearchInfo {
                            depth: r.depth,
                            seldepth: r.seldepth,
                            score: r.score,
                            nodes: r.nodes,
                            elapsed_ms: r.elapsed_ms,
                            nps: if r.elapsed_ms == 0 {
                                r.nodes
                            } else {
                                (r.nodes as u128 * 1000 / r.elapsed_ms as u128) as u64
                            },
                            hashfull: r.hashfull,
                            pv: r.pv.clone(),
                        });
                        let mut out = io::stdout().lock();
                        let _ = writeln!(out, "{line}").and_then(|_| out.flush());
                        r
                    } else {
                        s.search_smp_with_info(&mut b_clone, &limits, threads, |info| {
                            let line = format_info(info);
                            let mut out = io::stdout().lock();
                            let _ = writeln!(out, "{line}").and_then(|_| out.flush());
                        })
                    };
                    let mut out = io::stdout().lock();
                    let _ = writeln!(out, "bestmove {}", res.best_move.to_uci())
                        .and_then(|_| out.flush());
                    s
                }));
            }
            "stop" => {
                stop_worker(&stop_flag, &mut worker, &mut searcher);
            }
            "bench" => {
                stop_worker(&stop_flag, &mut worker, &mut searcher);
                let depth = line
                    .split_whitespace()
                    .nth(1)
                    .and_then(|s| s.parse().ok())
                    .unwrap_or(8);
                let res = run_bench(depth);
                let mut out = stdout.lock();
                let _ = writeln!(
                    out,
                    "bench depth={} nodes={} time={}ms nps={}",
                    res.depth, res.total_nodes, res.elapsed_ms, res.nps
                )
                .and_then(|_| out.flush());
            }
            "d" => {
                let mut out = stdout.lock();
                let _ = writeln!(out, "fen {}", board.to_fen()).and_then(|_| out.flush());
            }
            "quit" => {
                stop_worker(&stop_flag, &mut worker, &mut searcher);
                break;
            }
            _ => {}
        }
    }

    stop_worker(&stop_flag, &mut worker, &mut searcher);
}
