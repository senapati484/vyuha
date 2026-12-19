fn main() {
    let args: Vec<String> = std::env::args().collect();
    match args.get(1).map(|s| s.as_str()) {
        Some("bench") => {
            let depth: u8 = args.get(2).and_then(|s| s.parse().ok()).unwrap_or(8);
            let res = vyuha_search::run_bench(depth);
            println!(
                "bench depth={} nodes={} time={}ms nps={}",
                res.depth, res.total_nodes, res.elapsed_ms, res.nps
            );
        }
        Some("datagen") => {
            let mut cfg = vyuha_uci::DatagenConfig::default();
            let mut i = 2;
            while i < args.len() {
                match args[i].as_str() {
                    "--out" => if let Some(v) = args.get(i + 1) { cfg.out_path = v.clone(); i += 1; },
                    "--positions" => if let Some(v) = args.get(i + 1).and_then(|s| s.parse().ok()) { cfg.target_positions = v; i += 1; },
                    "--threads" => if let Some(v) = args.get(i + 1).and_then(|s| s.parse().ok()) { cfg.threads = v; i += 1; },
                    "--nodes" => if let Some(v) = args.get(i + 1).and_then(|s| s.parse().ok()) { cfg.nodes_per_move = v; i += 1; },
                    "--random-plies" => if let Some(v) = args.get(i + 1).and_then(|s| s.parse().ok()) { cfg.random_plies = v; i += 1; },
                    "--seed" => if let Some(v) = args.get(i + 1).and_then(|s| s.parse().ok()) { cfg.seed = v; i += 1; },
                    other => {
                        eprintln!("Unknown datagen flag: {other}");
                        std::process::exit(1);
                    }
                }
                i += 1;
            }
            if let Err(err) = vyuha_uci::run_datagen(&cfg) {
                eprintln!("datagen error: {err}");
                std::process::exit(1);
            }
        }
        _ => vyuha_uci::run_uci_loop(),
    }
}
