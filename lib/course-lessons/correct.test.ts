// The pure parts of a correction (release CS5): the texts of every kind of block and their places, other words in the
// same places, a sentence's place, and migrations/0075, which saves a correction.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { Block, Finding } from '@/lib/content-engine'
import { BLOCK_FIELDS, blocksToText, validateBlocks } from '@/lib/content-engine/blocks'
import { ONE_OF_EACH } from '@/lib/content-engine/fixtures/blocks'
import { amountOf, blockAt, copiedWords, faultOf, fieldsOf, marksInWords, marksMoved, nearlyCopied, newFindings, copiedAnew, holdsMark, placesOf, wholeText, samePlaces, valuesOf, withBlock, withWords } from './correct'

const ENTRY: Block = { type: 'journal_entry', title: 'The sale', lines: [{ account: 'Bank', debit: 1200, credit: null }, { account: 'Revenue', debit: null, credit: 1200 }] }

describe('the texts of a block', () => {
  it('names every text of every kind of block once, and the same words put back give the same block', () => {
    expect(new Set(ONE_OF_EACH.map(b => b.type)).size).toBe(Object.keys(BLOCK_FIELDS).length)
    for (const block of ONE_OF_EACH) {
      const fields = fieldsOf(block)
      expect(new Set(fields.map(f => f.path)).size).toBe(fields.length)
      // Every word of the block stands in one of its fields.
      const all = fields.map(f => f.value).join(' ')
      for (const line of blocksToText([block]).split(/\s+/)) expect(all).toContain(line)
      expect(withWords(block, valuesOf(block))).toEqual({ ok: true, block })
      // Each field can be written over, by itself, and the block stays well formed.
      for (const f of fields) {
        const made = withWords(block, { ...valuesOf(block), [f.path]: f.kind === 'debit' || f.kind === 'credit' ? f.value : `Put right, ${f.path}` })
        expect(made.ok && (f.kind === 'debit' || f.kind === 'credit' || fieldsOf(made.block).find(x => x.path === f.path)?.value === `Put right, ${f.path}`)).toBe(true)
        expect(made.ok && validateBlocks([made.block], 'x').findings).toEqual([])
      }
    }
  })

  it('takes both sides of an entry in one go, reads amounts as a person writes them, and refuses what is none', () => {
    const v = valuesOf(ENTRY)
    expect(v).toEqual({ title: 'The sale', 'lines.0.account': 'Bank', 'lines.0.debit': '1200', 'lines.0.credit': '', 'lines.1.account': 'Revenue', 'lines.1.debit': '', 'lines.1.credit': '1200' })
    const made = withWords(ENTRY, { ...v, 'lines.0.debit': '1,250.50', 'lines.1.credit': ' 1250.5 ' })
    expect(made).toEqual({ ok: true, block: { ...ENTRY, lines: [{ account: 'Bank', debit: 1250.5, credit: null }, { account: 'Revenue', debit: null, credit: 1250.5 }] } })
    expect(['1200', '1,200', '0.5', '', '1,20', '£5', '-5', '1.234', '1e5'].map(amountOf)).toEqual([1200, 1200, 0.5, null, undefined, undefined, undefined, undefined, undefined])
    expect(withWords(ENTRY, { ...v, 'lines.0.debit': 'about 5' })).toEqual({ ok: false, why: 'amount' })
  })

  it('says what is wrong with a block of other words: a sign of HTML, sides that are not equal, a text too long', () => {
    const p = (text: string): Block => ({ type: 'paragraph', text })
    expect([faultOf(p('Fine.')), faultOf(p('5 < 6')), faultOf(p('x'.repeat(1201))), faultOf(p('x'.repeat(1200))), faultOf(ENTRY)]).toEqual([null, 'markup', 'long', null, null])
    const v = valuesOf(ENTRY)
    for (const now of [{ ...v, 'lines.0.debit': '1300' }, { ...v, 'lines.0.credit': '1200' }, { ...v, 'lines.0.debit': '' }]) { const made = withWords(ENTRY, now); expect(made.ok && faultOf(made.block)).toBe('balance') }
  })

  it('leaves a text that was not touched letter for letter, makes one line of one that was, and refuses an empty one', () => {
    const list: Block = { type: 'list', style: 'bullet', items: ['One  with two spaces', 'Two'] }
    expect(withWords(list, { 'items.0': 'One  with two spaces', 'items.1': ' Two,\n put right ' })).toEqual({ ok: true, block: { ...list, items: ['One  with two spaces', 'Two, put right'] } })
    expect(withWords(list, { 'items.0': '  \n', 'items.1': 'Two' })).toEqual({ ok: false, why: 'empty' })
    // The block given in is never changed.
    expect(list.items[1]).toBe('Two')
  })

  it('takes exactly the places of the block, each a text', () => {
    const f = fieldsOf(ENTRY)
    expect([samePlaces(valuesOf(ENTRY), f), samePlaces({ ...valuesOf(ENTRY), more: 'x' }, f), samePlaces({ title: 'x' }, f), samePlaces({ ...valuesOf(ENTRY), title: 7 }, f), samePlaces(null, f), samePlaces([], f)]).toEqual([true, false, false, false, false, false])
  })
})

