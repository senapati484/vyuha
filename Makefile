.PHONY: test test-release build perft bench wasm web web-build check clean tauri-dev tauri-build tauri-android tauri-icons

ENGINE_DIR := engine
WEB_DIR := web
TAURI_BIN := web/node_modules/.bin/tauri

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

tauri-icons:
	$(TAURI_BIN) icon src-tauri/app-icon.png

tauri-dev:
	$(TAURI_BIN) dev

tauri-build:
	$(TAURI_BIN) build

tauri-android:
	NDK_HOME="$$ANDROID_HOME/ndk/27.1.12297006" JAVA_HOME="/opt/homebrew/opt/openjdk@21" $(TAURI_BIN) android build --apk

clean:
	cd $(ENGINE_DIR) && cargo clean
	rm -rf $(WEB_DIR)/.next $(WEB_DIR)/out
