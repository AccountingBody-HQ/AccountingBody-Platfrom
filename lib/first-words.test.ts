// CA1: an address is written by anyone. A word given twice, or a name every JavaScript object answers to ("constructor"), is no error.
import { readFileSync, readdirSync, statSync } from 'fs'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import { firstWords } from './first-words'
import { abServiceMetadata } from '@/app/get-help/_services-data'

const files = (dir: string): string[] => readdirSync(join(process.cwd(), dir)).flatMap(n => { const p = `${dir}/${n}`; return statSync(join(process.cwd(), p)).isDirectory() ? files(p) : p.endsWith('/page.tsx') ? [p] : [] })
describe('the words of an address', () => {
  it('one of each, the first', () => {
    expect(firstWords({ letter: ['A', 'B'] as string | string[], page: '2', none: undefined })).toEqual({ letter: 'A', page: '2', none: undefined }); expect(firstWords(undefined)).toEqual({}); expect(firstWords({ x: [] as string[] })).toEqual({ x: undefined })
  })
  it('every page takes them one by one, or says in its type that a list may come, or hands them to a reader that knows lists', () => {
    const readers = /(?:firstValues|freelancingLinkWord|parseArticlesPage|pickQualificationFromList)\(/
    const raw = files('app').flatMap(f => { const s = readFileSync(join(process.cwd(), f), 'utf8'); if (/searchParams\??: ?Promise<[^>]*string\[\]/.test(s) || /type Props = \{[^\n]*string \| string\[\]/.test(s)) return []; return s.split('\n').filter(l => /await (?:props\??\.)?searchParams\b/.test(l) && !/firstWords\(await searchParams\)/.test(l) && !readers.test(l)).map(l => `${f}: ${l.trim()}`) })
    // The list of names is given without its first folder: the record of a test run is public.
    expect(raw.filter(r => !r.startsWith('app/study/[category]/page.tsx')).map(r => r.split('/').slice(2).join('/'))).toEqual([])
    expect(readFileSync(join(process.cwd(), 'lib/study-letter.ts'), 'utf8')).toContain("if (typeof param !== 'string') return fallback")
  })
  it('a service nobody offers is not found, whatever it is called', () => {
    for (const name of ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'no-such']) expect([name, abServiceMetadata(name, 'https://accountingbody.com/x')]).toEqual([name, null])
    for (const f of ['app/get-help/_service-page-client.tsx', 'app/global-payroll/[slug]/page.tsx']) expect(readFileSync(join(process.cwd(), f), 'utf8')).toContain('Object.prototype.hasOwnProperty.call(services, params.slug) ? services[params.slug] : undefined')
  })
})
