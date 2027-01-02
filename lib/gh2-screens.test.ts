import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// GH2: where the focus goes when a form comes back, what the two screens behind an e-mail link say, and what a screen
// reader hears after a newsletter sign-up. The hook is run with a small stand-in for React's own; the screens are read.
const effects: Array<() => void> = []
const refs: Array<{ current: unknown }> = []
let at = 0
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useRef: (v: unknown) => (refs[at] ??= { current: v }, refs[at++]),
  useEffect: (f: () => void) => { effects.push(f) },
}))
import { useFocusOnReturn } from './form-a11y'

const read = (f: string) => readFileSync(join(process.cwd(), f), 'utf8')
const useShown = (value: boolean) => { at = 0; effects.length = 0; useFocusOnReturn(value, 'field'); effects.forEach((f) => f()) }

describe('the form that comes back takes the focus', () => {
  const focus = vi.fn()
  beforeEach(() => { refs.length = 0; focus.mockClear(); vi.stubGlobal('document', { getElementById: (id: string) => (id === 'field' ? { focus } : null) }) })
  it('only after a success view, and once', () => {
    useShown(false); useShown(false); expect(focus).not.toHaveBeenCalled()
    useShown(true); expect(focus).not.toHaveBeenCalled()
    useShown(false); expect(focus).toHaveBeenCalledTimes(1)
    useShown(false); expect(focus).toHaveBeenCalledTimes(1)
  })
  it('on every page with "another"', () => {
    const own = ['accounting-bookkeeping/page', 'audit-assurance/page', 'business-consulting/page', 'financial-planning-advisory/page', 'payroll-services/page', 'tax-filing-compliance/page', 'company-formation/_client', '_service-page-client'].map((f) => `app/get-help/${f}.tsx`)
    for (const f of [...own, 'app/global-payroll/[slug]/page.tsx']) {
      expect(read(f), f).toContain("  useFocusOnReturn(status === 'success', ids.id('message'))\n")
      expect(read(f), f).toMatch(/<textarea translate="no" id=\{ids\.id\('message'\)\}/)
    }
    expect(read('app/contact/ContactForm.tsx')).toContain("  useFocusOnReturn(formState === 'success', 'message')\n")
  })
})

describe('the two screens behind an e-mail link', () => {
  it.each(['app/jobs/find-work/manage/FindWorkManageClient.tsx', 'app/jobs/hire-talent/manage/HireTalentManageClient.tsx'])('%s says why, and moves the focus to what it shows', (f) => {
    const s = read(f)
    expect(s).toContain("        if (answer && typeof answer.error === 'string') setServerSentence(answer.error)\n")
    expect(s).toContain("useFocusOnShow<HTMLHeadingElement>(status === 'success' || (!loading && (status === 'invalid' || status === 'linkRetry')))")
    expect(s.split('<h1 ref={heading} tabIndex={-1}').length - 1).toBe(3)
  })
})

it('the newsletter forms say aloud that the inbox is to be checked', () => {
  expect(read('components/EmailSignupForm.tsx')).toContain('<p role="status" className="text-white text-sm font-medium">')
  expect(read('components/layout/Footer.tsx')).toContain('<span role="status" className="text-sm text-teal-300 font-medium">')
  expect(read('app/contact/ContactForm.tsx')).toContain('<p role="status" className="text-white text-sm font-medium">')
})
