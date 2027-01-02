// SP1: what a page asks for before anybody asked for it, and what is seen first.
import { readFileSync, readdirSync, statSync } from 'fs'
import { join } from 'path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CONSENT_EARLY, CONSENT_KEY } from './consent'

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')
const files = (dir: string): string[] => readdirSync(join(process.cwd(), dir)).flatMap(n => { const p = `${dir}/${n}`; return statSync(join(process.cwd(), p)).isDirectory() ? files(p) : p.endsWith('.tsx') && !p.includes('.test.') ? [p] : [] })
const TEAM = readdirSync(join(process.cwd(), 'app')).find(d => { try { return statSync(join(process.cwd(), 'app', d, 'newsletter', 'page.tsx')).isFile() } catch { return false } })!

describe('links ask for a page when somebody comes near them', () => {
  it('every public page and part of one takes the quiet link; the error pages and the team keep the framework\'s', () => {
    const open = [...files('app'), ...files('components')].filter(f => !f.split('/').some(part => part === TEAM || ['content-studio', 'course-planner', 'news-desk'].includes(part)) && /from ['"]next\/link['"]/.test(read(f)))
    expect(open.sort()).toEqual(['app/error.tsx', 'app/global-error.tsx', 'components/QuietLink.tsx'])
  })
  it('nothing in advance until the mouse, the keyboard or a finger is on it; a link that says never keeps its word', () => {
    const s = read('components/QuietLink.tsx'); expect(s).toContain('prefetch={prefetch === false || !near ? false : null}'); for (const on of ['onPointerEnter', 'onFocus', 'onTouchStart']) expect(s).toContain(`${on}={e => { setNear(true); ${on}?.(e) }}`)
  })
})

describe('the cookie notice is seen at once, and never by one who has chosen', () => {
  afterEach(() => { vi.unstubAllGlobals() })
  const run = (kept: string | null, blocked = false) => {
    const marks: string[] = [], store: Record<string, string> = kept === null ? {} : { [CONSENT_KEY]: kept }, heard: ((e: unknown) => void)[] = [], win: { __consentReady?: boolean } = {}
    vi.stubGlobal('window', win); vi.stubGlobal('document', { documentElement: { setAttribute: (k: string) => marks.push(k) }, addEventListener: (_: string, f: (e: unknown) => void) => heard.push(f) })
    vi.stubGlobal('localStorage', { getItem: (k: string) => { if (blocked) throw new Error('blocked'); return store[k] ?? null }, setItem: (k: string, v: string) => { if (blocked) throw new Error('blocked'); store[k] = v } })
    new Function(CONSENT_EARLY)()
    return { marks, store, win, press: (choice: string | null) => heard.forEach(f => f({ target: { closest: () => (choice ? { getAttribute: () => choice } : null) } })) }
  }
  it('marks the page of one who chose, and of nobody else', () => { expect([run('accepted').marks, run('declined').marks, run(null).marks, run('something').marks, run(null, true).marks]).toEqual([['data-consent-known'], ['data-consent-known'], [], [], []]) })
  it('hears a choice made before the page\'s own code has come, and leaves it alone afterwards', () => {
    const a = run(null); a.press(null); expect([a.store, a.marks]).toEqual([{}, []]); a.press('declined'); expect([a.store, a.marks]).toEqual([{ [CONSENT_KEY]: 'declined' }, ['data-consent-known']])
    const b = run(null); b.win.__consentReady = true; b.press('accepted'); expect([b.store, b.marks]).toEqual([{}, []]); const c = run(null, true); expect(() => c.press('accepted')).not.toThrow(); expect(c.marks).toEqual([])
  })
  it('it stands in the page as it is sent, before anything else of the body; without scripts it stays away', () => {
    const l = read('app/layout.tsx'), n = read('components/CookieConsent.tsx'); expect(l.indexOf('__html: CONSENT_EARLY')).toBeLessThan(l.indexOf('<body')); expect(l).toContain("<noscript><style>{'#cookie-banner{display:none}'}</style></noscript>"); expect(l).toContain('suppressHydrationWarning>')
    expect(n).toContain("useState<Mode>('first')"); expect(n).toContain("if (!mode || !el || (mode === 'first' && readConsent())) return"); expect(n.match(/data-consent-choice="(accepted|declined)"/g)).toHaveLength(2)
    expect(read('app/globals.css')).toContain('html[data-consent-known]:not([data-consent-open]) #cookie-banner { display: none; }')
  })
  it('opened again by a visitor who has chosen, it is made visible before it takes the focus: the keyboard is inside it and Escape closes it', () => {
    const n = read('components/CookieConsent.tsx'); expect(n.indexOf("root.setAttribute('data-consent-open', '')")).toBeLessThan(n.indexOf("if (mode === 'settings') titleRef.current?.focus()")); expect(n.match(/titleRef\.current\?\.focus\(\)/g)).toHaveLength(1)
  })
  it('the script says nothing but our own words', () => { expect(CONSENT_EARLY).not.toMatch(/https?:|cookie\b(?!_)|fetch|XMLHttp|<\//) })
})

describe('SP2: the security check waits for somebody', () => {
  it('the forms that stand on pages which are only read ask for it when somebody comes near, and no page of the site draws it otherwise in its frame', () => {
    for (const f of ['components/layout/Footer.tsx', 'components/EmailSignupForm.tsx']) expect(read(f).match(/<PersonCheck [^>]*>/g), f).toEqual(['<PersonCheck ref={personCheck} isEthioTax={isEthioTax} whenNear />'])
    const s = read('components/PersonCheck.tsx'); expect(s).toContain("const NEAR = ['pointerenter', 'pointerdown', 'focusin'] as const"); expect(s).toContain('if (form) for (const sign of NEAR) form.addEventListener(sign, near)\n    else begin.current()'); expect(s).toMatch(/token\(\) \{\s*begin\.current\(\)/)
  })
  it('a choice made elsewhere, or before the page\'s code came, counts here', () => {
    const n = read('components/CookieConsent.tsx'); expect(n).toContain("if (stored === 'declined') clearGoogleCookies()"); expect(n).toContain('if (e.key === CONSENT_KEY) elsewhere()'); expect(n).toContain('if (e.persisted) elsewhere()'); expect(n).toContain('if (typed.current) { cleanDue.current = true; denyGoogle() } else window.location.reload()'); expect(n).toContain('if (cleanDue.current) window.location.reload()')
  })
})

describe('the page does not move when the fonts come', () => {
  it('each of the two fonts has a stand-in of its own width, asked before the system\'s', () => {
    const css = read('app/globals.css'); for (const f of ['DM Sans Fallback', 'DM Sans Fallback Android', 'DM Serif Display Fallback']) expect(css).toMatch(new RegExp(`font-family: '${f}';\\n  src: local\\([^;]+;\\n  size-adjust: 10[0-9]|11[0-9]`))
    for (const f of ['app/globals.css', 'tailwind.config.ts']) { const s = read(f); expect(s).toContain('DM Sans Fallback Android'); expect(s).toContain('DM Serif Display Fallback') }
  })
})
