import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TOKEN_WAIT_MS, personCheckSiteKey, tokenBox } from './person-check'

// The person-check widget: which site key it uses, and how every public form
// screen sends its token and gets a fresh one. The screens are checked by
// reading their source, as the repo has no browser test set-up.

const keys = { ethiotax: 'key-second-site', ab: 'key-main-site' }

describe('person check site key', () => {
  it('uses the main site key when the page is not marked for the second site', () => {
    expect(personCheckSiteKey('', undefined, keys)).toBe('key-main-site')
    expect(personCheckSiteKey('x-et-platform=ab; other=1', undefined, keys)).toBe('key-main-site')
  })

  it('uses the second site key when the page is marked for the second site', () => {
    expect(personCheckSiteKey('x-et-platform=ethiotax', undefined, keys)).toBe('key-second-site')
    expect(personCheckSiteKey('a=1; x-et-platform=ethiotax; b=2', undefined, keys)).toBe('key-second-site')
  })

  it('follows the server decision when the screen has one', () => {
    expect(personCheckSiteKey('', true, keys)).toBe('key-second-site')
    expect(personCheckSiteKey('x-et-platform=ethiotax', false, keys)).toBe('key-main-site')
  })

  it('gives an empty key when the key for that site is not set, as before', () => {
    expect(personCheckSiteKey('x-et-platform=ethiotax', undefined, { ab: 'key-main-site' })).toBe('')
    expect(personCheckSiteKey('', undefined, { ethiotax: 'key-second-site' })).toBe('')
  })
})

const root = join(__dirname, '..')
const source = (path: string) => readFileSync(join(root, path), 'utf8')

// Text of the block that starts at the first `{` at or after `from`.
function blockAfter(text: string, from: number): string {
  const open = text.indexOf('{', from)
  let depth = 0
  for (let i = open; i < text.length; i++) {
    if (text[i] === '{') depth += 1
    if (text[i] === '}' && --depth === 0) return text.slice(open, i + 1)
  }
  throw new Error('unbalanced block')
}

// From the request to the end of the `catch` block that handles it.
function submitHandling(text: string, route: string): string {
  const start = text.indexOf(`fetch('${route}'`)
  expect(start, `request to ${route}`).toBeGreaterThan(-1)
  const catchAt = text.indexOf('catch', start)
  return text.slice(start, catchAt) + blockAfter(text, catchAt)
}

// The whole submit handler: from its `async` to the end of that `catch`.
function submitHandler(text: string, route: string): string {
  const start = text.indexOf(`fetch('${route}'`)
  return text.slice(text.lastIndexOf('async', start), start) + submitHandling(text, route)
}

type Screen = { path: string; routes: string[] }
const screens: Screen[] = [
  { path: 'app/contact/ContactForm.tsx', routes: ['/api/contact', '/api/subscribe'] },
  { path: 'components/EmailSignupForm.tsx', routes: ['/api/subscribe'] },
  { path: 'components/layout/Footer.tsx', routes: ['/api/subscribe'] },
  { path: 'app/firms-freelancers/join/page.tsx', routes: ['/api/firms-application'] },
  ...[
    'accounting-bookkeeping/page.tsx',
    'audit-assurance/page.tsx',
    'business-consulting/page.tsx',
    'financial-planning-advisory/page.tsx',
    'payroll-services/page.tsx',
    'tax-filing-compliance/page.tsx',
    'company-formation/_client.tsx',
  ].map((file) => ({ path: `app/get-help/${file}`, routes: ['/api/help-request'] })),
  { path: 'app/get-help/_service-page-client.tsx', routes: ['/api/help-request'] },
  { path: 'app/global-payroll/[slug]/page.tsx', routes: ['/api/help-request'] },
  { path: 'app/freelancing-pathways/FreelancingPathwaysClient.tsx', routes: ['/api/recruitment/job-seeker-apply'] },
  { path: 'app/jobs/find-work/FindWorkClient.tsx', routes: ['/api/recruitment/job-seeker-apply'] },
  { path: 'app/jobs/hire-talent/HireTalentClient.tsx', routes: ['/api/recruitment/employer-brief'] },
  { path: 'app/jobs/find-work/manage/FindWorkManageClient.tsx', routes: ['/api/recruitment/update-candidate'] },
  { path: 'app/jobs/hire-talent/manage/HireTalentManageClient.tsx', routes: ['/api/recruitment/update-employer'] },
]

