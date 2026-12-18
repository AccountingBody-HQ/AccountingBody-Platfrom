// S-1c: the admin article editor, the article import screen and the article
// import's matching follow the subjects list; today's ten stay exactly as before.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { normaliseArticle, normaliseManyArticles } from './article-normaliser'
import { BUILT_IN_CATEGORY_CHOICES, categoryChoices, importCategories, subjectsFromAnswer } from './subject-choices'
import { BUILT_IN_SUBJECTS, type Subject } from './subjects-rules'

const ROOT = process.cwd()
const read = (...p: string[]) => readFileSync(path.join(ROOT, ...p), 'utf8')

// The admin folder is found, never written (the mask).
function adminFolder(): string {
  const hits = readdirSync(path.join(ROOT, 'app'), { withFileTypes: true })
    .filter(d => d.isDirectory() && existsSync(path.join(ROOT, 'app', d.name, 'layout.tsx')) &&
      read('app', d.name, 'layout.tsx').includes('requireAdmin'))
    .map(d => d.name)
  expect(hits).toHaveLength(1)
  return hits[0]
}

// The list both screens held before S-1c, written out again on purpose.
const BEFORE = [
  ['financial-accounting', 'Financial Accounting'],
  ['management-accounting', 'Management Accounting'],
  ['financial-management', 'Financial Management'],
  ['audit-assurance', 'Audit & Assurance'],
  ['taxation', 'Taxation'],
  ['business-management', 'Business Management'],
  ['economics', 'Economics'],
  ['financial-market', 'Financial Market'],
  ['cryptocurrency', 'Cryptocurrency'],
  ['tools-templates', 'Tools & Templates'],
].map(([slug, label]) => ({ slug, label }))

const ADDED: Subject = { slug: 'public-sector-accounting', kind: 'subject', name: 'Public Sector Accounting', description: 'IPSAS and government accounts.', sortOrder: 12, shown: true, hasMockExam: false, aiRules: '', market: '', fullName: '', pathway: [], colour: '' }
const HIDDEN_ADDED: Subject = { ...ADDED, slug: 'forensic-accounting', name: 'Forensic Accounting', sortOrder: 13, shown: false }
const NEW_BODY: Subject = { ...ADDED, slug: 'cipfa', kind: 'exam-body', name: 'CIPFA', sortOrder: 5 }
const withRows = (...rows: Subject[]) => [...BUILT_IN_SUBJECTS, ...rows]
const hide = (slug: string) => BUILT_IN_SUBJECTS.map(s => (s.slug === slug ? { ...s, shown: false } : s))

describe('the category buttons (editor and import screens)', () => {
  it('today\'s ten are exactly as before, in order, with the same labels', () => {
    expect([...BUILT_IN_CATEGORY_CHOICES]).toEqual(BEFORE)
  })

  it('day one: the seeded list, or no list at all, gives exactly today\'s ten', () => {
    expect(categoryChoices(null)).toEqual(BEFORE)
    expect(categoryChoices([...BUILT_IN_SUBJECTS])).toEqual(BEFORE)
    expect(categoryChoices([...BUILT_IN_SUBJECTS], 'taxation')).toEqual(BEFORE)
    expect(categoryChoices([])).toEqual(BEFORE)
  })

  it('a renamed built-in subject keeps its label here (the stored title stays as before)', () => {
    const renamed = BUILT_IN_SUBJECTS.map(s => (s.slug === 'taxation' ? { ...s, name: 'Tax and VAT' } : s))
    expect(categoryChoices(renamed)).toEqual(BEFORE)
  })

  it('a subject added in admin comes after today\'s ten, in its order, under its name', () => {
    const later = { ...ADDED, slug: 'ifrs-17', name: 'IFRS 17', sortOrder: 20 }
    expect(categoryChoices(withRows(later, ADDED))).toEqual([...BEFORE, { slug: ADDED.slug, label: ADDED.name }, { slug: 'ifrs-17', label: 'IFRS 17' }])
  })

  it('a hidden subject is not offered, unless the article already has it', () => {
    expect(categoryChoices(withRows(HIDDEN_ADDED)).map(c => c.slug)).not.toContain(HIDDEN_ADDED.slug)
    expect(categoryChoices(withRows(HIDDEN_ADDED), HIDDEN_ADDED.slug).at(-1)).toEqual({ slug: HIDDEN_ADDED.slug, label: HIDDEN_ADDED.name })
    expect(categoryChoices(hide('cryptocurrency')).map(c => c.slug)).not.toContain('cryptocurrency')
    expect(categoryChoices(hide('cryptocurrency'), 'cryptocurrency')).toEqual(BEFORE)
  })

  it('exam bodies and the Mock Exams row are never a category', () => {
    const slugs = categoryChoices(withRows(NEW_BODY)).map(c => c.slug)
    for (const s of ['acca', 'cima', 'icaew', 'aat', 'cipfa', 'mock-exams']) expect(slugs).not.toContain(s)
  })

  it('reads the admin route\'s answer, leaving out rows out of shape', () => {
    expect(subjectsFromAnswer({ subjects: [{ ...ADDED, notes: null }, { slug: 'x' }, null] })).toEqual([{ ...ADDED, notes: null }])
    expect(subjectsFromAnswer({ error: 'no' })).toBeNull()
    expect(subjectsFromAnswer(null)).toBeNull()
  })
})

