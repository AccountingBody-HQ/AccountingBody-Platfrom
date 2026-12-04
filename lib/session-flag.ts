// One-time flags kept in sessionStorage for this tab only (the ET language
// switch sets one so the progress bar can resume after the reload).
//
// Some browsers block site storage (privacy settings, some embedded views);
// there, even reading `sessionStorage` throws. A flag is a convenience, so a
// blocked store simply means "no flag" — it must never break the page.

/** Sets the flag; does nothing if the browser blocks storage. */
export function setSessionFlag(key: string): void {
  try {
    globalThis.sessionStorage?.setItem(key, '1')
  } catch {
    // Storage blocked: the flag is skipped.
  }
}

/** Reads and clears the flag in one step; false if it is not set or storage is blocked. */
export function takeSessionFlag(key: string): boolean {
  try {
    const store = globalThis.sessionStorage
    if (!store || !store.getItem(key)) return false
    store.removeItem(key)
    return true
  } catch {
    return false
  }
}
