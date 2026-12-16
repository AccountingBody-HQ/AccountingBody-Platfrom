// LE-1 (D566): one more try, after a short pause, of a database read that failed. Used INSIDE the cached reads
// (before lib/cache-guard.ts sees the result), so a single slow or failed first read on a fresh server does not
// put a fallback in the page (an added qualification dropped from the home page, menu and footer, NZZZV). A read
// that fails twice still throws: the caller reports it and uses its fallback, as before; nothing failed is cached.
export const RETRY_PAUSE_MS = 250

export async function withOneRetry<T>(read: () => Promise<T>, pauseMs: number = RETRY_PAUSE_MS): Promise<T> {
  try {
    return await read()
  } catch {
    await new Promise(resolve => setTimeout(resolve, pauseMs))
    return read()
  }
}
