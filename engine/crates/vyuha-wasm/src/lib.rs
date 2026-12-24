//! Vyuha WASM: browser-safe, single-threaded engine interface with chunked search.
//!
//! Runs inside a Web Worker without SharedArrayBuffer / COOP / COEP headers.
//! The Worker drives iterative deepening depth-by-depth via `search_step`, allowing
//! instant cancellation between depths when the user presses Stop, Resign, or Takeback.

use vyuha_core::{Board, Move, MoveList};
use vyuha_search::{
    evaluate_breakdown, generate_trace, score_to_mate_moves, search_with_strength_candidates,
    top_candidates, SearchLimits, Searcher, StrengthKnobs,
};
use wasm_bindgen::prelude::*;

pub const CRATE_NAME: &str = "vyuha-wasm";

pub fn engine_ready() -> bool {
    vyuha_search::core_name() == "vyuha-core"
}

fn parse_move_list(json: &str) -> Result<Vec<String>, String> {
    let trimmed = json.trim();
    if trimmed.is_empty() || trimmed == "[]" {
        return Ok(Vec::new());
    }
    let inner = trimmed
        .strip_prefix('[')
        .and_then(|s| s.strip_suffix(']'))
        .ok_or_else(|| "moves must be a JSON string array".to_string())?;
    let mut out = Vec::new();
    for raw in inner.split(',') {
        let item = raw.trim();
        if item.is_empty() {
            continue;
        }
        let unquoted = item
            .strip_prefix('"')
            .and_then(|s| s.strip_suffix('"'))
            .ok_or_else(|| format!("invalid move token: {item}"))?;
        out.push(unquoted.to_string());
    }
    Ok(out)
}

#[wasm_bindgen]
pub struct VyuhaEngine {
    board: Board,
    searcher: Searcher,
}

#[wasm_bindgen]
impl VyuhaEngine {
    #[wasm_bindgen(constructor)]
    pub fn new(hash_mb: usize) -> Self {
        let _ = vyuha_core::attacks::tables();
        Self {
            board: Board::startpos(),
            searcher: Searcher::new(hash_mb.clamp(1, 64)),
        }
    }

    pub fn new_game(&mut self) {
        self.board = Board::startpos();
        self.searcher.clear();
    }

    pub fn clear_search(&mut self) {
        self.searcher.clear();
    }

    /// Sets board to `fen` (or `"startpos"`) and replays `moves_json` (JSON array of UCI strings)
    /// so repetition history matches the UI exactly.
    pub fn set_position(&mut self, fen: &str, moves_json: &str) -> Result<(), JsValue> {
        let mut board = if fen == "startpos" || fen.trim().is_empty() {
            Board::startpos()
        } else {
            Board::from_fen(fen).map_err(|e| JsValue::from_str(&e))?
        };
        let moves = parse_move_list(moves_json).map_err(|e| JsValue::from_str(&e))?;
        for mv_str in moves {
            let mv = Move::from_uci(&board, &mv_str)
                .ok_or_else(|| JsValue::from_str(&format!("illegal move: {mv_str}")))?;
            board.make_move(mv);
        }
        self.board = board;
        Ok(())
    }

    pub fn fen(&self) -> String {
        self.board.to_fen()
    }

    pub fn in_check(&self) -> bool {
        self.board.in_check()
    }

    pub fn side_to_move(&self) -> String {
        match self.board.side() {
            vyuha_core::Color::White => "w".to_string(),
            vyuha_core::Color::Black => "b".to_string(),
        }
    }

    /// Sorted JSON array of all strictly legal UCI moves from the current position.
    pub fn legal_moves_json(&self) -> String {
        let mut list = MoveList::new();
        self.board.generate_legal_moves(&mut list);
        let mut uci: Vec<String> = list.as_slice().iter().map(|m| format!("\"{}\"", m.to_uci())).collect();
        uci.sort();
        format!("[{}]", uci.join(","))
    }