describe('the article import matches the list', () => {
  const imp = (category: unknown, list = importCategories(withRows(ADDED, HIDDEN_ADDED)), extra: Record<string, unknown> = {}) =>
    normaliseArticle(JSON.stringify({ title: 'A note', content: '<p>Body</p>', category, ...extra }), list)

  it('day one: every input reads exactly as before with the seeded list', () => {
    const inputs: unknown[] = [
      'fa', 'FA', 'ma', 'fm', 'aa', 'audit', 'audit & assurance', 'tax', 'TX', 'taxation', 'Tax', 'bm', 'eco', 'crypto', 'tools',
      'financial markets', 'Tools and Templates', 'Audit and Assurance', 'Financial Accounting', 'management-accounting',
      'Mock Exams', 'mock-exams', 'ACCA', 'Public Sector Accounting', 'something new', '', '  ', 42,
    ]
    for (const c of inputs) {
      expect([c, normaliseArticle(JSON.stringify({ title: 'T', content: '<p>x</p>', category: c }), importCategories([...BUILT_IN_SUBJECTS]))])
        .toEqual([c, normaliseArticle(JSON.stringify({ title: 'T', content: '<p>x</p>', category: c }))])
    }
    const withTitle = JSON.stringify({ title: 'T', content: '<p>x</p>', subject: 'fa', category_name: 'My title' })
    expect(normaliseArticle(withTitle, importCategories([...BUILT_IN_SUBJECTS]))).toEqual(normaliseArticle(withTitle))
    const many = JSON.stringify([{ title: 'A', content: '<p>x</p>', category: 'fa' }, { title: 'B', content: '<p>y</p>', category: 'nope' }])
    expect(normaliseManyArticles(many, importCategories([...BUILT_IN_SUBJECTS]))).toEqual(normaliseManyArticles(many))
  })

  it('an added subject is matched by its address and by its name, titled with its name', () => {
    for (const c of ['public-sector-accounting', 'Public Sector Accounting', 'public sector accounting']) {
      const r = imp(c)
      expect(r.article).toMatchObject({ category: ADDED.slug, category_title: ADDED.name })
      expect(r.warnings.some(w => w.includes('did not match'))).toBe(false)
    }
    expect(imp('Public Sector Accounting').changes).toContain(`Normalised category 'Public Sector Accounting' → '${ADDED.slug}'`)
  })

  it('a hidden subject, an exam body and the Mock Exams row are not matched', () => {
    expect(imp('Forensic Accounting').warnings).toContain("category 'Forensic Accounting' did not match any known category slug — stored as-is")
    expect(imp('CIPFA', importCategories(withRows(NEW_BODY))).warnings.some(w => w.includes('did not match'))).toBe(true)
    expect(imp('Mock Exams').warnings.some(w => w.includes('did not match'))).toBe(true)
  })

  it('a built-in name or short form wins over a list name that reads the same; a renamed built-in is matched by its new name and keeps its title', () => {
    const clash = { ...ADDED, slug: 'tax-planning', name: 'Tax' }
    expect(imp('Tax', importCategories(withRows(clash))).article.category).toBe('taxation')
    expect(imp('tax-planning', importCategories(withRows(clash))).article.category).toBe('tax-planning')
    const renamed = BUILT_IN_SUBJECTS.map(s => (s.slug === 'taxation' ? { ...s, name: 'Tax and VAT' } : s))
    expect(imp('Tax and VAT', importCategories(renamed)).article).toMatchObject({ category: 'taxation', category_title: 'Taxation' })
  })

  it('without a list (the Content Studio until S-1d) nothing changes', () => {
    expect(normaliseArticle(JSON.stringify({ title: 'T', content: '<p>x</p>', category: 'Public Sector Accounting' })).warnings.some(w => w.includes('did not match'))).toBe(true)
  })
})

