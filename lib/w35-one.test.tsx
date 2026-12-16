// W3-5 (D570): the free courses pages — ETICPA level brackets off course titles on Accounting Body (D318),
// honest "why" lines, the standard page header, "1 lesson" not "1 lessons", no plain YouTube frame before the
// consent-gated player (MV-2), and room on phones for the fixed "Course Contents" bar.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { courseTitleFor, countLabel } from '@/lib/course-display'

const read = (p: string) => readFileSync(p, 'utf8')

describe('course titles by brand', () => {
  it('Accounting Body drops the ETICPA level bracket; EthioTax keeps the title as stored', () => {
    expect(courseTitleFor('Introduction to Accounting (ETICPA ATQ Level 1)', false)).toBe('Introduction to Accounting')
    expect(courseTitleFor('Management Accounting (ATQ Level 2)', false)).toBe('Management Accounting')
    expect(courseTitleFor('Assurance, Controls & Ethics (ETICPA ATQ Level 2)', false)).toBe('Assurance, Controls & Ethics')
    expect(courseTitleFor('Introduction to Accounting (ETICPA ATQ Level 1)', true)).toBe('Introduction to Accounting (ETICPA ATQ Level 1)')
    expect(courseTitleFor('Bookkeeping Essentials: Recording Financial Transactions', false)).toBe('Bookkeeping Essentials: Recording Financial Transactions')
    expect(courseTitleFor('Cash (Part 1)', false)).toBe('Cash (Part 1)')
    expect(courseTitleFor('(ETICPA ATQ Level 1)', false)).toBe('(ETICPA ATQ Level 1)')
  })
  it('counts read naturally', () => {
    expect([countLabel(1, 'lesson', 'lessons'), countLabel(0, 'lesson', 'lessons'), countLabel(18, 'lesson', 'lessons')]).toEqual(['1 lesson', '0 lessons', '18 lessons'])
  })
})

describe('the pages', () => {
  const list = read('app/free-courses/page.tsx')
  const course = read('app/free-courses/[slug]/page.tsx')
  const lesson = read('app/free-courses/[slug]/learn/[lessonSlug]/page.tsx')
  it('the courses page: standard header, honest lines, titles by brand', () => {
    expect(list).toContain('<PageHeader')
    expect(list).toContain("{ title: 'Practise as you learn',             body: 'Test yourself on any topic in our free bank of exam-standard practice questions.' },")
    expect(list).toContain("{ title: 'Free forever',                      body: 'Every course and lesson is free. No paywall, no credit card.' },")
    expect(list).toContain('Your progress is saved on this device.')
    expect(list).not.toContain('Each lesson ends with MCQs')
    expect(list).not.toContain('Updated every exam sitting')
    expect(list).not.toContain('Built-in practice questions')
    expect(list).toContain('{courseTitleFor(course.title, isEthioTax)}')
  })
  it('the course page: titles by brand, "Free Courses" breadcrumb, natural counts', () => {
    expect(course).toContain('const title        = courseTitleFor(course.title, isEthioTax)')
    expect(course).toContain('>Free Courses</Link>')
    expect(course).not.toMatch(/\{chapter\.lessons\?\.length \?\? 0\} lessons/)
  })
  it('the lesson page: no plain video frame; titles by brand', () => {
    expect(lesson).not.toContain('<iframe')
    expect(lesson).toContain('const courseTitle = courseTitleFor(course.title, isEthioTax)')
  })
  it('phones leave room for the fixed Course Contents bar', () => {
    expect(read('components/course/MobileNavDrawer.tsx')).toContain('data-course-mobile-bar=""')
    expect(read('app/globals.css')).toContain('body:has([data-course-mobile-bar]) { padding-bottom: calc(4.5rem + env(safe-area-inset-bottom)); }')
  })
})
