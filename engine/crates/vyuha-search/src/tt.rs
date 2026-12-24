//! Lockless 4-way set-associative (64-byte cache-line) transposition table using
//! Robert Hyatt's XOR-key trick for zero-`unsafe`, race-free Lazy SMP sharing.
//!
//! Bit layout of `data: AtomicU64` (exactly 64 bits):
//! - bits  0..16: `best_move`   (`u16`)
//! - bits 16..32: `score`       (`i16`, mate-normalized)
//! - bits 32..48: `static_eval` (`i16`, `STATIC_EVAL_NONE = i16::MIN`)
//! - bits 48..56: `depth`       (`i8`)
//! - bits 56..58: `bound`       (`0=None, 1=Exact, 2=Lower, 3=Upper`)
//! - bits 58..59: `tt_pv`       (`1` if node ever belonged to a PV)
//! - bits 59..64: `age`         (5-bit wraparound generation counter `0..31`)

use std::sync::atomic::{AtomicU64, AtomicU8, Ordering};
use std::sync::Arc;

use vyuha_core::Move;

use crate::score::{score_from_tt, score_to_tt};

pub const STATIC_EVAL_NONE: i16 = i16::MIN;
const CLUSTER_SIZE: usize = 4;
const AGE_MASK: u8 = 0x1F;

#[derive(Copy, Clone, Eq, PartialEq, Debug)]
#[repr(u8)]
pub enum Bound {
    None = 0,
    Exact = 1,
    Lower = 2,
    Upper = 3,
}

#[derive(Copy, Clone, Debug)]
pub struct TTProbe {
    pub best_move: Move,
    pub score: i32,
    pub static_eval: Option<i32>,
    pub depth: i8,
    pub bound: Bound,
    pub tt_pv: bool,
}

/// 16-byte lockless slot: `key` stores `hash ^ data`, eliminating torn reads.
#[repr(C)]
struct AtomicTTEntry {
    key: AtomicU64,
    data: AtomicU64,
}

/// 64-byte cache-line-aligned 4-entry cluster.
#[repr(C, align(64))]
struct TTCluster {
    slots: [AtomicTTEntry; CLUSTER_SIZE],
}

struct TTStorage {
    clusters: Box<[TTCluster]>,
    mask: usize,
    age: AtomicU8,
}

#[derive(Clone)]
pub struct TranspositionTable {
    storage: Arc<TTStorage>,
}

#[inline(always)]
fn pack_data(
    best_move: Move,
    score: i16,
    static_eval: i16,
    depth: i8,
    bound: u8,
    tt_pv: bool,
    age: u8,
) -> u64 {
    (best_move.0 as u64)
        | (((score as u16) as u64) << 16)
        | (((static_eval as u16) as u64) << 32)
        | (((depth as u8) as u64) << 48)
        | (((bound & 0x3) as u64) << 56)
        | ((tt_pv as u64) << 58)
        | (((age & AGE_MASK) as u64) << 59)
}

#[inline(always)]
fn unpack_move(data: u64) -> Move {
    Move((data & 0xFFFF) as u16)
}

#[inline(always)]
fn unpack_score(data: u64) -> i16 {
    ((data >> 16) as u16) as i16
}

#[inline(always)]
fn unpack_eval(data: u64) -> i16 {
    ((data >> 32) as u16) as i16
}

#[inline(always)]
fn unpack_depth(data: u64) -> i8 {
    ((data >> 48) as u8) as i8
}

#[inline(always)]
fn unpack_bound(data: u64) -> u8 {
    ((data >> 56) & 0x3) as u8
}

#[inline(always)]
fn unpack_pv(data: u64) -> bool {
    ((data >> 58) & 0x1) != 0
}

#[inline(always)]
fn unpack_age(data: u64) -> u8 {
    ((data >> 59) & (AGE_MASK as u64)) as u8
}

#[inline(always)]
fn empty_entry() -> AtomicTTEntry {
    AtomicTTEntry {
        key: AtomicU64::new(0),
        data: AtomicU64::new(0),
    }
}

impl TranspositionTable {
    pub fn new(mb: usize) -> Self {
        let clamped_mb = mb.clamp(1, 2048);
        let cluster_size = core::mem::size_of::<TTCluster>();
        let raw_clusters = (clamped_mb * 1024 * 1024) / cluster_size;
        let len = (raw_clusters.next_power_of_two() / 2).max(256);

        let mut vec = Vec::with_capacity(len);
        for _ in 0..len {
            vec.push(TTCluster {
                slots: [empty_entry(), empty_entry(), empty_entry(), empty_entry()],
            });
        }

        Self {
            storage: Arc::new(TTStorage {
                clusters: vec.into_boxed_slice(),
                mask: len - 1,
                age: AtomicU8::new(0),
            }),
        }
    }

