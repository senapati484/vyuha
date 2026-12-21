//! Desktop loopback HTTP OAuth callback server for Tauri v2.
//!
//! Avoids macOS/Windows/Linux custom URL-scheme registration flakiness and works
//! identically inside `tauri dev`, `.app`/`.dmg`, `.exe`, and `.AppImage`.
//! Android continues to use `tauri-plugin-deep-link` (`vyuha://auth`).

use serde::Serialize;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex,
};
use tauri::{AppHandle, State};

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoopbackStart {
    pub port: u16,
    pub callback_url: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoopbackTokens {
    pub id_token: String,
    pub access_token: Option<String>,
}

#[cfg(not(mobile))]
struct PendingAuth {
    listener: std::net::TcpListener,
    expected_state: String,
    cancel: Arc<AtomicBool>,
}

pub struct AuthState {
    #[cfg(not(mobile))]
    pending: Mutex<Option<PendingAuth>>,
    #[cfg(mobile)]
    _unused: Mutex<()>,
}

impl Default for AuthState {
    fn default() -> Self {
        Self {
            #[cfg(not(mobile))]
            pending: Mutex::new(None),
            #[cfg(mobile)]
            _unused: Mutex::new(()),
        }
    }
}

#[cfg(not(mobile))]
fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        match bytes[i] {
            b'+' => {
                out.push(b' ');
                i += 1;
            }
            b'%' if i + 2 < bytes.len() => {
                if let Ok(hex) = std::str::from_utf8(&bytes[i + 1..i + 3]) {
                    if let Ok(val) = u8::from_str_radix(hex, 16) {
                        out.push(val);
                        i += 3;
                        continue;
                    }
                }
                out.push(bytes[i]);
                i += 1;
            }
            b => {
                out.push(b);
                i += 1;
            }
        }
    }
    String::from_utf8_lossy(&out).into_owned()
}

#[cfg(not(mobile))]
fn parse_query(query: &str) -> Vec<(String, String)> {
    query
        .split('&')
        .filter(|part| !part.is_empty())
        .map(|pair| {
            let mut it = pair.splitn(2, '=');
            let k = percent_decode(it.next().unwrap_or(""));
            let v = percent_decode(it.next().unwrap_or(""));
            (k, v)
        })
        .collect()
}

#[cfg(not(mobile))]
fn html_escape(input: &str) -> String {
    input
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&#39;")
}

