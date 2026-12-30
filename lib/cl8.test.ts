// cl8: two bytes that Chrome's reader takes for white space (0x80 and 0xFF), and the letter of a power of ten inside a number.
// The look knew neither, so `8`, 0x80, `0`, 0x80, `obj` was a head for Chrome and none for the look.
import { describe, expect, it } from 'vitest'
import { pdfActs } from './course-file-look'
import { packedObjects, pdfOf } from './course-file-fixtures'

const CATALOG = '<< /Type /Catalog /Pages 2 0 R /OpenAction 8 0 R >>', PAGES = '<< /Type /Pages /Kids [] /Count 0 >>', SCRIPT = '<< /S /JavaScript /JS (app.alert(1)) >>'
const A = String.fromCharCode(0x80), B = String.fromCharCode(0xff)
const inStream = (text: string) => pdfActs(pdfOf([CATALOG, PAGES, { dict: '/Type /XObject', stream: text }]))
const timed = <T>(ms: number, work: () => T): T => { const from = Date.now(), out = work(); expect(Date.now() - from).toBeLessThan(ms); return out }
const bytesOf = (text: string) => new Uint8Array(Buffer.from(text, 'latin1'))

describe("the two bytes that Chrome's reader takes for spaces", () => {
  it.each([[A, A], [B, B], [A, B], [' ', A], [B, ' '], [A + A, B + '\n'], [A, '']])('a head parted by them is a head in a stream', (one, two) => {
    expect(inStream(`8${one}0${two}obj ${SCRIPT}`)).toBeNull()
  })
  it('each of them ends the word too: `obj` with one behind it is a head', () => {
    for (const end of [A, B]) expect(inStream(`8 0 obj${end}${SCRIPT}`)).toBeNull()
  })
  it('in a text in brackets, in angle brackets and in a comment too', () => {
    for (const s of [A, B]) {
      expect(pdfActs(pdfOf([CATALOG, PAGES, `<< /Note (8${s}0${s}obj) >>`]))).toBeNull()
      expect(pdfActs(pdfOf([CATALOG, PAGES, `<< /A <8${s}0${s}obj 00> >>`]))).toBeNull()
      expect(pdfActs(pdfOf([CATALOG, PAGES, `<< /A 1 >> %8${s}0${s}obj`]))).toBeNull()
    }
  })
  it('the word stream behind one of them is the word stream: packed objects behind it are unpacked and read', () => {
    const packed = packedObjects(SCRIPT), body = Buffer.from(packed.stream)
    for (const s of [A, B]) {
      const file = Buffer.concat([Buffer.from(`%PDF-1.7\n1 0 obj\n${CATALOG}\nendobj\n2 0 obj\n${PAGES}\nendobj\n3 0 obj\n<< ${packed.dict} /Length ${body.length} >>${s}stream\n`, 'latin1'), body, Buffer.from('\nendstream\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n', 'latin1')])
      expect(pdfActs(new Uint8Array(file))).toBe(true)
      expect(pdfActs(bytesOf(`%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n3 0 obj\n<< /Length 4 >>${s}stream${s}abcd\nendstream\nendobj\n`))).toBeNull()
    }
  })
  it('a name that acts, parted from the next word by one of them, is still seen', () => {
    for (const s of [A, B]) expect(pdfActs(pdfOf([CATALOG, PAGES, `<<${s}/S${s}/JavaScript${s}/JS${s}(app.alert(1))${s}>>`]))).toBe(true)
  })
  it('signs with these bytes that hold no head are none', () => {
    for (const text of [`${A}${B}${A}`, `8${A}0${A}R`, `8${A}0${A}objects`, `x${A}obj `, `${B}obj `, `8${A}x obj`, `caf${A} 3${B}`]) expect([text, inStream(text)]).toEqual([text, false])
  })
  it('one pass on the worst files for them', () => {
    expect(timed(4_000, () => inStream(`1${A}`.repeat(2_000_000)))).toBe(false)
    expect(timed(4_000, () => inStream(`1${A}%1${B}1%.\n`.repeat(450_000)))).toBe(false)
    expect(timed(4_000, () => inStream(`${B}1e`.repeat(1_300_000)))).toBe(false)
  })
})

describe('the letter of a power of ten inside a number', () => {
  it.each(['8 0e0obj', '8 0E0obj', '8 0e0 obj', '8 1e-1obj', '8e0 0 obj', '8 0.e+0obj', '8 0e0%c\nobj'])('%j is a head in a stream', text => {
    expect(inStream(`${text} ${SCRIPT}`)).toBeNull()
  })
  it('the letter is no number by itself, and no part of one behind a space', () => {
    for (const text of ['e obj', 'one e obj', '8 0 e obj', '0 ex obj', '8 e obj', 'the 3 eobj', 'see 5 E obj']) expect([text, inStream(text)]).toEqual([text, false])
  })
})
