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
	cd $(ENGINE_DIR) && cargo run --release --bin vyuha -- bench 8

wasm:
	cd $(ENGINE_DIR)/crates/vyuha-wasm && RUSTFLAGS="-C target-feature=+simd128" wasm-pack build --target web --release --out-dir ../../../web/public/wasm && rm -f ../../../web/public/wasm/.gitignore

web:
	cd $(WEB_DIR) && npm run dev

web-build:
	cd $(WEB_DIR) && npm run build

check: test
	cd $(WEB_DIR) && npm run lint

clean:
	cd $(ENGINE_DIR) && cargo clean
	rm -rf $(WEB_DIR)/.next $(WEB_DIR)/out
