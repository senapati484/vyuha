//! Search time manager supporting movetime, increment clocks, movestogo, and Move Overhead.
//! Includes a zero-dependency `wasm32` clock shim so single-threaded browser builds never panic.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

#[cfg(not(target_arch = "wasm32"))]
use std::time::Instant;

use crate::search::SearchLimits;

pub const MAX_PLY: usize = 128;

#[cfg(not(target_arch = "wasm32"))]
#[derive(Clone, Debug)]
struct Clock(Instant);

#[cfg(not(target_arch = "wasm32"))]
impl Clock {
    fn now() -> Self {
        Self(Instant::now())
    }
    fn elapsed_ms(&self) -> u64 {
        self.0.elapsed().as_millis() as u64
    }
}

#[cfg(target_arch = "wasm32")]
#[derive(Clone, Debug)]
struct Clock;

#[cfg(target_arch = "wasm32")]
impl Clock {
    fn now() -> Self {
        Self
    }
    fn elapsed_ms(&self) -> u64 {
        // Browser Web Worker controls wall-clock budgets via chunked depth/node slices.
        0
    }
}

#[derive(Clone, Debug)]
pub struct TimeManager {
    start: Clock,
    soft_limit_ms: Option<u64>,
    hard_limit_ms: Option<u64>,
    max_nodes: Option<u64>,
    stop_flag: Option<Arc<AtomicBool>>,
    pub aborted: bool,
}

impl TimeManager {
    pub fn new(limits: &SearchLimits, side_is_white: bool, stop_flag: Option<Arc<AtomicBool>>) -> Self {
        let overhead = limits.move_overhead_ms.clamp(0, 500);
        let (soft_limit_ms, hard_limit_ms) = if limits.infinite {
            (None, None)
        } else if let Some(mt) = limits.movetime_ms {
            let hard = mt.saturating_sub(overhead).max(1);
            (Some(hard), Some(hard))
        } else {
            let (time, inc) = if side_is_white {
                (limits.wtime_ms, limits.winc_ms.unwrap_or(0))
            } else {
                (limits.btime_ms, limits.binc_ms.unwrap_or(0))
            };
            if let Some(remaining) = time {
                let usable = remaining.saturating_sub(overhead).max(1);
                let mtg = limits.movestogo.unwrap_or(30).max(1);
                let base = usable / mtg + (inc * 3) / 4;
                let soft = base.min((usable * 4) / 5).max(1);
                let hard = (base * 2).min((usable * 3) / 4).max(soft);
                (Some(soft), Some(hard))
            } else {
                (None, None)
            }
        };

        Self {
            start: Clock::now(),
            soft_limit_ms,
            hard_limit_ms,
            max_nodes: limits.max_nodes,
            stop_flag,
            aborted: false,
        }
    }

    #[inline(always)]
    pub fn elapsed_ms(&self) -> u64 {
        self.start.elapsed_ms()
    }

    /// Returns `true` if a completed iteration should stop before starting the next depth.
    #[inline]
    pub fn should_stop_soft(&self, nodes: u64) -> bool {
        self.should_stop_soft_scaled(nodes, 1.0)
    }

    /// Stability- and score-drop-aware soft limit check, clamped safely inside `hard_limit_ms`.
    #[inline]
    pub fn should_stop_soft_scaled(&self, nodes: u64, scale: f64) -> bool {
        if let Some(flag) = &self.stop_flag {
            if flag.load(Ordering::Relaxed) {
                return true;
            }
        }
        if let Some(max_n) = self.max_nodes {
            if nodes >= max_n {
                return true;
            }
        }
        if let Some(soft) = self.soft_limit_ms {
            let mut scaled = ((soft as f64) * scale.clamp(0.45, 1.65)).max(1.0) as u64;
            if let Some(hard) = self.hard_limit_ms {
                scaled = scaled.min(hard);
            }
            if self.elapsed_ms() >= scaled {
                return true;
            }
        }
        false
    }

    /// Periodic hard-stop check inside search nodes.
    #[inline(always)]
    pub fn check_abort(&mut self, nodes: u64) -> bool {
        if self.aborted {
            return true;
        }
        if let Some(max_n) = self.max_nodes {
            if nodes >= max_n {
                self.aborted = true;
                return true;
            }
        }
        // Poll atomic flag & clock every 512 nodes to prevent flagging at ultra-bullet.
        if (nodes & 511) == 0 {
            if let Some(flag) = &self.stop_flag {
                if flag.load(Ordering::Relaxed) {
                    self.aborted = true;
                    return true;
                }
            }
            if let Some(hard) = self.hard_limit_ms {
                if self.elapsed_ms() >= hard {
                    self.aborted = true;
                    return true;
                }
            }
        }
        false
    }
}
