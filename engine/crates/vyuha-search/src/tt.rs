//! Lockless power-of-2 transposition table using Robert Hyatt's XOR-key trick
//! for zero-`unsafe`, race-free Lazy SMP multi-threaded sharing.

use std::sync::atomic::{AtomicU64, AtomicU8, Ordering};
use std::sync::Arc;

use vyuha_core::Move;

use crate::score::{score_from_tt, score_to_tt};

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
    pub depth: i8,
    pub bound: Bound,
}

/// 16-byte lockless slot: `key` stores `hash ^ data`, eliminating torn reads.
#[repr(C)]
struct AtomicTTEntry {
    key: AtomicU64,
    data: AtomicU64,
}

struct TTStorage {
    entries: Box<[AtomicTTEntry]>,
    mask: usize,
    age: AtomicU8,
}

#[derive(Clone)]
pub struct TranspositionTable {
    storage: Arc<TTStorage>,
}

#[inline(always)]
fn pack_data(best_move: Move, score: i16, depth: i8, bound: u8, age: u8) -> u64 {
    (best_move.0 as u64)
        | (((score as u16) as u64) << 16)
        | (((depth as u8) as u64) << 32)
        | ((bound as u64) << 40)
        | ((age as u64) << 48)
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
fn unpack_depth(data: u64) -> i8 {
    ((data >> 32) as u8) as i8
}

#[inline(always)]
fn unpack_bound(data: u64) -> u8 {
    ((data >> 40) & 0xFF) as u8
}

#[inline(always)]
fn unpack_age(data: u64) -> u8 {
    ((data >> 48) & 0xFF) as u8
}

impl TranspositionTable {
    pub fn new(mb: usize) -> Self {
        let clamped_mb = mb.clamp(1, 2048);
        let entry_size = core::mem::size_of::<AtomicTTEntry>();
        let raw_count = (clamped_mb * 1024 * 1024) / entry_size;
        let len = (raw_count.next_power_of_two() / 2).max(1024);

        let mut vec = Vec::with_capacity(len);
        for _ in 0..len {
            vec.push(AtomicTTEntry {
                key: AtomicU64::new(0),
                data: AtomicU64::new(0),
            });
        }

        Self {
            storage: Arc::new(TTStorage {
                entries: vec.into_boxed_slice(),
                mask: len - 1,
                age: AtomicU8::new(0),
            }),
        }
    }

    pub fn resize(&mut self, mb: usize) {
        *self = Self::new(mb);
    }

    pub fn clear(&self) {
        for e in self.storage.entries.iter() {
            e.key.store(0, Ordering::Relaxed);
            e.data.store(0, Ordering::Relaxed);
        }
        self.storage.age.store(0, Ordering::Relaxed);
    }

    #[inline(always)]
    pub fn new_search(&self) {
        self.storage.age.fetch_add(1, Ordering::Relaxed);
    }

    #[inline(always)]
    pub fn probe(&self, hash: u64, ply: usize) -> Option<TTProbe> {
        let e = &self.storage.entries[(hash as usize) & self.storage.mask];
        let data = e.data.load(Ordering::Relaxed);
        let key = e.key.load(Ordering::Relaxed);
        if (key ^ data) != hash {
            return None;
        }
        let bound = match unpack_bound(data) {
            1 => Bound::Exact,
            2 => Bound::Lower,
            3 => Bound::Upper,
            _ => return None,
        };
        Some(TTProbe {
            best_move: unpack_move(data),
            score: score_from_tt(unpack_score(data), ply),
            depth: unpack_depth(data),
            bound,
        })
    }

    #[inline(always)]
    pub fn store(&self, hash: u64, depth: i8, score: i32, bound: Bound, best_move: Move, ply: usize) {
        let e = &self.storage.entries[(hash as usize) & self.storage.mask];
        let cur_age = self.storage.age.load(Ordering::Relaxed);
        let old_data = e.data.load(Ordering::Relaxed);
        let old_key = e.key.load(Ordering::Relaxed);
        let same_pos = (old_key ^ old_data) == hash;
        let old_bound = unpack_bound(old_data);
        let old_depth = unpack_depth(old_data);
        let old_age = unpack_age(old_data);

        let replace = old_bound == Bound::None as u8
            || same_pos
            || old_age != cur_age
            || depth >= old_depth
            || bound == Bound::Exact;

        if replace {
            let keep_move = if best_move.is_none() && same_pos {
                unpack_move(old_data)
            } else {
                best_move
            };
            let new_data = pack_data(
                keep_move,
                score_to_tt(score, ply),
                depth,
                bound as u8,
                cur_age,
            );
            e.data.store(new_data, Ordering::Relaxed);
            e.key.store(hash ^ new_data, Ordering::Relaxed);
        }
    }

    /// Standard UCI `hashfull` metric (permille of first 1000 slots used by current age).
    pub fn hashfull(&self) -> u32 {
        let cur_age = self.storage.age.load(Ordering::Relaxed);
        let sample = self.storage.entries.len().min(1000);
        let used = self.storage.entries[..sample]
            .iter()
            .filter(|e| {
                let d = e.data.load(Ordering::Relaxed);
                unpack_bound(d) != Bound::None as u8 && unpack_age(d) == cur_age
            })
            .count();
        (used as u32 * 1000) / sample as u32
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::score::{mate_in, mated_in};

    #[test]
    fn tt_normalizes_mate_scores_across_plies() {
        let tt = TranspositionTable::new(1);
        let key = 0xDEAD_BEEF_CAFE_BABEu64;
        let m = Move::new(
            vyuha_core::Square::from_coords(4, 1),
            vyuha_core::Square::from_coords(4, 3),
            vyuha_core::MoveFlag::DoublePawnPush,
        );
        tt.store(key, 6, mate_in(6), Bound::Exact, m, 4);
        let p = tt.probe(key, 2).expect("hit");
        assert_eq!(p.score, mate_in(4));
        assert_eq!(p.best_move, m);

        let key2 = 0x1234_5678_9ABC_DEF0u64;
        tt.store(key2, 6, mated_in(6), Bound::Exact, Move::NONE, 4);
        let p2 = tt.probe(key2, 2).expect("hit");
        assert_eq!(p2.score, mated_in(4));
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
                        tt_c.store(k, (i % 16) as i8, score, Bound::Exact, Move::NONE, 0);
                        if let Some(p) = tt_c.probe(k, 0) {
                            assert!(p.score.abs() <= 32000);
                        }
                    }
                });
            }
        });
    }
}
