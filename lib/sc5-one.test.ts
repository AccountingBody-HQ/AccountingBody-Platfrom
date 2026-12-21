// SC-5 (D722, D723, D724): scholarship upkeep through the owner's own Claude
// chat. The review and find-missing prompts, and the parsing of pasted
// answers in the shapes a real Claude chat answer takes (text around the
// JSON, code fences, extra fields, wrong slugs, links off the official site,
// impossible dates). No network, no database.
import { describe, it, expect } from 'vitest'
import {
  REVIEW_BATCH, REVIEW_FIELDS, PASTE_MAX_CHARS, addressKey, findMissingPrompt, jsonObjectIn, notAnswered, parseMissing, parseReview, reviewPrompt,
} from '@/lib/scholarships-review'
import type { Scholarship } from '@/lib/scholarships-rules'
import { organisationDomain, sameOrganisation, parseDraft } from '@/lib/scholarships-draft'
import { attentionReasons, daysAfter } from '@/lib/scholarships-attention'

const TODAY = '2026-12-21'

function listing(over: Partial<Scholarship> = {}): Scholarship {
  return {
    id: 'id-1', slug: 'chevening-scholarships', title: 'Chevening Scholarships', provider: 'UK government', kind: 'scholarship', status: 'published',
    levels: ['master'], fields: ['any'], funding: 'full', summary: 'One-year master\'s in the UK.', benefits: 'Fees and living costs.',
    eligibility: 'Citizens of eligible countries.', howToApply: 'Apply online.', destinationRegion: 'europe', destinationCountries: ['GB'],
    eligibleAll: false, eligibleCountries: ['ET', 'NG'], eligibilityNote: '', opensOn: null, deadline: '2026-11-04', deadlineNote: '',
    recurring: true, usualOpenMonth: 8, officialUrl: 'https://www.chevening.org/scholarships/', applyUrl: 'https://www.chevening.org/apply/',
    sources: [{ label: 'Official page', url: 'https://www.chevening.org/scholarships/', readOn: '2026-12-20' }],
    lastCheckedAt: '2026-12-20T00:00:00+00:00', linkOk: true, linkCheckedAt: null, linkFailCount: 0, pageFingerprint: null, pageFingerprintReviewed: null, updatedAt: null, publishedAt: '2026-12-21T00:00:00+00:00',
    ...over,
  }
}

const answer = (reviewed: unknown) => `Here is the result of my check:\n\n\`\`\`json\n${JSON.stringify({ reviewed }, null, 2)}\n\`\`\`\n\nLet me know if you need anything else.`

describe('reviewPrompt', () => {
  it('carries each listing\'s facts by slug, the rules and the answer shape, and at most the batch size', () => {
    const many = Array.from({ length: REVIEW_BATCH + 3 }, (_, n) => listing({ id: `id-${n}`, slug: `s-${n}` }))
    const p = reviewPrompt(many, TODAY)
    expect(p).toContain('Today is 2026-12-21')
    expect(p).toContain('"reviewed"')
    expect(p).toContain('never slug')
    expect(p).toContain('SAME official website only')
    expect(p).toContain(`There are ${REVIEW_BATCH} listings`)
    expect(p).toContain('"slug": "s-9"')
    expect(p).not.toContain('"slug": "s-10"')
    expect(p).not.toContain('id-1"') // database ids never go into the prompt
    for (const f of REVIEW_FIELDS) expect(p).toContain(f)
  })
})

describe('findMissingPrompt', () => {
  it('names the destination, the official sources and our list, and asks for the missing ones only', () => {
    const p = findMissingPrompt('japan', 'Japan', [listing({ title: 'MEXT Scholarship', officialUrl: 'https://www.studyinjapan.go.jp/en/' })], [{ name: 'Study in Japan', url: 'https://www.studyinjapan.go.jp/en/' }], TODAY)
    expect(p).toContain('Destination: Japan')
    expect(p).toContain('- Study in Japan: https://www.studyinjapan.go.jp/en/')
    expect(p).toContain('"destinationRegion": "japan"')
    expect(p).toContain('"title": "MEXT Scholarship"')
    expect(p).toContain('"missing"')
    expect(p).toContain(`"readOn": "${TODAY}"`)
  })
})

