// cl7: a head of an object behind a comment sign. The look took everything from `%` to the line's end for a comment and stepped
// over it; a reader that the file's table leads straight to the head never sees the `%`. Both readings now go on, in one pass.
import { describe, expect, it } from 'vitest'
import { pdfActs } from './course-file-look'
import { pdfOf } from './course-file-fixtures'

const CATALOG = '<< /Type /Catalog /Pages 2 0 R /OpenAction 8 0 R >>', PAGES = '<< /Type /Pages /Kids [] /Count 0 >>', SCRIPT = '<< /S /JavaScript /JS (app.alert(1)) >>'
const inStream = (text: string) => pdfActs(pdfOf([CATALOG, PAGES, { dict: '/Type /XObject', stream: text }]))
const timed = <T>(ms: number, work: () => T): T => { const from = Date.now(), out = work(); expect(Date.now() - from).toBeLessThan(ms); return out }

describe('a head behind a comment sign', () => {
  it.each(['1%8 0 obj', '1 %2%8 0 obj', '1%8 %c\n0 obj', '1%8 0obj', '1%%8 0. obj', '1 % x 8 0 obj', '9%1%2%3%8 0 obj', '10% of 3 obj'])('%j is a head in a stream', text => {
    expect(inStream(`${text} ${SCRIPT}`)).toBeNull()
  })
  it('in a text in brackets and in angle brackets too; and a real comment between the number and the word still counts', () => {
    expect(pdfActs(pdfOf([CATALOG, PAGES, `<< /Note (1%8 0 obj ${SCRIPT.replace(/[()]/g, '')}) >>`]))).toBeNull()
    expect(pdfActs(pdfOf([CATALOG, PAGES, '<< /A <1%8 0 obj 00> >>']))).toBeNull()
    for (const text of ['8 0 %c\nobj', '8 %a\n0 %b\r\nobj', `8 0 %${'c'.repeat(500)}\nobj`]) expect(inStream(`${text} ${SCRIPT}`)).toBeNull()
  })
  it('signs that hold no head are none, with or without a comment sign', () => {
    for (const text of ['1%8 0 R', '50% of 7 objects', '1% obj', '1%obj', '8 0 % obj', '100%', '7 0 x % obj', '5%\nobjects', 'x %c\nobj ', '%\nobj ']) expect([text, inStream(text)]).toEqual([text, false])
    expect(inStream('5%\nobj ')).toBeNull()
  })
  it('both readings are one pass on the worst files for them', () => {
    expect(timed(4_000, () => inStream('1%'.repeat(2_000_000)))).toBe(false)
    expect(timed(4_000, () => inStream('1 %1 1%.\n'.repeat(450_000)))).toBe(false)
    expect(timed(4_000, () => inStream('1%1 '.repeat(1_000_000)))).toBe(false)
    expect(timed(4_000, () => inStream('+ - . 1 % 2 % \r'.repeat(270_000) + 'x'))).toBe(false)
  })
})
