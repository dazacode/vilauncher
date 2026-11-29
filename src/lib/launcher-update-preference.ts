const KEY = "vilauncher.launcher-update.auto-check.v1"

/** New installs check once at startup; older installs can turn this off without touching backend settings. */
export function launcherAutoCheckEnabled() {
  try { return localStorage.getItem(KEY) !== "0" } catch { return true }
}

export function setLauncherAutoCheckEnabled(enabled: boolean) {
  try { localStorage.setItem(KEY, enabled ? "1" : "0") } catch { /* Current session still honors the switch. */ }
}