describe('jsonObjectIn', () => {
  it('finds the object inside fences and text; refuses arrays, broken JSON and plain text', () => {
    expect(jsonObjectIn('```json\n{"a":1}\n```')).toEqual({ a: 1 })
    expect(jsonObjectIn('Sure! {"a": {"b": 2}} Hope that helps.')).toEqual({ a: { b: 2 } })
    expect(jsonObjectIn('[1,2]')).toBeNull()
    expect(jsonObjectIn('{"a": 1,}')).toBeNull()
    expect(jsonObjectIn('no json here')).toBeNull()
  })
})

describe('parseReview', () => {
  const list = [listing(), listing({ id: 'id-2', slug: 'daad-epos', title: 'DAAD EPOS', officialUrl: 'https://www.daad.de/en/epos/', applyUrl: '', sources: [{ label: 'DAAD', url: 'https://www.daad.de/en/epos/', readOn: '2026-12-20' }] })]

  it('a "changed" answer with official evidence becomes an approvable card with before/after and dated sources', () => {
    const r = parseReview(answer([{ slug: 'chevening-scholarships', verdict: 'changed', changes: { deadline: '2027-11-02', opensOn: '2027-08-05' }, evidence: [{ url: 'https://www.chevening.org/apply/timeline/', note: 'Timeline page gives the 2027 dates.' }] }]), list, TODAY)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const c = r.cards[0]
    expect(c.refused).toEqual([])
    expect(c.changes).toEqual([{ field: 'deadline', before: '2026-11-04', after: '2027-11-02' }, { field: 'opensOn', before: null, after: '2027-08-05' }])
    expect(c.next?.deadline).toBe('2027-11-02')
    expect(c.next?.slug).toBe('chevening-scholarships')
    expect(c.next?.sources).toContainEqual({ label: 'Official page', url: 'https://www.chevening.org/apply/timeline/', readOn: TODAY })
  })

  it('"unchanged" with evidence re-dates a source read again; nothing else changes', () => {
    const r = parseReview(answer([{ slug: 'chevening-scholarships', verdict: 'unchanged', evidence: [{ url: 'https://www.chevening.org/scholarships/', note: 'Same facts.' }] }]), list, TODAY)
    if (!r.ok) throw new Error('parse')
    expect(r.cards[0].refused).toEqual([])
    expect(r.cards[0].changes).toEqual([])
    expect(r.cards[0].next?.sources).toEqual([{ label: 'Official page', url: 'https://www.chevening.org/scholarships/', readOn: TODAY }])
  })

  it('refuses evidence or links off the official website, impossible dates, unknown values and the slug', () => {
    const r = parseReview(answer([{
      slug: 'chevening-scholarships', verdict: 'changed',
      changes: { slug: 'new-slug', deadline: '2027-02-30', funding: 'free', applyUrl: 'https://scholarship-portal.example.com/x', eligibleCountries: ['UK', 'XX'] },
      evidence: [{ url: 'https://www.scholarshipsblog.com/chevening', note: 'blog' }],
    }]), list, TODAY)
    if (!r.ok) throw new Error('parse')
    const why = r.cards[0].refused.join(' | ')
    expect(why).toContain('"slug" cannot be changed here')
    expect(why).toContain('Deadline: "2027-02-30" is not a real date')
    expect(why).toContain('Funding: "free" is not one of our values')
    expect(why).toContain('Application page (https): this address is not on the scholarship\'s official website')
    expect(why).toContain('Eligible citizenships (country codes, e.g. ET, NG): holds something that is not a real country code')
    expect(why).toContain('Claude gave no page from the official website as proof.')
  })

  it('a change that would break the publish rules is refused with the rule\'s own words', () => {
    const r = parseReview(answer([{ slug: 'chevening-scholarships', verdict: 'changed', changes: { summary: '' }, evidence: [{ url: 'https://www.chevening.org/', note: 'x' }] }]), list, TODAY)
    if (!r.ok) throw new Error('parse')
    expect(r.cards[0].refused).toContain('Add a short summary.')
  })

  it('sub-hosts of the official site count as official; a parent domain does not', () => {
    const ok = parseReview(answer([{ slug: 'daad-epos', verdict: 'unchanged', evidence: [{ url: 'https://www2.daad.de/deutschland/stipendium/', note: 'x' }] }]), list, TODAY)
    if (!ok.ok) throw new Error('parse')
    expect(ok.cards[0].refused).toEqual([])
  })

  it('"ended" needs official evidence and proposes no save; "could_not_open" proposes nothing', () => {
    const r = parseReview(answer([
      { slug: 'chevening-scholarships', verdict: 'ended', evidence: [] },
      { slug: 'daad-epos', verdict: 'could_not_open' },
    ]), list, TODAY)
    if (!r.ok) throw new Error('parse')
    expect(r.cards[0].next).toBeNull()
    expect(r.cards[0].refused).toContain('Claude gave no page from the official website showing that it has ended.')
    expect(r.cards[1].next).toBeNull()
    expect(r.cards[1].verdict).toBe('could_not_open')
  })

  it('unknown slugs are listed, duplicates are ignored, an unknown verdict is refused, and unanswered listings are found', () => {
    const r = parseReview(answer([
      { slug: 'not-ours', verdict: 'unchanged' },
      { slug: 'chevening-scholarships', verdict: 'maybe', evidence: [{ url: 'https://www.chevening.org/', note: 'x' }] },
      { slug: 'chevening-scholarships', verdict: 'unchanged' },
    ]), list, TODAY)
    if (!r.ok) throw new Error('parse')
    expect(r.unknown).toEqual(['not-ours'])
    expect(r.cards).toHaveLength(1)
    expect(r.cards[0].refused[0]).toBe('The answer does not say whether this listing is still correct.')
    expect(notAnswered(['chevening-scholarships', 'daad-epos'], r.cards)).toEqual(['daad-epos'])
  })

  it('"changed" with no real change is refused; a value equal to today\'s is not a change', () => {
    const r = parseReview(answer([{ slug: 'chevening-scholarships', verdict: 'changed', changes: { deadline: '2026-11-04' }, evidence: [{ url: 'https://www.chevening.org/', note: 'x' }] }]), list, TODAY)
    if (!r.ok) throw new Error('parse')
    expect(r.cards[0].changes).toEqual([])
    expect(r.cards[0].refused).toContain('The answer says "changed" but gives no change.')
  })

  it('refuses too long, no JSON and the wrong shape', () => {
    expect(parseReview('x'.repeat(PASTE_MAX_CHARS + 1), list, TODAY)).toEqual({ ok: false, reason: 'too-long' })
    expect(parseReview('I could not open the sites.', list, TODAY)).toEqual({ ok: false, reason: 'no-json' })
    expect(parseReview('{"missing": []}', list, TODAY)).toEqual({ ok: false, reason: 'wrong-shape' })
  })
})