    /// Returns one of: `"playing"`, `"checkmate"`, `"stalemate"`, `"draw_50"`, `"draw_rep"`, `"draw_material"`.
    pub fn game_status(&self) -> String {
        let mut list = MoveList::new();
        self.board.generate_legal_moves(&mut list);
        if list.is_empty() {
            return if self.board.in_check() {
                "checkmate".to_string()
            } else {
                "stalemate".to_string()
            };
        }
        if self.board.is_fifty_move_draw() {
            return "draw_50".to_string();
        }
        if self.board.is_repetition(2) {
            return "draw_rep".to_string();
        }
        if self.board.is_insufficient_material() {
            return "draw_material".to_string();
        }
        "playing".to_string()
    }

    /// Runs a single search slice up to `depth` and optional `max_nodes` (`0` = unlimited).
    /// Returns JSON with `bestMove`, `score`, `mate`, `depth`, `seldepth`, `nodes`, `hashfull`, `pv`.
    pub fn search_step(&mut self, depth: u8, max_nodes: u64) -> String {
        let limits = SearchLimits {
            max_depth: Some(depth.max(1)),
            max_nodes: if max_nodes > 0 { Some(max_nodes) } else { None },
            ..SearchLimits::default()
        };
        let res = self.searcher.search(&mut self.board, &limits);
        let mate_json = match score_to_mate_moves(res.score) {
            Some(m) => m.to_string(),
            None => "null".to_string(),
        };
        let pv_json = res
            .pv
            .iter()
            .map(|m| format!("\"{}\"", m.to_uci()))
            .collect::<Vec<_>>()
            .join(",");
        format!(
            "{{\"bestMove\":\"{}\",\"score\":{},\"mate\":{},\"depth\":{},\"seldepth\":{},\"nodes\":{},\"hashfull\":{},\"pv\":[{}]}}",
            res.best_move.to_uci(),
            res.score,
            mate_json,
            res.depth,
            res.seldepth,
            res.nodes,
            res.hashfull,
            pv_json
        )
    }

    /// Runs a strength-limited move selection using MultiPV + blind-spot model + human mixture sampling.
    #[allow(clippy::too_many_arguments)]
    pub fn search_limited(
        &mut self,
        max_depth: u8,
        max_nodes: u64,
        noise_cp: u32,
        multipv: usize,
        temp_cp: u32,
        seed: u64,
        mistake_elo: u16,
    ) -> String {
        let mut knobs = if (100..1950).contains(&mistake_elo) {
            StrengthKnobs::from_elo(mistake_elo)
        } else {
            StrengthKnobs::full_strength()
        };
        if max_depth > 0 {
            knobs.max_depth = max_depth;
        }
        if max_nodes > 0 {
            knobs.max_nodes = max_nodes;
        }
        if mistake_elo == 0 {
            knobs.eval_noise_cp = noise_cp;
            knobs.multipv_count = multipv.max(1);
            knobs.softmax_temp_cp = temp_cp;
            knobs.mistake_elo = 0;
            knobs.slip_prob_pct = 0;
        }
        knobs.rng_seed = seed;
        self.run_strength_json(&knobs)
    }

    /// Runs the canonical calibrated `100..=3000+` Elo strength curve directly.
    pub fn search_by_elo(&mut self, elo: u16, seed: u64) -> String {
        let mut knobs = StrengthKnobs::from_elo(elo.clamp(100, 3200));
        knobs.rng_seed = seed;
        self.run_strength_json(&knobs)
    }

    /// Returns JSON describing the canonical `StrengthKnobs` for a given `elo` (`100..=3200`).
    pub fn knobs_for_elo_json(&self, elo: u16) -> String {
        let k = StrengthKnobs::from_elo(elo.clamp(100, 3200));
        format!(
            "{{\"maxDepth\":{},\"maxNodes\":{},\"multipv\":{},\"tempCp\":{},\"slipProbPct\":{},\"maxDropCp\":{},\"tightCapCp\":{},\"slipTempCp\":{},\"bookPly\":{}}}",
            k.max_depth,
            k.max_nodes,
            k.multipv_count,
            k.softmax_temp_cp,
            k.slip_prob_pct,
            k.max_drop_cp,
            k.tight_cap_cp,
            k.slip_temp_cp,
            k.book_max_ply
        )
    }