    pub fn resize(&mut self, mb: usize) {
        *self = Self::new(mb);
    }

    pub fn clear(&self) {
        for cluster in self.storage.clusters.iter() {
            for e in &cluster.slots {
                e.key.store(0, Ordering::Relaxed);
                e.data.store(0, Ordering::Relaxed);
            }
        }
        self.storage.age.store(0, Ordering::Relaxed);
    }

    #[inline(always)]
    pub fn new_search(&self) {
        self.storage.age.fetch_add(1, Ordering::Relaxed);
    }

    #[inline(always)]
    pub fn probe(&self, hash: u64, ply: usize) -> Option<TTProbe> {
        let cluster = &self.storage.clusters[(hash as usize) & self.storage.mask];
        for e in &cluster.slots {
            let data = e.data.load(Ordering::Relaxed);
            let key = e.key.load(Ordering::Relaxed);
            if (key ^ data) != hash {
                continue;
            }
            let bound = match unpack_bound(data) {
                1 => Bound::Exact,
                2 => Bound::Lower,
                3 => Bound::Upper,
                _ => continue,
            };
            let raw_eval = unpack_eval(data);
            return Some(TTProbe {
                best_move: unpack_move(data),
                score: score_from_tt(unpack_score(data), ply),
                static_eval: if raw_eval == STATIC_EVAL_NONE {
                    None
                } else {
                    Some(raw_eval as i32)
                },
                depth: unpack_depth(data),
                bound,
                tt_pv: unpack_pv(data),
            });
        }
        None
    }

    #[allow(clippy::too_many_arguments)]
    #[inline(always)]
    pub fn store(
        &self,
        hash: u64,
        depth: i8,
        score: i32,
        static_eval: i16,
        bound: Bound,
        tt_pv: bool,
        best_move: Move,
        ply: usize,
    ) {
        let cluster = &self.storage.clusters[(hash as usize) & self.storage.mask];
        let cur_age = self.storage.age.load(Ordering::Relaxed) & AGE_MASK;

        let mut victim_idx = 0usize;
        let mut victim_score = i32::MAX;
        let mut victim_old_bound = 0u8;
        let mut victim_old_depth = 0i8;
        let mut victim_old_age = 0u8;

        for (i, e) in cluster.slots.iter().enumerate() {
            let old_data = e.data.load(Ordering::Relaxed);
            let old_key = e.key.load(Ordering::Relaxed);
            let old_bound = unpack_bound(old_data);

            // Same-position update takes priority to avoid duplicates inside a cluster.
            if old_bound != Bound::None as u8 && (old_key ^ old_data) == hash {
                let old_depth = unpack_depth(old_data);
                let old_age = unpack_age(old_data);
                let old_pv = unpack_pv(old_data);
                let keep_move = if best_move.is_none() {
                    unpack_move(old_data)
                } else {
                    best_move
                };
                let keep_eval = if static_eval == STATIC_EVAL_NONE {
                    unpack_eval(old_data)
                } else {
                    static_eval
                };
                let merged_pv = tt_pv || old_pv;
                let replace = (old_age != cur_age && depth > 0)
                    || depth >= old_depth
                    || (bound == Bound::Exact && depth.saturating_add(2) >= old_depth);
                if replace {
                    let new_data = pack_data(
                        keep_move,
                        score_to_tt(score, ply),
                        keep_eval,
                        depth,
                        bound as u8,
                        merged_pv,
                        cur_age,
                    );
                    e.data.store(new_data, Ordering::Relaxed);
                    e.key.store(hash ^ new_data, Ordering::Relaxed);
                } else if (best_move != Move::NONE && unpack_move(old_data).is_none())
                    || (static_eval != STATIC_EVAL_NONE && unpack_eval(old_data) == STATIC_EVAL_NONE)
                {
                    let new_data = pack_data(
                        keep_move,
                        unpack_score(old_data),
                        keep_eval,
                        old_depth,
                        old_bound,
                        merged_pv,
                        old_age,
                    );
                    e.data.store(new_data, Ordering::Relaxed);
                    e.key.store(hash ^ new_data, Ordering::Relaxed);
                }
                return;
            }

            if old_bound == Bound::None as u8 {
                victim_idx = i;
                victim_old_bound = old_bound;
                victim_old_depth = -128;
                victim_old_age = unpack_age(old_data);
                break;
            }

            let old_depth = unpack_depth(old_data);
            let old_age = unpack_age(old_data);
            let age_dist = cur_age.wrapping_sub(old_age) & AGE_MASK;
            let s = (old_depth as i32) - (age_dist as i32) * 8 + if unpack_pv(old_data) { 4 } else { 0 };
            if s < victim_score {
                victim_score = s;
                victim_idx = i;
                victim_old_bound = old_bound;
                victim_old_depth = old_depth;
                victim_old_age = old_age;
            }
        }

        let victim_age_dist = cur_age.wrapping_sub(victim_old_age) & AGE_MASK;
        let replace = victim_old_bound == Bound::None as u8
            || victim_age_dist >= 2
            || (victim_old_age != cur_age && depth > 0)
            || depth >= victim_old_depth
            || (bound == Bound::Exact && depth.saturating_add(2) >= victim_old_depth);

        if replace {
            let e = &cluster.slots[victim_idx];
            let new_data = pack_data(
                best_move,
                score_to_tt(score, ply),
                static_eval,
                depth,
                bound as u8,
                tt_pv,
                cur_age,
            );
            e.data.store(new_data, Ordering::Relaxed);
            e.key.store(hash ^ new_data, Ordering::Relaxed);
        }
    }