const resetCall = /(?:personCheck|contactCheck|subscribeCheck)\.current\?\.reset\(\)/

describe.each(screens)('$path', ({ path, routes }) => {
  const text = source(path)

  it('shows the person check', () => {
    expect(text).toContain('<PersonCheck ')
  })

  it.each(routes)('sends the person check with the request to %s', (route) => {
    const handler = submitHandler(text, route)
    expect(handler).toMatch(/'cf-turnstile-response':\s*\S/)
    // It waits for the check: the token is asked for in the handler, after the form is marked as sending.
    expect(handler).toMatch(/'cf-turnstile-response': *await \w+\.current\?\.token\(\) \?\? ''|const token = await \w+\.current\?\.token\(\) \?\? ''[\s\S]*'cf-turnstile-response': *token\b/)
    const sending = handler.search(/set(?:Status|FormState|SubState)\('loading'\)|setSubmitting\(true\)/)
    expect(sending).toBeGreaterThan(-1)
    expect(handler.indexOf('.token()')).toBeGreaterThan(sending)
  })

  it.each(routes)('asks for a fresh person check after any answer other than success from %s', (route) => {
    const handling = submitHandling(text, route)
    const errorPaths = Array.from(handling.matchAll(/set\w*\(\s*'error'\s*\)/g))
    expect(errorPaths.length).toBeGreaterThan(0)
    for (const found of errorPaths) {
      const rest = handling.slice(found.index ?? 0)
      expect(rest.slice(0, rest.indexOf('}'))).toMatch(resetCall)
    }
  })
})

describe('person check script', () => {
  const touched = [
    ...screens.map(({ path }) => path).filter((path) => source(path).includes('<PersonCheck ')),
    'app/layout.tsx',
    'app/firms-freelancers/join/page.tsx',
    'app/get-help/_service-page-client.tsx',
    'app/global-payroll/[slug]/page.tsx',
    'app/freelancing-pathways/FreelancingPathwaysClient.tsx',
    'app/jobs/find-work/FindWorkClient.tsx',
    'app/jobs/hire-talent/HireTalentClient.tsx',
  ]

  // SP1: with the first form, not with every page; asked for again a few times at most, each time later.
  it('is loaded by the widget alone, once, and only where a form is drawn', () => {
    const s = source('components/PersonCheck.tsx'); expect(s.split('turnstile/v0/api.js').length - 1).toBe(1)
    expect(s).toContain("if (window.turnstile || document.getElementById(SCRIPT_ID) || asks >= MOST_ASKS || waited < asks * 5_000) return\n  asks++"); expect(s).toContain('script.onerror = () => script.remove()'); expect(s).toContain('const MOST_ASKS = 3'); expect(s).toContain('if (askedOn !== window.location.pathname || (asks >= MOST_ASKS && !document.getElementById(SCRIPT_ID))) { asks = 0; askedOn = window.location.pathname }')
  })

  it.each(touched)('is not loaded again by %s', (path) => {
    expect(source(path)).not.toContain('turnstile/v0/api.js')
  })
})