describe('the screens and the import route use the list', () => {
  const admin = adminFolder()

  it('the editor and the import screen keep no copy of the categories and read the list', () => {
    for (const file of [['articles', '[articleId]', 'page.tsx'], ['articles', 'import', 'page.tsx']]) {
      const src = read('app', admin, ...file)
      expect(src).not.toContain('KNOWN_CATEGORIES')
      expect(src).not.toContain("'Audit & Assurance'")
      expect(src).toContain("import { categoryChoices, examBodyChoices } from '@/lib/subject-choices'")
      // TP-1: the article editor reads the same answer with its topics (useSubjectsAndTopics).
      expect(src.includes(`useSubjectsList('/api/${admin}/subjects')`) || src.includes(`const { subjects, topics } = useSubjectsAndTopics('/api/${admin}/subjects')`)).toBe(true)
    }
    expect(read('app', admin, 'articles', '[articleId]', 'page.tsx')).toContain("categoryChoices(subjects, article.category ?? '').map(cat => (")
    const imp = read('app', admin, 'articles', 'import', 'page.tsx')
    expect(imp).toContain("const choices = categoryChoices(subjects, result?.article.category ?? '')")
    expect(imp).toContain('const selectedCategory = choices.find(c => c.slug === metaCategory)')
  })

  it('the list is read without note counts, through adminFetch', () => {
    const hook = read('components', 'subjects', 'use-subjects-list.ts')
    expect(hook).toContain('adminFetch(`${apiUrl}?counts=no`)')
    expect(read('app', 'api', admin, 'subjects', 'route.ts')).toContain("return handleSubjectsList({ counts: new URL(req.url).searchParams.get('counts') !== 'no' })")
  })

  it('the import route matches the list (the built-in list when it cannot be read)', () => {
    expect(read('app', 'api', admin, 'articles', 'import', 'route.ts'))
      .toContain('normaliseArticle(rawJson, importCategories(await readSubjects()))')
  })
})

describe('S-1b review items fixed as we go (S-1c)', () => {
  it('the top letter row is a labelled nav too, so screen readers can tell the two rows apart', () => {
    const page = read('app', 'study', '[category]', 'page.tsx')
    // ET-H2 (D597): the top row also carries id="letters" (the subject pages' list anchor) and scroll-mt-16
    expect(page).toContain('<nav id="letters" aria-label="Letters, top" className="scroll-mt-16 sticky top-16 z-20 bg-white border-b border-slate-200 shadow-sm">')
    expect(page).toContain('<nav aria-label="Letters" className="bg-white border-t border-slate-200">')
    expect(page).not.toContain('<div className="sticky top-16')
  })

  it('the Subjects screen\'s "type fixed" line takes the admin colour, and the comment names the real icons file', () => {
    expect(read('components', 'subjects', 'SubjectsAdmin.tsx')).toContain('<p className="text-sm pb-6" style={{ color: ADMIN_COLORS.text }}>{W.typeFixed(form.kind)}</p>')
    const lib = read('lib', 'study-subjects.ts')
    expect(lib).toContain('components/study/subject-icons.tsx')
    expect(lib).not.toContain('SubjectIcon.tsx')
    expect(existsSync(path.join(ROOT, 'components', 'study', 'subject-icons.tsx'))).toBe(true)
  })
})
