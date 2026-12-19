.PHONY: test test-release build perft bench wasm web web-build check clean

ENGINE_DIR := engine
WEB_DIR := web

test:
	cd $(ENGINE_DIR) && cargo test --workspace

test-release:
	cd $(ENGINE_DIR) && cargo test --workspace --release

build:
	cd $(ENGINE_DIR) && cargo build --release --bin vyuha

perft:
	cd $(ENGINE_DIR) && cargo test -p vyuha-core --release perft -- --nocapture

bench:
	@echo "Bench runner will be wired in Phase 2 (vyuha-uci / vyuha-search)."

wasm:
	@echo "WASM build will be wired in Phase 5 (wasm-pack --target web --release)."

web:
	cd $(WEB_DIR) && npm run dev

web-build:
	cd $(WEB_DIR) && npm run build

check: test
	cd $(WEB_DIR) && npm run lint

clean:
	cd $(ENGINE_DIR) && cargo clean
	rm -rf $(WEB_DIR)/.next $(WEB_DIR)/out
