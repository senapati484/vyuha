mod auth;
mod engine;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_deep_link::init())
        .setup(|app| {
            let engine_state = engine::EngineState::spawn(app.handle().clone());
            app.manage(engine_state);
            app.manage(auth::AuthState::default());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            engine::engine_init,
            engine::engine_new_game,
            engine::engine_set_position,
            engine::engine_stop,
            engine::engine_explain,
            engine::engine_go,
            auth::auth_start_loopback,
            auth::auth_wait_loopback,
            auth::auth_cancel_loopback,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Vyuha");
}