// A widget made by hand on a page kept its number after the form was sent and never came back for a second enquiry, and one form
// took the first token of the whole page, which could be another form's.
it('no form makes the widget itself or reads a token from the page', () => {
  for (const { path } of screens) {
    expect(source(path), path).not.toContain('turnstile.render(')
    expect(source(path), path).not.toMatch(/querySelector\([^)]*cf-turnstile|namedItem\('cf-turnstile/)
  }
})

describe('the token a form holds', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })
  const settled = async (p: Promise<string>) => { let v: string | undefined; void p.then((x) => { v = x }); await Promise.resolve(); await Promise.resolve(); return v }

  it('is given at once when it is there', async () => {
    const box = tokenBox(); box.take('a')
    expect(await settled(box.token())).toBe('a')
  })
  it('is waited for by a visitor who is quicker than the check', async () => {
    const box = tokenBox(), first = box.token(), second = box.token()
    expect(await settled(first)).toBeUndefined()
    vi.advanceTimersByTime(TOKEN_WAIT_MS - 1); box.take('') // a fault on the way changes nothing
    expect(await settled(first)).toBeUndefined()
    box.take('b')
    expect([await first, await second]).toEqual(['b', 'b'])
    expect(vi.getTimerCount()).toBe(0)
  })
  it('is empty when no answer came in time, and a later answer serves the next try', async () => {
    const box = tokenBox(), p = box.token()
    vi.advanceTimersByTime(TOKEN_WAIT_MS)
    expect(await p).toBe('')
    box.take('late'); expect(await box.token()).toBe('late')
  })
  it('counts as given only when a submission took it, so that a visitor who is ticking the box is not started again (VW1)', async () => {
    const box = tokenBox(); expect(box.wasGiven()).toBe(false)
    const p = box.token(); vi.advanceTimersByTime(TOKEN_WAIT_MS); await p; expect(box.wasGiven()).toBe(false)
    box.take('a'); expect(box.wasGiven()).toBe(false)
    await box.token(); expect(box.wasGiven()).toBe(true)
    box.renewed(); expect(box.wasGiven()).toBe(false)
    box.take(''); const q = box.token(); box.take('b'); await q; expect(box.wasGiven()).toBe(true)
  })
  it('is gone after a reset or an expiry', async () => {
    const box = tokenBox(); box.take('a'); box.take('')
    expect(await settled(box.token())).toBeUndefined()
  })
})

describe('person check widget', () => {
  const text = source('components/PersonCheck.tsx')

  it('gives each site its own site key', () => {
    expect(text).toMatch(/ethiotax: process\.env\.NEXT_PUBLIC_TURNSTILE_SITE_KEY,/)
    expect(text).toMatch(/ab: process\.env\.NEXT_PUBLIC_TURNSTILE_SITE_KEY_AB,/)
  })

  it('keeps the same site choice as each screen had before', () => {
    const tag = (path: string) => source(path).match(/<PersonCheck [^>]*\/>/)?.[0] ?? ''
    for (const path of ['app/jobs/find-work/FindWorkClient.tsx', 'app/jobs/hire-talent/HireTalentClient.tsx']) {
      expect(tag(path)).toContain('isEthioTax={isEthioTax}')
    }
    for (const path of ['app/firms-freelancers/join/page.tsx', 'app/global-payroll/[slug]/page.tsx']) {
      expect(tag(path)).not.toContain('isEthioTax')
    }
  })

  it('renders into a plain container with the site key and token callbacks only', () => {
    expect(text).toContain('return <div ref={container} />')
    const options = blockAfter(text, text.indexOf('window.turnstile.render(container.current,'))
    expect(options.match(/^ {8}[\w'-]+:/gm)?.map((line) => line.trim())).toEqual(['sitekey:', 'callback:', "'expired-callback':", "'error-callback':"])
  })

  it('drops the token on reset and removes its widget when it goes away', () => {
    const reset = blockAfter(text, text.indexOf('reset() {'))
    expect(reset).toContain("box.take('')")
    expect(reset.indexOf('if (!box.wasGiven()) return')).toBeLessThan(reset.indexOf('box.renewed()'))
    expect(reset.indexOf('if (!box.wasGiven()) return')).toBeGreaterThan(-1)
    expect(reset).toContain('window.turnstile.reset(id)')
    const cleanup = blockAfter(text, text.indexOf('return () => {'))
    expect(cleanup).toContain('removeWidget(id)')
    expect(cleanup).toContain("box.take('')")
  })
})

// A refusal without its reason leaves the visitor with nothing to put right.
it('every form shows the server\'s own sentence after a refusal', () => {
  for (const { path } of screens) expect(source(path), path).toMatch(/\{(?:serverSentence|errorText|errorMsg|subErrorMsg) \|\| 'Something went wrong/)
})

it('Post a Job renews the check after a lost answer too, and no enquiry form puts the check after its button', () => {
  expect(source('app/jobs/post-a-job/PostAJobClient.tsx').split('personCheck.current?.reset()').length - 1).toBe(2)
  for (const { path } of screens.filter(({ routes }) => routes.includes('/api/help-request'))) {
    const s = source(path); expect(s.indexOf('<PersonCheck '), path).toBeLessThan(s.indexOf('<button type="submit"'))
  }
})