describe('where a sentence stands, and the lesson with one block in place of another', () => {
  const p = (text: string): Block => ({ type: 'paragraph', text })
  const sections = [{ id: 'teaching', blocks: [p('Goods wait. They tie up cash [s1]. Then they go.'), p('They tie up  cash [s1].')] }, { id: 'practice', blocks: [p('They tie up cash [s1].')] }]
  it('finds the first block of the section that holds the sentence, spaces aside, and says when none does', () => {
    expect([placesOf(sections, 'teaching', 'They tie up cash [s1].'), placesOf(sections, 'teaching', 'Then they go.'), placesOf(sections, 'practice', 'Goods wait.'), placesOf(sections, 'nowhere', 'Goods wait.'), placesOf(sections, 'teaching', ' ')]).toEqual([[0, 1], [0], [], [], []])
    expect(placesOf([{ id: 'teaching', blocks: [p('Other.'), p('They  tie up cash [s1].')] }], 'teaching', 'They tie up cash [s1].')).toEqual([1])
  })
  it('CS7: a sentence that is a piece of a longer one is not taken for it, unless it stands nowhere by itself', () => {
    const long = p('Stores say that goods wait. Later on, goods wait for weeks.'), own = p('First this: “Goods wait.” Goods wait.')
    expect(placesOf([{ id: 't', blocks: [long, own] }], 't', 'Goods wait.')).toEqual([1])
    expect(placesOf([{ id: 't', blocks: [p('In most shops Goods wait.'), own] }], 't', 'Goods wait.')).toEqual([1])
    expect(placesOf([{ id: 't', blocks: [p('Goods waiting cost money.'), p('Goods wait')] }], 't', 'Goods wait')).toEqual([1])
    expect(placesOf([{ id: 't', blocks: [long, p('Nothing.')] }], 't', 'goods wait')).toEqual([0])
    expect(placesOf([{ id: 't', blocks: [p('x (Goods wait.) y'), p('Ongoods wait.')] }], 't', 'Goods wait.')).toEqual([0])
    // E1: a check reads a mistake with its label, a check made before E1 without it; both find their block.
    const slip = { type: 'common_mistake' as const, mistake: 'The invoice decides.', correction: 'The work decides.' }
    expect([placesOf([{ id: 't', blocks: [p('Other.'), slip] }], 't', 'Common mistake: The invoice decides.'), placesOf([{ id: 't', blocks: [p('Other.'), slip] }], 't', 'The invoice decides.')]).toEqual([[1], [1]])
  })
  it('puts ONE block in the place of another and leaves the rest', () => {
    const after = withBlock(sections, 'teaching', 1, p('New.'))
    expect(after).toEqual([{ id: 'teaching', blocks: [sections[0].blocks[0], p('New.')] }, sections[1]])
    expect([withBlock(sections, 'teaching', 2, p('x')), withBlock(sections, 'teaching', -1, p('x')), withBlock(sections, 'none', 0, p('x')), withBlock(null, 'teaching', 0, p('x'))]).toEqual([null, null, null, null])
    expect([blockAt(sections, 'practice', 0), blockAt(sections, 'practice', 1), blockAt([{ id: 'practice', blocks: [{ type: 'none' }] }], 'practice', 0)]).toEqual([p('They tie up cash [s1].'), null, null])
  })
  it('says which marks a correction drops or adds', () => {
    expect(marksMoved(sections, [{ id: 'teaching', blocks: [p('Cash [s2].')] }])).toEqual({ gone: ['s1'], added: ['s2'] })
    expect(marksInWords(['s1', 's2'])).toBe('[s1], [s2]')
    expect(marksMoved(sections, [{ id: 'teaching', blocks: [p('Cash [s1].')] }])).toEqual({ gone: [], added: [] })
  })
  it('does not lay at the correction’s door what the lesson had before it', () => {
    const f = (check: string, message: string, path: string, severity = 'error') => ({ check, message, path, severity }) as Finding
    expect(newFindings([f('a', '1 word too many', 'x')], [f('a', '2 words too many', 'x'), f('a', 'New', 'y'), f('b', 'Other', 'x', 'warning')], 'error')).toEqual(['New'])
    // CS7: one old fault of a kind opens the door to no other of it.
    expect(newFindings([f('t', 'The term "cash" is missing [s1].', 'x')], [f('t', 'The term "cash" is missing [s1].', 'x'), f('t', 'The term "stock" is missing [s1].', 'x'), f('t', 'The term "cash" is missing [s2].', 'x')], 'error')).toHaveLength(2)
    expect(newFindings([f('b', 'Old', 'x', 'warning')], [f('b', 'Old', 'x', 'warning'), f('b', 'Other', 'x', 'warning')], 'warning')).toEqual(['Other'])
  })
})