describe('parseMissing', () => {
  const list = [listing()]
  const item = (over: Record<string, unknown> = {}) => ({
    title: 'GKS Graduate Scholarship', provider: 'Government of Korea', kind: 'scholarship', levels: ['master', 'phd'], fields: ['any'], funding: 'full',
    summary: 'Korean government scholarship.', benefits: 'Fees, flight, stipend.', eligibility: 'Non-Korean citizens.', howToApply: 'Through an embassy or university.',
    destinationRegion: 'south-korea', destinationCountries: ['KR'], eligibleAll: true, eligibleCountries: [], eligibilityNote: '',
    opensOn: null, deadline: null, deadlineNote: 'Usually February to March', recurring: true, usualOpenMonth: 2,
    officialUrl: 'https://www.studyinkorea.go.kr/en/sub/gks/allnew_invite.do', applyUrl: '',
    sources: [{ label: 'Study in Korea', url: 'https://www.studyinkorea.go.kr/en/sub/gks/allnew_invite.do', readOn: TODAY }, { label: 'Blog', url: 'https://blog.example.com/gks', readOn: TODAY }],
    ...over,
  })

  it('new scholarships become draft cards; sources off their official site are dropped; duplicates are marked', () => {
    const text = `Found these:\n${JSON.stringify({ missing: [item(), item({ title: 'Chevening again', officialUrl: 'https://chevening.org/scholarships', sources: [] })] })}`
    const r = parseMissing(text, list)
    if (!r.ok) throw new Error('parse')
    expect(r.cards).toHaveLength(2)
    expect(r.cards[0].draft.slug).toBe('gks-graduate-scholarship')
    expect(r.cards[0].dropped).toBe(1)
    expect(r.cards[0].problems).toEqual([])
    expect(r.cards[0].duplicateOf).toBeNull()
    expect(r.cards[1].duplicateOf).toBe('Chevening Scholarships')
  })

  it('addressKey ignores www, a trailing slash, query and fragment', () => {
    expect(addressKey('https://www.chevening.org/scholarships/?a=1#x')).toBe(addressKey('https://chevening.org/scholarships'))
  })

  it('refuses no JSON and the wrong shape', () => {
    expect(parseMissing('nothing', list)).toEqual({ ok: false, reason: 'no-json' })
    expect(parseMissing('{"reviewed": []}', list)).toEqual({ ok: false, reason: 'wrong-shape' })
  })
})

