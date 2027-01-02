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
  expect(boxes.length).toBeGreaterThan(15); expect(boxes.filter(([, kept]) => !kept)).toEqual([])
})