describe('CS7: what a correction may not copy', () => {
  const words = (n: number, from = 0) => Array.from({ length: n }, (_, i) => `word${from + i}`).join(' ')
  it('a long run, or the whole of a short passage, of any text given, that was not there before; the name of the text comes back', () => {
    const from = [{ title: 'Short', passage: words(12, 500) }, { title: 'Tiny', passage: words(11, 700) }, { title: 'Long', passage: words(200) }]
    expect(copiedAnew('', `Before ${words(25)} after`, from)).toBe('Long'); expect(copiedAnew('', words(24), from)).toBeNull()
    expect(copiedAnew('', words(12, 500), from)).toBe('Short'); expect(copiedAnew('', words(11, 700), from)).toBeNull()
    // It stood there before: not laid at the correction's door.
    expect(copiedAnew(words(30), `${words(30)} more`, from)).toBeNull(); expect(copiedAnew(words(30), `${words(30)} ${words(12, 500)}`, from)).toBe('Short')
  })
  it('more than a quarter of a long passage in pieces', () => {
    const passage = words(200), pieces = (n: number) => Array.from({ length: n }, (_, i) => words(14, i * 20)).join(' and then ')
    expect([copiedAnew('', pieces(9), [{ title: 'L', passage }]), copiedAnew('', pieces(3), [{ title: 'L', passage }])]).toEqual(['L', null])
  })
  it('P1Z: a text that copied before may stay, and may not copy more; a passage of forty words is held like the gate holds it', () => {
    const passage = words(200), from = [{ title: 'L', passage }]
    expect([copiedAnew(words(30), `${words(30)} ${words(26, 100)}`, from), copiedAnew(words(30), `${words(20)} other words`, from), copiedAnew(words(30), `${words(38)}`, from)]).toEqual(['L', null, 'L'])
    const small = [{ title: 'S', passage: words(60) }]
    expect([copiedAnew('', `${words(14)} so ${words(14, 30)}`, small), copiedAnew('', words(22), small), copiedAnew('', `${words(14)} so ${words(14, 20)}`, [{ title: 'S', passage: words(39) }])]).toEqual(['S', null, null])
    expect([copiedWords(`${words(8)} x ${words(9, 50)}`, passage, 8), copiedWords(words(7), passage, 8)]).toEqual([17, 0])
  })
  it('P1Z: a long run that is no copying yet is pointed out, when it was not there before', () => {
    const from = [{ title: 'L', passage: words(200) }]; expect([nearlyCopied('', words(24), from), nearlyCopied(words(24), `${words(24)} so`, from), nearlyCopied('', words(7), from)]).toEqual(['L', null, null])
  })
  it('reads the whole lesson and its short summary as one text, and knows a mark', () => {
    expect(wholeText([{ id: 'a', blocks: [{ type: 'paragraph', text: 'One.' }] }, { id: 'b', blocks: [{ type: 'list', style: 'bullet', items: ['Two.', 'Three.'] }] }], 'Short.')).toMatch(/^Short\.\nOne\.\n[\s\S]*Two\.[\s\S]*Three\./)
    expect(['Cash [s1].', 'Cash (S 2)', 'Cash [s1, s2]', 'IFRS S1', 'days (stock)', '[sic]'].map(holdsMark)).toEqual([true, true, true, false, false, false])
    // P1Z: a section of an Act is no mark.
    expect(['the time limits (s 19 TMA 1970)', '(s 455 CTA 2010)', 'so (s1, s2)', '(s1; s2)', '(s 3 and s 4)'].map(holdsMark)).toEqual([false, false, true, true, true])
  })
})

