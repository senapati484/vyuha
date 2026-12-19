fn main() {
    let args: Vec<String> = std::env::args().collect();
    if args.get(1).map(|s| s.as_str()) == Some("bench") {
        let depth: u8 = args.get(2).and_then(|s| s.parse().ok()).unwrap_or(4);
        let res = vyuha_search::run_bench(depth);
        println!(
            "bench depth={} nodes={} time={}ms nps={}",
            res.depth, res.total_nodes, res.elapsed_ms, res.nps
        );
        return;
    }
    println!(
        "{} — Phase 2 search in progress (run `vyuha bench [depth]`)",
        vyuha_uci::id_line()
    );
}
