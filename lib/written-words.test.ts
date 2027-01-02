// FN1: on EthioTax a visitor may have the pages translated (Google Translate, loaded only after his choice). The translator
// reads the words of the page; what a person writes to us in a box is no word of the page and is not for it.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { expect, it } from 'vitest'
import { getAdminPath } from './middleware-logic'

const TEAM = ['content-studio', 'course-planner', 'news-desk', 'subjects', 'courses', 'scholarships', 'book'].map(d => `components/${d}/`)
const files = (dir: string): string[] => readdirSync(dir).flatMap(n => { const p = `${dir}/${n}`; return statSync(p).isDirectory() ? files(p) : p.endsWith('.tsx') && !p.endsWith('.test.tsx') ? [p] : [] })

it('every box where a visitor writes is kept from the translator', () => {
  const own = [...files('app'), ...files('components')].filter(f => !f.includes(getAdminPath()) && !TEAM.some(t => f.startsWith(t)))
  const boxes = own.flatMap(f => [...readFileSync(f, 'utf8').matchAll(/<textarea[\s>][^]{0,40}/g)].map(m => [f, m[0].startsWith('<textarea translate="no"')]))
  // SM1: and where a form or the search shows the words back. (Our own choices, such as the kind of contract, may be translated.)
  const back = own.flatMap(f => [...readFileSync(f, 'utf8').matchAll(/<(?:span|dd|p|strong|h[1-4])\b([^<>]*)>(?:&ldquo;)?\{(form\.\w+|query)\b[^\n]{0,20}/g)].filter(m => !/^form\.(?:contract_type|employmentType|applyMethod|biography)$/.test(m[2])).map(m => [f, m[2], m[1].includes('translate="no"')]))
  expect(back.length).toBeGreaterThan(12); expect(back.filter(([, , kept]) => !kept)).toEqual([])
  expect(boxes.length).toBeGreaterThan(15); expect(boxes.filter(([, kept]) => !kept)).toEqual([])
})
