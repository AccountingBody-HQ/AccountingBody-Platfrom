// The owner's rule (28 December 2026, D1178; 2 January 2027): nothing a visitor reads speaks of AI. The pages and parts of the
// team's own area are left out; comments in the code are no words of a page.
import { readFileSync, readdirSync, statSync } from 'fs'
import { join } from 'path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import { getAdminPath } from './middleware-logic'

const TEAM = getAdminPath(), WORDS = /\bAI\b|\bA\.I\.|artificial intelligence|\bClaude\b|ChatGPT|Anthropic|OpenAI|machine-generated/i
/** Folders and files that only the signed-in team sees. */
const TEAM_ONLY = new RegExp(`^(?:app/(?:api/)?${TEAM}(?:-login|-auth|-logout)?/|app/api/|components/(?:${TEAM}|content-studio|course-planner|news-desk|newsletter|scholarships|subjects)/)`)
function files(dir: string): string[] { return readdirSync(join(process.cwd(), dir)).flatMap(n => { const p = `${dir}/${n}`; return n.startsWith('.') ? [] : statSync(join(process.cwd(), p)).isDirectory() ? files(p) : /\.tsx?$/.test(n) && !/\.test\.tsx?$/.test(n) ? [p] : [] }) }
/** The texts of a file: what stands between tags and inside quotation marks, never a comment or a name of the code. */
function texts(file: string, source: string): string[] {
  const out: string[] = [], tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const visit = (n: ts.Node): void => { if (ts.isImportDeclaration(n)) return; if (ts.isJsxText(n) || ts.isStringLiteralLike(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) out.push(n.text); ts.forEachChild(n, visit) }
  visit(tree); return out
}
describe('the words a visitor reads', () => {
  it('no public page or part speaks of AI', () => {
    const seen = [...files('app'), ...files('components')].filter(f => !TEAM_ONLY.test(f)); expect(seen.length).toBeGreaterThan(150)
    expect(seen.flatMap(f => texts(f, readFileSync(join(process.cwd(), f), 'utf8')).filter(t => WORDS.test(t)).map(t => `${f.replace(TEAM, '[team]')}: ${t.trim().slice(0, 80)}`))).toEqual([])
  })
  it('the rule sees a word in a tag, a quotation and a template, and passes over a comment', () => {
    expect(texts('x.tsx', '// AI\nconst a = `b ${c} by AI`; const d = <p>With AI</p>; const e = "AI"').filter(t => WORDS.test(t))).toHaveLength(3)
  })
})
