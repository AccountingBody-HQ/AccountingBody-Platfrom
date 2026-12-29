// Which site key the person-check widget uses on this page.
//
// The second site is marked by the readable `x-et-platform=ethiotax` cookie
// that the middleware sets. Screens that already receive the same decision
// from the server pass it as `isEthioTax`, which then takes precedence. The
// server picks the matching secret from the same decision.

export type SiteKeys = { ethiotax?: string; ab?: string }

export function personCheckSiteKey(cookie: string, isEthioTax: boolean | undefined, keys: SiteKeys): string {
  const secondSite = typeof isEthioTax === 'boolean' ? isEthioTax : cookie.includes('x-et-platform=ethiotax')
  return secondSite ? (keys.ethiotax ?? '') : (keys.ab ?? '')
}

/** How long a submission waits for Cloudflare's answer. */
export const TOKEN_WAIT_MS = 8000

/** The one token a form holds, and the submissions that wait for it. Pure but for the clock.
 *  `take('')` empties it (an expired check, a fault, a reset); a waiting submission goes on waiting. */
export function tokenBox(waitMs: number = TOKEN_WAIT_MS) {
  let current = ''
  let waiting: Array<(token: string) => void> = []
  return {
    take(token: string) {
      current = token
      if (!token) return
      const all = waiting
      waiting = []
      for (const give of all) give(token)
    },
    token(): Promise<string> {
      if (current) return Promise.resolve(current)
      return new Promise<string>((resolve) => {
        const give = (token: string) => {
          clearTimeout(timer)
          resolve(token)
        }
        const timer = setTimeout(() => {
          waiting = waiting.filter((w) => w !== give)
          resolve('')
        }, waitMs)
        waiting.push(give)
      })
    },
  }
}