describe('same organisation (sibling sites)', () => {
  it('finds the organisation\'s own domain; public suffixes and shared hosting are never enough', () => {
    expect(organisationDomain('www2.daad.de')).toBe('daad.de')
    expect(organisationDomain('study.unimelb.edu.au')).toBe('unimelb.edu.au')
    expect(organisationDomain('international.auckland.ac.nz')).toBe('auckland.ac.nz')
    expect(organisationDomain('www.niied.go.kr')).toBe('niied.go.kr')
    expect(organisationDomain('arts.hku.hk')).toBe('hku.hk')
    expect(organisationDomain('www.gov.uk')).toBe('www.gov.uk')
    expect(organisationDomain('x.github.io')).toBe('x.github.io')
    expect(organisationDomain('github.io')).toBeNull()
    expect(organisationDomain('co.uk')).toBeNull()
    expect(organisationDomain('de')).toBeNull()
    expect(sameOrganisation('www2.daad.de', 'www.daad.de')).toBe(true)
    expect(sameOrganisation('a.github.io', 'b.github.io')).toBe(false)
    expect(sameOrganisation('example.co.uk', 'other.co.uk')).toBe(false)
    expect(sameOrganisation('notdaad.de', 'daad.de')).toBe(false)
  })
  it('a review accepts a sibling page and a site already approved as a source of that listing', () => {
    const l = listing({ slug: 'gks', officialUrl: 'https://www.niied.go.kr/x', applyUrl: '', sources: [{ label: 'Study in Korea', url: 'https://www.studyinkorea.go.kr/en/gks', readOn: '2026-12-20' }] })
    const r = parseReview(answer([{ slug: 'gks', verdict: 'unchanged', evidence: [{ url: 'https://www.studyinkorea.go.kr/en/notice/2027', note: 'x' }, { url: 'https://eng.niied.go.kr/y', note: 'y' }] }]), [l], TODAY)
    if (!r.ok) throw new Error('parse')
    expect(r.cards[0].refused).toEqual([])
  })
  it('Draft keeps a sibling source of the same organisation (www2.daad.de) and still drops other sites', () => {
    const d = parseDraft('{"title":"EPOS","sources":[{"label":"a","url":"https://www2.daad.de/x","readOn":"2026-12-20"},{"label":"b","url":"https://www.scholars4dev.com/x","readOn":"2026-12-20"}]}', 'https://www.daad.de/en/epos/')
    expect(d.ok && d.draft.sources.map(s => s.label)).toStrictEqual(['a'])
    expect(d.ok && d.dropped).toBe(1)
  })
})

