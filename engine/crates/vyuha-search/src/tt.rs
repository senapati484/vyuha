//! Power-of-2 transposition table with depth-preferred + generation replacement.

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

#[derive(Copy, Clone, Debug, Default)]
#[repr(C)]
pub struct TTEntry {
    pub key: u64,        // 8 bytes (full 64-bit Zobrist hash)
    pub best_move: Move, // 2 bytes
    pub score: i16,      // 2 bytes
    pub depth: i8,       // 1 byte
    pub bound: u8,       // 1 byte (Bound as u8)
    pub age: u8,         // 1 byte (search generation)
    pub _pad: u8,        // 1 byte -> 16 bytes total
}

#[derive(Copy, Clone, Debug)]
pub struct TTProbe {
    pub best_move: Move,
    pub score: i32,
    pub depth: i8,
    pub bound: Bound,
}

pub struct TranspositionTable {
    entries: Vec<TTEntry>,
    mask: usize,
    age: u8,
}

impl TranspositionTable {
    pub fn new(mb: usize) -> Self {
        let clamped_mb = mb.clamp(1, 2048);
        let entry_size = core::mem::size_of::<TTEntry>();
        let raw_count = (clamped_mb * 1024 * 1024) / entry_size;
        let len = raw_count.next_power_of_two() / 2;
        let len = len.max(1024);
        Self {
            entries: vec![TTEntry::default(); len],
            mask: len - 1,
            age: 0,
        }
    }

    pub fn resize(&mut self, mb: usize) {
        *self = Self::new(mb);
    }

    pub fn clear(&mut self) {
        self.entries.fill(TTEntry::default());
        self.age = 0;
    }

    #[inline(always)]
    pub fn new_search(&mut self) {
        self.age = self.age.wrapping_add(1);
    }

    #[inline(always)]
    pub fn probe(&self, key: u64, ply: usize) -> Option<TTProbe> {
        let e = &self.entries[(key as usize) & self.mask];
        if e.key == key && e.bound != Bound::None as u8 {
            let bound = match e.bound {
                1 => Bound::Exact,
                2 => Bound::Lower,
                3 => Bound::Upper,
                _ => Bound::None,
            };
            return Some(TTProbe {
                best_move: e.best_move,
                score: score_from_tt(e.score, ply),
                depth: e.depth,
                bound,
            });
        }
        None
    }

    #[inline(always)]
    pub fn store(&mut self, key: u64, depth: i8, score: i32, bound: Bound, best_move: Move, ply: usize) {
        let idx = (key as usize) & self.mask;
        let e = &mut self.entries[idx];
        let replace = e.bound == Bound::None as u8
            || e.key == key
            || e.age != self.age
            || depth >= e.depth
            || bound == Bound::Exact;
        if replace {
            let keep_move = if best_move.is_none() && e.key == key {
                e.best_move
            } else {
                best_move
            };
            *e = TTEntry {
                key,
                best_move: keep_move,
                score: score_to_tt(score, ply),
                depth,
                bound: bound as u8,
                age: self.age,
                _pad: 0,
            };
        }
    }

    /// Standard UCI `hashfull` metric (permille of first 1000 slots used by current age).
    pub fn hashfull(&self) -> u32 {
        let sample = self.entries.len().min(1000);
        let used = self.entries[..sample]
            .iter()
            .filter(|e| e.bound != Bound::None as u8 && e.age == self.age)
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
        let mut tt = TranspositionTable::new(1);
        let key = 0xDEAD_BEEF_CAFE_BABEu64;
        let m = Move::new(
            vyuha_core::Square::from_coords(4, 1),
            vyuha_core::Square::from_coords(4, 3),
            vyuha_core::MoveFlag::DoublePawnPush,
        );
        // Stored at ply 4 as mate_in(6) -> distance to mate = 2 plies.
        tt.store(key, 6, mate_in(6), Bound::Exact, m, 4);
        // Probed at ply 2 -> must return mate_in(4) (distance = 2 plies).
        let p = tt.probe(key, 2).expect("hit");
        assert_eq!(p.score, mate_in(4));
        assert_eq!(p.best_move, m);

        // Negative mate score check.
        let key2 = 0x1234_5678_9ABC_DEF0u64;
        tt.store(key2, 6, mated_in(6), Bound::Exact, Move::NONE, 4);
        let p2 = tt.probe(key2, 2).expect("hit");
        assert_eq!(p2.score, mated_in(4));
    }
}
