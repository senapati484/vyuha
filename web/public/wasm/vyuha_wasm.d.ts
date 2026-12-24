/* tslint:disable */
/* eslint-disable */

export class VyuhaEngine {
    free(): void;
    [Symbol.dispose](): void;
    clear_search(): void;
    /**
     * Exposes Phase 3 tapered HCE breakdown as JSON (White minus Black, centipawns).
     */
    eval_breakdown_json(): string;
    /**
     * Generates a verified ReasoningTrace JSON (`"Why this move?"`) for `move_uci`.
     */
    explain_move(fen: string, moves_json: string, move_uci: string, depth: number): string;
    fen(): string;
    /**
     * Returns one of: `"playing"`, `"checkmate"`, `"stalemate"`, `"draw_50"`, `"draw_rep"`, `"draw_material"`.
     */
    game_status(): string;
    in_check(): boolean;
    /**
     * Returns JSON describing the canonical `StrengthKnobs` for a given `elo` (`100..=3200`).
     */
    knobs_for_elo_json(elo: number): string;
    /**
     * Sorted JSON array of all strictly legal UCI moves from the current position.
     */
    legal_moves_json(): string;
    constructor(hash_mb: number);
    new_game(): void;
    /**
     * Runs the canonical calibrated `100..=3000+` Elo strength curve directly.
     */
    search_by_elo(elo: number, seed: bigint): string;
    /**
     * Runs a strength-limited move selection using MultiPV + blind-spot model + human mixture sampling.
     */
    search_limited(max_depth: number, max_nodes: bigint, noise_cp: number, multipv: number, temp_cp: number, seed: bigint, mistake_elo: number): string;
    /**
     * Runs a single search slice up to `depth` and optional `max_nodes` (`0` = unlimited).
     * Returns JSON with `bestMove`, `score`, `mate`, `depth`, `seldepth`, `nodes`, `hashfull`, `pv`.
     */
    search_step(depth: number, max_nodes: bigint): string;
    /**
     * Sets board to `fen` (or `"startpos"`) and replays `moves_json` (JSON array of UCI strings)
     * so repetition history matches the UI exactly.
     */
    set_position(fen: string, moves_json: string): void;
    side_to_move(): string;
    /**
     * Returns top `count` legal root candidates (sorted best-first, mover POV) as JSON.
     */
    top_candidates_json(depth: number, max_nodes_per_move: bigint, count: number): string;
}

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_vyuhaengine_free: (a: number, b: number) => void;
    readonly vyuhaengine_clear_search: (a: number) => void;
    readonly vyuhaengine_eval_breakdown_json: (a: number) => [number, number];
    readonly vyuhaengine_explain_move: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number) => [number, number, number, number];
    readonly vyuhaengine_fen: (a: number) => [number, number];
    readonly vyuhaengine_game_status: (a: number) => [number, number];
    readonly vyuhaengine_in_check: (a: number) => number;
    readonly vyuhaengine_knobs_for_elo_json: (a: number, b: number) => [number, number];
    readonly vyuhaengine_legal_moves_json: (a: number) => [number, number];
    readonly vyuhaengine_new: (a: number) => number;
    readonly vyuhaengine_new_game: (a: number) => void;
    readonly vyuhaengine_search_by_elo: (a: number, b: number, c: bigint) => [number, number];
    readonly vyuhaengine_search_limited: (a: number, b: number, c: bigint, d: number, e: number, f: number, g: bigint, h: number) => [number, number];
    readonly vyuhaengine_search_step: (a: number, b: number, c: bigint) => [number, number];
    readonly vyuhaengine_set_position: (a: number, b: number, c: number, d: number, e: number) => [number, number];
    readonly vyuhaengine_side_to_move: (a: number) => [number, number];
    readonly vyuhaengine_top_candidates_json: (a: number, b: number, c: bigint, d: number) => [number, number];
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __externref_table_dealloc: (a: number) => void;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
