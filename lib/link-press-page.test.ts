import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { PRESS_WORDS, briefLinkFresh, pressPageHtml, pressedFields } from './link-press-page'

const read = (f: string) => readFileSync(join(process.cwd(), f), 'utf8')
const page = (more = {}) => pressPageHtml({ name: 'EthioTax', color: '#1A4731' }, { heading: 'H <x>', text: 'T & t', button: 'B "b"', note: 'N <n>', fields: { token: '"><script>' }, ...more })

describe('the page a link of an e-mail opens', () => {
  it('writes every value as text', () => {
    const html = page({ about: '<img src=x>' })
    for (const t of ['H &lt;x&gt;', 'T &amp; t', 'B &quot;b&quot;', 'N &lt;n&gt;', '&lt;img src=x&gt;', 'value="&quot;&gt;&lt;script&gt;"']) expect(html, t).toContain(t)
    expect(html).not.toContain('<script')
    expect(html).not.toContain('<img')
  })
  it('leaves out an empty subject line', () => {
    expect(page().match(/<p /g)).toHaveLength(3)
    expect(page({ about: '' })).toBe(page())
    expect(page({ about: 'x' }).match(/<p /g)).toHaveLength(4)
  })
  it('says that deleting is final, on the button too', () => {
    expect(PRESS_WORDS.brief.cancel.button).toBe('Cancel and delete this brief')
    expect(PRESS_WORDS.brief.cancel.text).toContain('cannot be brought back')
  })
  it('a brief link to confirm or edit works for seven days', () => {
    const now = Date.parse('2026-06-08T09:00:00Z')
    expect(briefLinkFresh('2026-06-01T09:00:00Z', now)).toBe(true)
    expect(briefLinkFresh('2026-06-01T08:59:59Z', now)).toBe(false)
    expect(briefLinkFresh(null, now)).toBe(true)
    const mail = read('app/api/recruitment/employer-brief/route.ts')
    expect(mail).toContain('The links to confirm and to edit work for 7 days.')
    expect(mail).toContain('To confirm or cancel, press the button on the page that opens.')
    expect(read('app/api/recruitment/job-seeker-apply/route.ts')).toContain('Please verify your email address: click the button below, then press the button on the page that opens.')
    expect(read('app/jobs/find-work/FindWorkClient.tsx')).toContain('Please open it and press the button on the page to confirm your email.')
    expect(read('lib/jobEmails.ts')).toContain('approval — ${withoutLineBreaks(job.title)} at ${withoutLineBreaks(job.company_name)}`')
  })
  it('reads only text fields, and none of a body that is no form', async () => {
    const form = new FormData(); form.append('token', 'a'); form.append('from', ''); form.append('file', new Blob(['x']))
    expect(await pressedFields(new Request('http://x.test/', { method: 'POST', body: form }), ['token', 'from', 'file', 'none'])).toEqual({ token: 'a', from: null, file: null, none: null })
    expect(await pressedFields(new Request('http://x.test/', { method: 'POST', body: '{"token":"a"}' }), ['token'])).toEqual({ token: null })
  })
})

describe('LK1: no address that is opened changes anything by an e-mail link', () => {
  it('the GET of every token route neither writes nor sends', () => {
    const routes = readdirSync(join(process.cwd(), 'app/api'), { recursive: true }).map(String).filter((f) => f.endsWith('route.ts')).map((f) => 'app/api/' + f)
    const seen: string[] = []
    for (const f of routes) {
      const s = read(f)
      const at = s.indexOf('export async function GET')
      if (at < 0 || !/searchParams\.get\(["']token["']\)/.test(s)) continue
      const rest = s.slice(at + 10)
      const end = rest.search(/\nexport async function /)
      const get = end < 0 ? rest : rest.slice(0, end)
      seen.push(f)
      expect(get, f).not.toMatch(/\.(update|insert|delete|upsert)\(|emails\.send\(/)
    }
    for (const f of ['confirm-subscription', 'recruitment/confirm-brief', 'recruitment/verify-email', 'network-application/confirm']) expect(seen).toContain('app/api/' + f + '/route.ts')
  })
  it('the brief that is edited again is read without its tokens or the team\'s notes, and a used link is said', () => {
    const route = read('app/api/recruitment/fetch-brief/route.ts')
    expect(route).not.toContain('.select("*")')
    expect(route).not.toMatch(/\.select\("[^"]*(token|notes|status|\bid\b)/)
    const form = read('app/jobs/hire-talent/HireTalentClient.tsx')
    const columns = /\.select\("([^"]+)"\)/.exec(route)?.[1].split(', ') ?? []
    for (const [, c] of Array.from(form.slice(form.indexOf('setForm({'), form.indexOf(".catch(() => setStatus('linkRetry'))")).matchAll(/data\.(\w+)/g))) expect(columns, c).toContain(c)
    expect(form).toContain("if (!data) { setStatus(found ? 'invalid' : 'linkRetry'); return }")
    expect(form).toContain("found: r.ok || r.status === 404")
  })
})