    fn run_strength_json(&mut self, knobs: &StrengthKnobs) -> String {
        let limits = SearchLimits {
            max_depth: if knobs.max_depth > 0 { Some(knobs.max_depth) } else { None },
            max_nodes: if knobs.max_nodes > 0 { Some(knobs.max_nodes) } else { None },
            ..SearchLimits::default()
        };
        let (res, top_raw) = search_with_strength_candidates(&mut self.searcher, &mut self.board, &limits, knobs);
        let mate_json = match score_to_mate_moves(res.score) {
            Some(m) => m.to_string(),
            None => "null".to_string(),
        };
        let pv_json = res
            .pv
            .iter()
            .map(|m| format!("\"{}\"", m.to_uci()))
            .collect::<Vec<_>>()
            .join(",");
        let top_json = top_raw
            .iter()
            .map(|c| format!("{{\"move\":\"{}\",\"score\":{}}}", c.mv.to_uci(), c.score))
            .collect::<Vec<_>>()
            .join(",");
        format!(
            "{{\"bestMove\":\"{}\",\"score\":{},\"mate\":{},\"depth\":{},\"seldepth\":{},\"nodes\":{},\"hashfull\":{},\"pv\":[{}],\"topLines\":[{}]}}",
            res.best_move.to_uci(),
            res.score,
            mate_json,
            res.depth,
            res.seldepth,
            res.nodes,
            res.hashfull,
            pv_json,
            top_json
        )
    }

    /// Returns top `count` legal root candidates (sorted best-first, mover POV) as JSON.
    pub fn top_candidates_json(&mut self, depth: u8, max_nodes_per_move: u64, count: usize) -> String {
        let (cands, _) = top_candidates(
            &mut self.searcher,
            &mut self.board,
            depth.clamp(1, 4),
            max_nodes_per_move,
            count.clamp(1, 8),
        );
        let items = cands
            .iter()
            .map(|c| format!("{{\"move\":\"{}\",\"score\":{}}}", c.mv.to_uci(), c.score))
            .collect::<Vec<_>>()
            .join(",");
        format!("[{items}]")
    }

    /// Generates a verified ReasoningTrace JSON (`"Why this move?"`) for `move_uci`.
    pub fn explain_move(&mut self, fen: &str, moves_json: &str, move_uci: &str, depth: u8) -> Result<String, JsValue> {
        let mut board = if fen == "startpos" || fen.trim().is_empty() {
            Board::startpos()
        } else {
            Board::from_fen(fen).map_err(|e| JsValue::from_str(&e))?
        };
        let moves = parse_move_list(moves_json).map_err(|e| JsValue::from_str(&e))?;
        for mv_str in moves {
            let mv = Move::from_uci(&board, &mv_str)
                .ok_or_else(|| JsValue::from_str(&format!("illegal move: {mv_str}")))?;
            board.make_move(mv);
        }
        let target = Move::from_uci(&board, move_uci)
            .ok_or_else(|| JsValue::from_str(&format!("illegal target move: {move_uci}")))?;
        let trace = generate_trace(&mut self.searcher, &mut board, target, depth.clamp(1, 3));
        Ok(trace.to_json())
    }

    /// Exposes Phase 3 tapered HCE breakdown as JSON (White minus Black, centipawns).
    pub fn eval_breakdown_json(&self) -> String {
        let bd = evaluate_breakdown(&self.board);
        format!(
            "{{\"phase\":{},\"material\":{},\"pst\":{},\"passedPawns\":{},\"pawnStructure\":{},\"bishopPair\":{},\"rookFiles\":{},\"mobility\":{},\"kingSafety\":{},\"tempoWhite\":{},\"totalWhite\":{}}}",
            bd.phase,
            bd.material,
            bd.pst,
            bd.passed_pawns,
            bd.pawn_structure,
            bd.bishop_pair,
            bd.rook_files,
            bd.mobility,
            bd.king_safety,
            bd.tempo_white,
            bd.total_white
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wasm_crate_links_search_and_core() {
        assert_eq!(CRATE_NAME, "vyuha-wasm");
        assert!(engine_ready());
    }

    #[test]
    fn engine_api_smoke_test() {
        let mut eng = VyuhaEngine::new(4);
        eng.set_position("startpos", r#"["e2e4","e7e5","g1f3"]"#).unwrap();
        assert_eq!(eng.game_status(), "playing");
        let step = eng.search_step(4, 0);
        assert!(step.contains("\"bestMove\":\""));
        let bd = eng.eval_breakdown_json();
        assert!(bd.contains("\"kingSafety\":"));
    }
}
