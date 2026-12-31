// The admin menu stands in the owner's own order (his message of 29 Dec 2026, 09:09).
import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const app = join(process.cwd(), 'app')
const shell = readdirSync(app).map((d) => join(app, d, 'AdminShell.tsx')).filter((f) => existsSync(f))
const ORDER = ['Command Centre', 'Submissions', 'Candidates', 'Employers', 'Providers', 'Jobs', 'Jobs & Firms', 'Subscribers', 'Newsletter', 'Content Studio', 'Articles', 'Questions', 'Courses', 'Subjects', 'AB Press', 'Scholarships', 'Personal data', 'Recycle bin', 'Settings']

describe('the admin menu', () => {
  it('has exactly these entries, in this order', () => {
    expect(shell).toHaveLength(1)
    const source = readFileSync(shell[0], 'utf8')
    const entries = Array.from(source.matchAll(/^\s+\{ href: '[^']+',.*label: '([^']+)'/gm)).map((m) => m[1])
    expect(entries).toEqual(ORDER)
  })
})