    /// Standard UCI `hashfull` metric (permille of first 250 clusters = 1000 slots used by current age).
    pub fn hashfull(&self) -> u32 {
        let cur_age = self.storage.age.load(Ordering::Relaxed) & AGE_MASK;
        let sample_clusters = self.storage.clusters.len().min(250);
        let mut used = 0u32;
        for c in &self.storage.clusters[..sample_clusters] {
            for e in &c.slots {
                let d = e.data.load(Ordering::Relaxed);
                if unpack_bound(d) != Bound::None as u8 && unpack_age(d) == cur_age {
                    used += 1;
                }
            }
        }
        (used * 1000) / (sample_clusters * CLUSTER_SIZE) as u32
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::score::{mate_in, mated_in};

    #[test]
    fn tt_normalizes_mate_scores_and_preserves_eval_and_pv() {
        let tt = TranspositionTable::new(1);
        let key = 0xDEAD_BEEF_CAFE_BABEu64;
        let m = Move::new(
            vyuha_core::Square::from_coords(4, 1),
            vyuha_core::Square::from_coords(4, 3),
            vyuha_core::MoveFlag::DoublePawnPush,
        );
        tt.store(key, 6, mate_in(6), 145, Bound::Exact, true, m, 4);
        let p = tt.probe(key, 2).expect("hit");
        assert_eq!(p.score, mate_in(4));
        assert_eq!(p.best_move, m);
        assert_eq!(p.static_eval, Some(145));
        assert!(p.tt_pv);

        let key2 = 0x1234_5678_9ABC_DEF0u64;
        tt.store(key2, 6, mated_in(6), STATIC_EVAL_NONE, Bound::Exact, false, Move::NONE, 4);
        let p2 = tt.probe(key2, 2).expect("hit");
        assert_eq!(p2.score, mated_in(4));
        assert_eq!(p2.static_eval, None);
        assert!(!p2.tt_pv);
    }

    #[test]
    fn tt_cluster_holds_four_colliding_entries() {
        let tt = TranspositionTable::new(1);
        let stride = (tt.storage.mask + 1) as u64;
        for i in 0..4u64 {
            let k = 42u64 + i * stride;
            tt.store(k, (4 + i) as i8, (i as i32) * 10, (i as i16) * 5, Bound::Exact, false, Move::NONE, 0);
        }
        for i in 0..4u64 {
            let k = 42u64 + i * stride;
            let p = tt.probe(k, 0).expect("bucket should retain all 4 entries");
            assert_eq!(p.score, (i as i32) * 10);
            assert_eq!(p.static_eval, Some((i as i32) * 5));
        }
    }

    #[test]
    fn lockless_tt_handles_concurrent_rw() {
        let tt = TranspositionTable::new(1);
        std::thread::scope(|s| {
            for t in 0..4u64 {
                let tt_c = tt.clone();
                s.spawn(move || {
                    for i in 0..5_000u64 {
                        let k = (i.wrapping_mul(0x9E37_79B9_7F4A_7C15)) ^ t;
                        let score = (i as i32 % 500) - 250;
                        tt_c.store(k, (i % 16) as i8, score, (score / 2) as i16, Bound::Exact, (i & 3) == 0, Move::NONE, 0);
                        if let Some(p) = tt_c.probe(k, 0) {
                            assert!(p.score.abs() <= 32000);
                        }
                    }
                });
            }
        });
    }
}
