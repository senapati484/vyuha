//! Multi-threaded self-play data generator outputting `bulletformat::ChessBoard`
//! 32-byte binary records (or readable text lines) for NNUE training with `jw1912/bullet`.
//!
//! Layout per record (32 bytes, little-endian, perspective = side to move):
//! - Bytes 0..8:   `occ`     (`u64`, flipped vertically if Black to move)
//! - Bytes 8..24:  `pcs`     (`[u8; 16]`, two 4-bit nibbles per byte: bits 0..2 piece, bit 3 enemy)
//! - Bytes 24..26: `score`   (`i16`, side-to-move centipawns)
//! - Byte  26:     `result`  (`u8`, 0=loss, 1=draw, 2=win for side to move)
//! - Byte  27:     `ksq`     (`u8`, side-to-move king square 0..63)
//! - Byte  28:     `opp_ksq` (`u8`, opponent king square, flipped `sq ^ 56`)
//! - Bytes 29..32: padding   (`[u8; 3]`)

use std::fs::{self, File};
use std::io::{BufWriter, Write};
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::thread;
use std::time::Instant;

use vyuha_core::{Board, Color, MoveList, Square};
use vyuha_search::{is_mate_score, SearchLimits, Searcher};

#[derive(Clone, Debug)]
pub struct DatagenConfig {
    pub out_path: String,
    pub target_positions: u64,
    pub threads: usize,
    pub nodes_per_move: u64,
    pub random_plies: u32,
    pub seed: u64,
}

impl Default for DatagenConfig {
    fn default() -> Self {
        Self {
            out_path: "tools/datagen/data/pilot.data".to_string(),
            target_positions: 50_000,
            threads: 4,
            nodes_per_move: 4_000,
            random_plies: 8,
            seed: 0x5659_5548_4144_474Eu64,
        }
    }
}

struct Rng(u64);

impl Rng {
    fn next_u64(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }
}

/// Packs a position into the exact 32-byte `bulletformat::ChessBoard` layout.
pub fn pack_bullet_record(board: &Board, score_cp: i16, result_stm: u8) -> [u8; 32] {
    let stm = board.side();
    let flip = stm == Color::Black;

    let mut occ = 0u64;
    let mut pcs = [0u8; 16];
    let mut pc_idx = 0usize;

    // Collect pieces from side-to-move's flipped occupancy order.
    let mut oriented: Vec<(u8, u8)> = Vec::with_capacity(32);
    for sq_raw in 0..64u8 {
        let sq = Square::from_index(sq_raw);
        if let Some((color, piece)) = board.piece_at(sq) {
            let osq = if flip { sq_raw ^ 56 } else { sq_raw };
            let rel_color = if color == stm { 0u8 } else { 8u8 };
            let code = rel_color | (piece.index() as u8);
            occ |= 1u64 << osq;
            oriented.push((osq, code));
        }
    }
    oriented.sort_by_key(|&(osq, _)| osq);

    for (_, code) in oriented {
        if pc_idx >= 32 {
            break;
        }
        let byte_idx = pc_idx / 2;
        if pc_idx.is_multiple_of(2) {
            pcs[byte_idx] |= code & 0x0F;
        } else {
            pcs[byte_idx] |= (code & 0x0F) << 4;
        }
        pc_idx += 1;
    }

    let ksq_raw = board.king_square(stm).0;
    let opp_ksq_raw = board.king_square(stm.flip()).0;
    let ksq = if flip { ksq_raw ^ 56 } else { ksq_raw };
    let opp_ksq = if flip { opp_ksq_raw } else { opp_ksq_raw ^ 56 };

    let mut rec = [0u8; 32];
    rec[0..8].copy_from_slice(&occ.to_le_bytes());
    rec[8..24].copy_from_slice(&pcs);
    rec[24..26].copy_from_slice(&score_cp.to_le_bytes());
    rec[26] = result_stm;
    rec[27] = ksq;
    rec[28] = opp_ksq;
    rec
}

struct PendingPos {
    board: Board,
    score: i16,
    stm: Color,
}