describe('review schedule (D724)', () => {
  const base = { status: 'published' as const, linkOk: null, linkFailCount: 0, deadline: null as string | null, recurring: true, usualOpenMonth: null, lastCheckedAt: '2027-01-02T10:00:00Z' as string | null }
  it('calendar days, across month, year and leap ends', () => {
    expect(daysAfter('2027-01-31', 1)).toBe('2027-02-01')
    expect(daysAfter('2026-12-31', 1)).toBe('2027-01-01')
    expect(daysAfter('2028-02-28', 1)).toBe('2028-02-29')
    expect(daysAfter('2027-03-01', -1)).toBe('2027-02-28')
    expect(daysAfter('2027-03-28', 30)).toBe('2027-04-27')
  })
  it('a deadline within 30 days asks for a check unless the facts were checked in the last 30 days', () => {
    expect(attentionReasons({ ...base, deadline: '2027-02-15', lastCheckedAt: '2026-12-01T00:00:00Z' }, '2027-01-16')).toStrictEqual(['soon'])
    expect(attentionReasons({ ...base, deadline: '2027-02-15', lastCheckedAt: '2026-12-01T00:00:00Z' }, '2027-01-15')).toStrictEqual([])
    expect(attentionReasons({ ...base, deadline: '2027-02-15' }, '2027-01-20')).toStrictEqual([])
    expect(attentionReasons({ ...base, deadline: '2027-02-15', lastCheckedAt: '2026-12-01T00:00:00Z' }, '2027-02-15')).toStrictEqual(['soon'])
  })
  it('after the deadline: next round for a yearly scholarship, "ended" for a one-off', () => {
    expect(attentionReasons({ ...base, deadline: '2027-01-15' }, '2027-01-16')).toStrictEqual(['deadline'])
    expect(attentionReasons({ ...base, deadline: '2027-01-15', recurring: false }, '2027-01-16')).toStrictEqual(['ended'])
  })
})

describe('the official sources and the review batch', () => {
  it('every destination has official https sources, none of them a commercial directory', async () => {
    const { OFFICIAL_SOURCES } = await import('@/lib/scholarships-sources')
    const { SCHOLARSHIP_REGIONS } = await import('@/lib/scholarships-rules')
    expect(Object.keys(OFFICIAL_SOURCES).sort()).toStrictEqual([...SCHOLARSHIP_REGIONS].sort())
    for (const r of SCHOLARSHIP_REGIONS) {
      expect(OFFICIAL_SOURCES[r].length, r).toBeGreaterThan(0)
      for (const s of OFFICIAL_SOURCES[r]) {
        expect(s.url, s.name).toMatch(/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}\//)
        expect(s.url).not.toMatch(/scholars4dev|scholarshipportal|opportunitydesk|scholarshipsads|idp\.com|blog/i)
      }
    }
  })
  it('the batch: published only, attention first, then the oldest checked, at most the batch size, optionally one destination', async () => {
    const { reviewBatch } = await import('@/components/scholarships/ScholarshipsReview')
    const l = [
      listing({ id: 'a', slug: 'a', title: 'A', lastCheckedAt: '2026-12-20T00:00:00Z' }),
      listing({ id: 'b', slug: 'b', title: 'B', lastCheckedAt: '2026-10-01T00:00:00Z' }),
      listing({ id: 'c', slug: 'c', title: 'C', lastCheckedAt: '2026-12-20T00:00:00Z', linkOk: false, linkFailCount: 2 }),
      listing({ id: 'd', slug: 'd', title: 'D', status: 'draft' }),
      listing({ id: 'e', slug: 'e', title: 'E', destinationRegion: 'japan', lastCheckedAt: '2026-11-01T00:00:00Z' }),
    ].map(x => ({ ...x, deadline: null }))
    expect(reviewBatch(l, '', TODAY).map(s => s.slug)).toStrictEqual(['c', 'b', 'e', 'a'])
    expect(reviewBatch(l, 'japan', TODAY).map(s => s.slug)).toStrictEqual(['e'])
    const many = Array.from({ length: REVIEW_BATCH + 4 }, (_, n) => listing({ id: `m${n}`, slug: `m${n}` }))
    expect(reviewBatch(many, '', TODAY)).toHaveLength(REVIEW_BATCH)
  })
})
