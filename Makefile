.PHONY: test test-release clippy build perft bench wasm web web-build check clean tauri-dev tauri-build tauri-android tauri-icons dist-fetch

ENGINE_DIR := engine
WEB_DIR := web
TAURI_BIN := web/node_modules/.bin/tauri
VERSION := $(shell node -p "require('./src-tauri/tauri.conf.json').version")

test:
	cd $(ENGINE_DIR) && cargo test --workspace

test-release:
	cd $(ENGINE_DIR) && cargo test --workspace --release

clippy:
	cd $(ENGINE_DIR) && cargo clippy --workspace --all-targets -- -D warnings
	cd src-tauri && cargo clippy --locked -- -D warnings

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

tauri-icons:
	$(TAURI_BIN) icon src-tauri/app-icon.png

tauri-dev:
	$(TAURI_BIN) dev

tauri-build:
	$(TAURI_BIN) build

tauri-android:
	NDK_HOME="$$ANDROID_HOME/ndk/27.1.12297006" JAVA_HOME="/opt/homebrew/opt/openjdk@21" $(TAURI_BIN) android build --apk

dist-fetch:
	@test -n "$(RUN_ID)" || (echo "Usage: make dist-fetch RUN_ID=<github-actions-run-id>"; exit 1)
	rm -rf distribution/v$(VERSION) && mkdir -p distribution/v$(VERSION)/_raw
	gh run download $(RUN_ID) -D distribution/v$(VERSION)/_raw
	find distribution/v$(VERSION)/_raw -type f -exec mv -v {} distribution/v$(VERSION)/ \;
	rm -rf distribution/v$(VERSION)/_raw
	cd distribution/v$(VERSION) && shasum -a 256 * > SHA256SUMS.txt && ls -lh

clean:
	cd $(ENGINE_DIR) && cargo clean
	rm -rf $(WEB_DIR)/.next $(WEB_DIR)/out