fn play_single_game(
    searcher: &mut Searcher,
    rng: &mut Rng,
    nodes_per_move: u64,
    random_plies: u32,
) -> Vec<[u8; 32]> {
    let mut board = Board::startpos();
    let mut list = MoveList::new();

    // Randomize opening for diverse training positions.
    for _ in 0..random_plies {
        board.generate_legal_moves(&mut list);
        if list.is_empty() {
            return Vec::new();
        }
        let idx = (rng.next_u64() as usize) % list.len();
        board.make_move(list.get(idx));
    }

    let mut pending: Vec<PendingPos> = Vec::with_capacity(80);
    let mut win_streak = 0i32;
    let mut draw_streak = 0u32;
    let mut white_result: u8 = 1; // 0=black win, 1=draw, 2=white win
    let limits = SearchLimits::fixed_nodes(nodes_per_move);

    for ply in 0..240u32 {
        board.generate_legal_moves(&mut list);
        if list.is_empty() {
            white_result = if board.in_check() {
                if board.side() == Color::White { 0 } else { 2 }
            } else {
                1
            };
            break;
        }
        if board.is_fifty_move_draw() || board.is_repetition(2) || board.is_insufficient_material() {
            white_result = 1;
            break;
        }

        let res = searcher.search(&mut board, &limits);
        if res.best_move.is_none() {
            break;
        }

        let score = res.score;
        let white_score = if board.side() == Color::White { score } else { -score };

        // Quiet-only filtering: skip in-check, captures, promos, mates, and blowouts.
        let is_quiet = !board.in_check()
            && !res.best_move.is_capture()
            && !res.best_move.is_promotion()
            && !is_mate_score(score)
            && score.abs() <= 1000;
        if is_quiet {
            pending.push(PendingPos {
                board: board.clone(),
                score: score.clamp(-1000, 1000) as i16,
                stm: board.side(),
            });
        }

        // Early adjudication saves huge CPU time.
        if white_score >= 900 {
            win_streak = if win_streak >= 0 { win_streak + 1 } else { 1 };
            if win_streak >= 5 {
                white_result = 2;
                break;
            }
        } else if white_score <= -900 {
            win_streak = if win_streak <= 0 { win_streak - 1 } else { -1 };
            if win_streak <= -5 {
                white_result = 0;
                break;
            }
        } else {
            win_streak = 0;
        }

        if ply >= 60 && score.abs() <= 15 {
            draw_streak += 1;
            if draw_streak >= 10 {
                white_result = 1;
                break;
            }
        } else {
            draw_streak = 0;
        }

        board.make_move(res.best_move);
    }

    pending
        .into_iter()
        .map(|p| {
            let stm_result = match (p.stm, white_result) {
                (_, 1) => 1,
                (Color::White, r) => r,
                (Color::Black, 2) => 0,
                (Color::Black, 0) => 2,
                _ => 1,
            };
            pack_bullet_record(&p.board, p.score, stm_result)
        })
        .collect()
}

/// Runs multi-threaded self-play datagen writing 32-byte `bulletformat` binary records.
pub fn run_datagen(cfg: &DatagenConfig) -> Result<u64, String> {
    if let Some(parent) = Path::new(&cfg.out_path).parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }

    let threads = cfg.threads.clamp(1, 16);
    let written = Arc::new(AtomicU64::new(0));
    let games = Arc::new(AtomicU64::new(0));
    let t0 = Instant::now();

    let mut handles = Vec::with_capacity(threads);
    for tid in 0..threads {
        let out_part = format!("{}.part{tid}", cfg.out_path);
        let written_c = written.clone();
        let games_c = games.clone();
        let target = cfg.target_positions;
        let nodes = cfg.nodes_per_move;
        let rplies = cfg.random_plies;
        let seed = cfg.seed ^ ((tid as u64 + 1).wrapping_mul(0xD1B5_4A32_D192_ED03));

        handles.push(thread::spawn(move || -> Result<(), String> {
            let file = File::create(&out_part).map_err(|e| e.to_string())?;
            let mut writer = BufWriter::with_capacity(1024 * 1024, file);
            let mut searcher = Searcher::new(8);
            let mut rng = Rng(seed);

            while written_c.load(Ordering::Relaxed) < target {
                searcher.clear();
                let recs = play_single_game(&mut searcher, &mut rng, nodes, rplies);
                games_c.fetch_add(1, Ordering::Relaxed);
                for rec in &recs {
                    writer.write_all(rec).map_err(|e| e.to_string())?;
                }
                if !recs.is_empty() {
                    written_c.fetch_add(recs.len() as u64, Ordering::Relaxed);
                }
            }
            writer.flush().map_err(|e| e.to_string())?;
            Ok(())
        }));
    }

    for h in handles {
        h.join().map_err(|_| "datagen thread panicked".to_string())??;
    }

    // Merge worker shards cleanly into single output file and remove parts.
    let final_file = File::create(&cfg.out_path).map_err(|e| e.to_string())?;
    let mut final_writer = BufWriter::with_capacity(4 * 1024 * 1024, final_file);
    let mut total_bytes = 0u64;
    for tid in 0..threads {
        let part_path = format!("{}.part{tid}", cfg.out_path);
        let bytes = fs::read(&part_path).map_err(|e| e.to_string())?;
        final_writer.write_all(&bytes).map_err(|e| e.to_string())?;
        total_bytes += bytes.len() as u64;
        let _ = fs::remove_file(&part_path);
    }
    final_writer.flush().map_err(|e| e.to_string())?;

    let total_pos = total_bytes / 32;
    let total_games = games.load(Ordering::Relaxed);
    let secs = t0.elapsed().as_secs_f64().max(0.001);
    println!(
        "datagen done: positions={total_pos} games={total_games} bytes={total_bytes} ({:.2} MB) time={secs:.2}s speed={:.0} pos/s out={}",
        total_bytes as f64 / (1024.0 * 1024.0),
        total_pos as f64 / secs,
        cfg.out_path
    );
    Ok(total_pos)
}
