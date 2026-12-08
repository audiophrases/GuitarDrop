// Small settings remembered in this browser across sessions.
export function readPref(key, fallback) {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}
export function writePref(key, value) {
  try {
    localStorage.setItem(key, String(value));
  } catch {}
}