#[cfg(not(mobile))]
fn response_page(ok: bool, title: &str, message: &str) -> String {
    let accent = if ok { "#10b981" } else { "#f43f5e" };
    let accent_soft = if ok {
        "rgba(16,185,129,0.14)"
    } else {
        "rgba(244,63,94,0.14)"
    };
    let icon = if ok {
        r#"<path d="M20 6L9 17l-5-5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>"#
    } else {
        r#"<path d="M18 6L6 18M6 6l12 12" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>"#
    };
    let auto_close = if ok {
        "<script>setTimeout(function(){window.close();},1400);</script>"
    } else {
        ""
    };
    format!(
        r##"<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>Vyuha — {title}</title>
<style>
*,*::before,*::after{{box-sizing:border-box}}
:root{{color-scheme:dark}}
body{{
  margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;
  background:
    radial-gradient(680px 380px at 50% 18%, rgba(16,185,129,0.12), transparent 72%),
    #090d14;
  color:#f1f5f9;
  font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;
}}
.card{{
  width:100%;max-width:400px;border-radius:20px;padding:34px 28px;text-align:center;
  background:#101724;border:1px solid rgba(255,255,255,0.10);
  box-shadow:0 28px 70px -24px rgba(0,0,0,0.82);
}}
.badge{{
  width:52px;height:52px;margin:0 auto 18px;border-radius:14px;
  display:grid;place-items:center;background:{accent_soft};color:{accent};
  border:1px solid {accent};
}}
.brand{{display:flex;align-items:center;justify-content:center;gap:8px;margin-bottom:20px;color:#cbd5e1;font-weight:700;font-size:15px;letter-spacing:-0.02em}}
h1{{margin:0 0 8px;font-size:21px;font-weight:700;letter-spacing:-0.025em;color:#f8fafc}}
p{{margin:0;font-size:13.5px;line-height:1.55;color:#94a3b8}}
</style>
</head>
<body>
<main class="card">
  <div class="brand">
    <svg width="22" height="22" viewBox="0 0 100 100" aria-hidden="true">
      <path d="M21 84h58l-4-11.5H25L21 84z" fill="#f2ebdc" stroke="#0b131d" stroke-width="4" stroke-linejoin="round"/>
      <path d="M31 72.5c0-13.5 5-22.5 10.5-29l-7.5 3.2c-5 2-11-1-12-6.2l13.2-13c2.4-6 7.2-11 13.5-12.5l1.2-6.5 8.5 6.2c11.8 4 17.6 17.5 17.6 34.5 0 9.8-3 17.8-7 23.3H31z" fill="#f2ebdc" stroke="#0b131d" stroke-width="4" stroke-linejoin="round"/>
      <circle cx="43.5" cy="29.5" r="3" fill="#10b981"/>
    </svg>
    <span>Vyuha</span>
  </div>
  <div class="badge" aria-hidden="true">
    <svg width="24" height="24" viewBox="0 0 24 24">{icon}</svg>
  </div>
  <h1>{title}</h1>
  <p>{message}</p>
</main>
{auto_close}
</body>
</html>"##,
        title = html_escape(title),
        message = html_escape(message),
        accent = accent,
        accent_soft = accent_soft,
        icon = icon,
        auto_close = auto_close,
    )
}

#[cfg(not(mobile))]
fn write_http_response(stream: &mut std::net::TcpStream, status: &str, content_type: &str, body: &str) {
    use std::io::Write;
    let resp = format!(
        "HTTP/1.1 {status}\r\nContent-Type: {content_type}\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    let _ = stream.write_all(resp.as_bytes());
    let _ = stream.flush();
}

#[cfg(not(mobile))]
fn focus_main_window(app: &AppHandle) {
    use tauri::Manager;
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
    }
}

#[derive(Debug, Serialize, serde::Deserialize)]
pub struct SavedSessionEntry {
    pub key: String,
    pub value: String,
}

fn is_allowed_session_key(key: &str) -> bool {
    key.starts_with("firebase:authUser:") || key == "vyuha_cached_profile_v1"
}

fn session_file_path(app: &AppHandle) -> Result<std::path::PathBuf, String> {
    use tauri::Manager;
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to locate app data dir: {e}"))?;
    std::fs::create_dir_all(&dir).map_err(|e| format!("Failed to create app data dir: {e}"))?;
    Ok(dir.join("auth-session.json"))
}

fn write_session_map(
    path: &std::path::Path,
    map: &std::collections::BTreeMap<String, String>,
) -> Result<(), String> {
    let data = serde_json::to_vec(map).map_err(|e| format!("Failed to serialize session: {e}"))?;
    let tmp = path.with_extension("json.tmp");
    std::fs::write(&tmp, &data).map_err(|e| format!("Failed to write session file: {e}"))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(&tmp, std::fs::Permissions::from_mode(0o600));
    }
    std::fs::rename(&tmp, path).map_err(|e| format!("Failed to persist session file: {e}"))?;
    Ok(())
}

fn read_session_map(path: &std::path::Path) -> std::collections::BTreeMap<String, String> {
    let Ok(bytes) = std::fs::read(path) else {
        return std::collections::BTreeMap::new();
    };
    serde_json::from_slice(&bytes).unwrap_or_default()
}

#[tauri::command]
pub fn auth_save_session(app: AppHandle, key: String, value: String) -> Result<(), String> {
    if !is_allowed_session_key(&key) {
        return Err("Unsupported session key.".to_string());
    }
    if value.len() > 64 * 1024 {
        return Err("Session value exceeds size limit.".to_string());
    }
    let path = session_file_path(&app)?;
    let mut map = read_session_map(&path);
    map.insert(key, value);
    write_session_map(&path, &map)
}

#[tauri::command]
pub fn auth_load_session(app: AppHandle) -> Result<Vec<SavedSessionEntry>, String> {
    let path = session_file_path(&app)?;
    let map = read_session_map(&path);
    Ok(map
        .into_iter()
        .filter(|(k, _)| is_allowed_session_key(k))
        .map(|(key, value)| SavedSessionEntry { key, value })
        .collect())
}

#[tauri::command]
pub fn auth_clear_session(app: AppHandle) -> Result<(), String> {
    let path = session_file_path(&app)?;
    if path.exists() {
        std::fs::remove_file(&path).map_err(|e| format!("Failed to clear session file: {e}"))?;
    }
    Ok(())
}

#[tauri::command]
pub fn auth_start_loopback(
    state: State<'_, AuthState>,
    expected_state: String,
) -> Result<LoopbackStart, String> {
    #[cfg(mobile)]
    {
        let _ = (state, expected_state);
        return Err("Loopback OAuth is only available on desktop.".to_string());
    }
    #[cfg(not(mobile))]
    {
        if expected_state.len() < 16 {
            return Err("Invalid OAuth state.".to_string());
        }
        let listener = std::net::TcpListener::bind("127.0.0.1:0")
            .map_err(|e| format!("Failed to start local sign-in listener: {e}"))?;
        listener
            .set_nonblocking(true)
            .map_err(|e| format!("Failed to configure sign-in listener: {e}"))?;
        let port = listener
            .local_addr()
            .map_err(|e| format!("Failed to inspect local sign-in port: {e}"))?
            .port();

        let mut slot = state.pending.lock().map_err(|_| "Auth state lock poisoned")?;
        if let Some(prev) = slot.take() {
            prev.cancel.store(true, Ordering::SeqCst);
        }
        *slot = Some(PendingAuth {
            listener,
            expected_state,
            cancel: Arc::new(AtomicBool::new(false)),
        });

        Ok(LoopbackStart {
            port,
            callback_url: format!("http://127.0.0.1:{port}/callback"),
        })
    }
}

#[tauri::command]
pub fn auth_cancel_loopback(state: State<'_, AuthState>) -> Result<(), String> {
    #[cfg(not(mobile))]
    {
        let mut slot = state.pending.lock().map_err(|_| "Auth state lock poisoned")?;
        if let Some(prev) = slot.take() {
            prev.cancel.store(true, Ordering::SeqCst);
        }
    }
    let _ = state;
    Ok(())
}

#[tauri::command]
pub async fn auth_wait_loopback(
    app: AppHandle,
    state: State<'_, AuthState>,
) -> Result<LoopbackTokens, String> {
    #[cfg(mobile)]
    {
        let _ = (app, state);
        return Err("Loopback OAuth is only available on desktop.".to_string());
    }
    #[cfg(not(mobile))]
    {
        let pending = {
            let mut slot = state.pending.lock().map_err(|_| "Auth state lock poisoned")?;
            slot.take()
                .ok_or_else(|| "No active sign-in session. Please try again.".to_string())?
        };

        tauri::async_runtime::spawn_blocking(move || {
            use std::io::Read;
            use std::time::{Duration, Instant};

            let deadline = Instant::now() + Duration::from_secs(180);
            let mut buf = vec![0u8; 32768];

            loop {
                if pending.cancel.load(Ordering::SeqCst) {
                    return Err("Sign-in cancelled.".to_string());
                }
                if Instant::now() >= deadline {
                    return Err("Google sign-in timed out. Please try again.".to_string());
                }

                match pending.listener.accept() {
                    Ok((mut stream, _addr)) => {
                        let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
                        let _ = stream.set_write_timeout(Some(Duration::from_secs(5)));
                        let _ = stream.set_nonblocking(false);

                        let mut total = 0usize;
                        while total < buf.len() {
                            match stream.read(&mut buf[total..]) {
                                Ok(0) => break,
                                Ok(n) => {
                                    total += n;
                                    if buf[..total].windows(4).any(|w| w == b"\r\n\r\n") {
                                        break;
                                    }
                                }
                                Err(e)
                                    if e.kind() == std::io::ErrorKind::WouldBlock
                                        || e.kind() == std::io::ErrorKind::TimedOut =>
                                {
                                    break;
                                }
                                Err(_) => break,
                            }
                        }

                        let req = String::from_utf8_lossy(&buf[..total]);
                        let request_line = req.lines().next().unwrap_or("");
                        let path_and_query = request_line.split_whitespace().nth(1).unwrap_or("");

                        // Ignore favicon or stray browser probes while keeping listener open.
                        if !path_and_query.starts_with("/callback") {
                            write_http_response(&mut stream, "204 No Content", "text/plain", "");
                            continue;
                        }

                        let query = path_and_query.split_once('?').map(|(_, q)| q).unwrap_or("");
                        let params = parse_query(query);
                        let get_param = |key: &str| {
                            params
                                .iter()
                                .find(|(k, _)| k == key)
                                .map(|(_, v)| v.clone())
                                .unwrap_or_default()
                        };

                        let received_state = get_param("state");
                        if received_state != pending.expected_state {
                            let body = response_page(
                                false,
                                "Sign-in blocked",
                                "Security check failed (state mismatch). Please restart sign-in from Vyuha.",
                            );
                            write_http_response(&mut stream, "400 Bad Request", "text/html; charset=utf-8", &body);
                            focus_main_window(&app);
                            return Err("Sign-in security state mismatch. Please retry.".to_string());
                        }

                        let err_msg = get_param("error");
                        if !err_msg.is_empty() {
                            let body = response_page(false, "Sign-in failed", &err_msg);
                            write_http_response(&mut stream, "400 Bad Request", "text/html; charset=utf-8", &body);
                            focus_main_window(&app);
                            return Err(err_msg);
                        }

                        let id_token = get_param("idToken");
                        if id_token.is_empty() {
                            let body = response_page(
                                false,
                                "Missing credentials",
                                "Google did not return a valid ID token. Please try again from Vyuha.",
                            );
                            write_http_response(&mut stream, "400 Bad Request", "text/html; charset=utf-8", &body);
                            focus_main_window(&app);
                            return Err("No Google ID token returned from browser sign-in.".to_string());
                        }

                        let access_token_raw = get_param("accessToken");
                        let access_token = if access_token_raw.is_empty() {
                            None
                        } else {
                            Some(access_token_raw)
                        };

                        let body = response_page(
                            true,
                            "You're signed in",
                            "Returning to Vyuha now. You can close this browser tab.",
                        );
                        write_http_response(&mut stream, "200 OK", "text/html; charset=utf-8", &body);
                        focus_main_window(&app);

                        return Ok(LoopbackTokens {
                            id_token,
                            access_token,
                        });
                    }
                    Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                        std::thread::sleep(Duration::from_millis(50));
                    }
                    Err(e) => {
                        return Err(format!("Local sign-in listener error: {e}"));
                    }
                }
            }
        })
        .await
        .map_err(|e| format!("Sign-in task failed: {e}"))?
    }
}
