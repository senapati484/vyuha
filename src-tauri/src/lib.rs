mod auth;
mod engine;

use tauri::Manager;

#[tauri::command]
fn app_set_theme(app: tauri::AppHandle, dark: bool) -> Result<(), String> {
    #[cfg(desktop)]
    {
        if let Some(win) = app.get_webview_window("main") {
            let theme = if dark {
                tauri::Theme::Dark
            } else {
                tauri::Theme::Light
            };
            let _ = win.set_theme(Some(theme));
            let bg = if dark {
                tauri::window::Color(9, 13, 20, 255)
            } else {
                tauri::window::Color(232, 228, 218, 255)
            };
            let _ = win.set_background_color(Some(bg));
        }
    }
    let _ = (app, dark);
    Ok(())
}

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
            app_set_theme,
            engine::engine_init,
            engine::engine_new_game,
            engine::engine_set_position,
            engine::engine_stop,
            engine::engine_explain,
            engine::engine_go,
            auth::auth_start_loopback,
            auth::auth_wait_loopback,
            auth::auth_cancel_loopback,
            auth::auth_save_session,
            auth::auth_load_session,
            auth::auth_clear_session,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Vyuha");
}
