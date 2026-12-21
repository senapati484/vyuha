"use client";

export interface OAuthTokens {
  idToken: string;
  accessToken?: string;
}

export function isTauri(): boolean {
  if (typeof window === "undefined") return false;
  return "__TAURI_INTERNALS__" in window || "__TAURI__" in window;
}

export function isAndroidWebView(): boolean {
  if (typeof navigator === "undefined") return false;
  return /Android/i.test(navigator.userAgent);
}

export function isMacTauri(): boolean {
  if (typeof navigator === "undefined") return false;
  return isTauri() && /Mac/i.test(navigator.userAgent);
}

/**
 * Keeps the entire platform chrome (HTML root `.dark`, `color-scheme`, overscroll
 * canvas background, `<meta name="theme-color">`, and Tauri native window title bar /
 * traffic-light theme / background color) perfectly in sync with Vyuha's theme toggle.
 */
export function syncAppTheme(dark: boolean): void {
  if (typeof document === "undefined") return;
  const bg = dark ? "#090d14" : "#e8e4da";
  const root = document.documentElement;
  root.classList.toggle("dark", dark);
  root.style.colorScheme = dark ? "dark" : "light";
  root.style.backgroundColor = bg;
  if (document.body) {
    document.body.style.backgroundColor = bg;
  }

  let metas = document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');
  if (metas.length === 0) {
    const m = document.createElement("meta");
    m.name = "theme-color";
    document.head.appendChild(m);
    metas = document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');
  }
  metas.forEach((m) => {
    m.removeAttribute("media");
    m.content = bg;
  });

  if (isTauri() && !isAndroidWebView()) {
    void import("@tauri-apps/api/core")
      .then(({ invoke }) => invoke("app_set_theme", { dark }))
      .catch(() => {});
  }
}

export async function openExternalUrl(url: string): Promise<void> {
  if (isTauri()) {
    const { openUrl } = await import("@tauri-apps/plugin-opener");
    await openUrl(url);
    return;
  }
  window.open(url, "_blank", "noopener,noreferrer");
}

/**
 * Starts a local `127.0.0.1:<port>/callback` listener in Rust (desktop only).
 */
export async function startLoopbackAuth(expectedState: string): Promise<{
  port: number;
  callbackUrl: string;
}> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<{ port: number; callbackUrl: string }>("auth_start_loopback", {
    expectedState,
  });
}

export async function waitForLoopbackAuth(): Promise<OAuthTokens> {
  const { invoke } = await import("@tauri-apps/api/core");
  const res = await invoke<{ idToken: string; accessToken?: string | null }>(
    "auth_wait_loopback"
  );
  return {
    idToken: res.idToken,
    accessToken: res.accessToken ?? undefined,
  };
}

export async function cancelLoopbackAuth(): Promise<void> {
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("auth_cancel_loopback");
  } catch {
    // Ignore cleanup errors.
  }
}

export async function saveNativeSession(key: string, value: string): Promise<void> {
  if (!isTauri()) return;
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("auth_save_session", { key, value });
  } catch (err) {
    console.warn("[vyuha-auth] Failed to persist native session:", err);
  }
}

export async function loadNativeSession(): Promise<Array<{ key: string; value: string }>> {
  if (!isTauri()) return [];
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    return await invoke<Array<{ key: string; value: string }>>("auth_load_session");
  } catch {
    return [];
  }
}

export async function clearNativeSession(): Promise<void> {
  if (!isTauri()) return;
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("auth_clear_session");
  } catch {
    // Ignore cleanup errors.
  }
}

/**
 * Waits for a `vyuha://auth?idToken=...&state=...` (or `error=...`) callback via
 * Tauri v2's deep-link plugin (used on Android). Rejects on CSRF state mismatch,
 * OAuth error, or timeout.
 */
export function waitForDeepLinkAuth(
  expectedState: string,
  timeoutMs = 180_000
): Promise<OAuthTokens> {
  return new Promise(async (resolve, reject) => {
    if (!isTauri()) {
      reject(new Error("Deep-link auth is only available in the native app."));
      return;
    }

    let settled = false;
    let unlisten: (() => void) | null = null;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      unlisten?.();
      reject(new Error("Google sign-in timed out. Please try again."));
    }, timeoutMs);

    const handleUrl = (rawUrl: string) => {
      if (settled) return;
      let parsed: URL;
      try {
        parsed = new URL(rawUrl);
      } catch {
        return;
      }
      if (
        parsed.protocol !== "vyuha:" ||
        (parsed.hostname !== "auth" && parsed.pathname !== "/auth")
      ) {
        return;
      }
      const state = parsed.searchParams.get("state") ?? "";
      if (state !== expectedState) {
        settled = true;
        window.clearTimeout(timer);
        unlisten?.();
        reject(new Error("Sign-in security state mismatch. Please retry."));
        return;
      }
      const err = parsed.searchParams.get("error");
      if (err) {
        settled = true;
        window.clearTimeout(timer);
        unlisten?.();
        reject(new Error(err));
        return;
      }
      const idToken = parsed.searchParams.get("idToken") ?? "";
      const accessToken = parsed.searchParams.get("accessToken") ?? undefined;
      if (!idToken) {
        settled = true;
        window.clearTimeout(timer);
        unlisten?.();
        reject(new Error("No Google ID token returned from browser sign-in."));
        return;
      }
      settled = true;
      window.clearTimeout(timer);
      unlisten?.();
      resolve({ idToken, accessToken });
    };

    try {
      const { onOpenUrl } = await import("@tauri-apps/plugin-deep-link");
      unlisten = await onOpenUrl((urls) => {
        for (const u of urls) {
          handleUrl(u);
          if (settled) break;
        }
      });
    } catch (err) {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        reject(
          err instanceof Error
            ? err
            : new Error("Failed to register deep-link listener.")
        );
      }
    }
  });
}