describe('migrations/0076_course_summary_signed.sql', () => {
  const SQL = readFileSync('migrations/0076_course_summary_signed.sql', 'utf8')
  it('replaces one function, changes no row by itself, and stops on a second run or on another shape', () => {
    expect(SQL.match(/^CREATE [^(]*/gm)).toEqual(['CREATE OR REPLACE FUNCTION public.course_state_stamp'])
    expect(SQL.replace(/\$fn\$[\s\S]*?\$fn\$/, '')).not.toMatch(/^\s*(UPDATE|INSERT|DELETE|DROP|ALTER|GRANT|REVOKE) /m)
    expect(SQL).toContain("IS DISTINCT FROM '7c7a1999f837bfd5e3af18d49cebb903' THEN RAISE EXCEPTION 'c76_stop:")
    expect(SQL).toContain('jsonb_build_array(cl.lesson_key, a.excerpt, a.ai_summary)')
    const body = (/\$fn\$([\s\S]*?)\$fn\$/.exec(SQL) as RegExpExecArray)[1]
    expect(SQL).toContain(`IS DISTINCT FROM '${createHash('md5').update(body).digest('hex')}' THEN RAISE EXCEPTION 'c76_check_failed: the function is not as designed'`)
  })
})

describe('migrations/0075_course_lesson_correct.sql', () => {
  const SQL = readFileSync('migrations/0075_course_lesson_correct.sql', 'utf8')
  it('makes one function, changes no row by itself, and stops on a second run', () => {
    expect(SQL.match(/^CREATE /gm)).toEqual(['CREATE '])
    expect(SQL.replace(/\$fn\$[\s\S]*?\$fn\$/, '')).not.toMatch(/^\s*(UPDATE|INSERT|DELETE|DROP|ALTER) /m)
    expect(SQL).toContain('(already applied)')
    expect(SQL).toContain('NOT APPLIED when this file was committed')
  })
  it('refuses a published course, a lesson that is no draft and a text that changed meanwhile, and touches neither the title, the sources nor the status', () => {
    const body = (/\$fn\$([\s\S]*?)\$fn\$/.exec(SQL) as RegExpExecArray)[1]
    expect(body).toContain("IF live IS NOT NULL THEN RAISE EXCEPTION 'a published course stands still: take it back first' USING ERRCODE = 'CS004'")
    expect(body).toContain("a.status = 'lesson-draft'")
    expect(body).toContain('a.content_blocks = p_was AND a.ai_summary IS NOT DISTINCT FROM p_was_summary')
    expect(Array.from(body.matchAll(/\b([a-z_]+) = \(?p_item/g), m => m[1])).toEqual(['content', 'content_blocks', 'excerpt', 'ai_summary', 'read_time', 'quality_score'])
  })
  it('is the server’s alone', () => {
    expect(SQL).toContain('FROM PUBLIC, anon, authenticated;')
    expect(SQL).toContain('TO service_role;')
  })
})
