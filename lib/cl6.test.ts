// cl6: two forms of a PDF from the reading of CL5. A reader takes `8 0. obj` (a full stop is a sign of a number) and `8 0obj` (the
// word straight behind the second number) as the head of an object; and one reader takes the short words /F and /DP before
// /Filter and /DecodeParms. Neither passes the look now.
import { describe, expect, it } from 'vitest'
import { pdfActs } from './course-file-look'
import { packedWith, pdfOf } from './course-file-fixtures'

const CATALOG = '<< /Type /Catalog /Pages 2 0 R /OpenAction 8 0 R >>', PAGES = '<< /Type /Pages /Kids [] /Count 0 >>', SCRIPT = '<< /S /JavaScript /JS (app.alert(1)) >>', FONT = '<< /Type /Font /BaseFont /Helvetica >>'
const inStream = (text: string) => pdfActs(pdfOf([CATALOG, PAGES, { dict: '/Type /XObject', stream: text }]))
const timed = <T>(ms: number, work: () => T): T => { const from = Date.now(), out = work(); expect(Date.now() - from).toBeLessThan(ms); return out }

describe('the head of an object as a reader takes it', () => {
  it.each(['8 0. obj', '8 0obj', '8 +0 obj', '8 -0obj', '8. 0.obj', '8\n0obj', '8 %c\n0obj', '8 0.\nobj', '8 0+ obj', '8 0- obj'])('%j is a head, in a stream, a text, a comment and angle brackets', head => {
    expect(inStream(`x ${head} ${SCRIPT}`)).toBeNull()
    expect(pdfActs(pdfOf([CATALOG, PAGES, `<< /Note (a ${head} b) >>`]))).toBeNull()
  })
  it('one number that touches the word, and words that only look alike, are none', () => {
    for (const text of ['a0obj b', 'x 0obj', 'v1.0obj', '8 0 x obj', '8 0objects', '8 0 R obj', '8 0 R 5obj', '. obj', '-obj', 'a - obj b']) expect([text, inStream(text)]).toEqual([text, text === '. obj' || text === 'a - obj b' ? null : false])
  })
  it('is still one pass on the worst files', () => {
    expect(timed(3_000, () => inStream('1 1obj1'.repeat(580_000)))).toBe(false)
    expect(timed(3_000, () => inStream('.+-'.repeat(1_300_000)))).toBe(false)
    expect(timed(3_000, () => inStream('1%' + '.'.repeat(4_000_000)))).toBe(false)
  })
})

describe('the short words of one reader', () => {
  const FLATE = '/Type /ObjStm /N 1 /First 4 /Filter /FlateDecode'
  it.each(['/F [/FlateDecode /ASCIIHexDecode]', '/F /ASCIIHexDecode', '/DP << /Predictor 12 /Columns 1 >>', '/F (other.pdf)', '/F%c\n/X'])('packed objects that bear %j cannot be read', more => {
    expect(pdfActs(pdfOf([CATALOG, PAGES, packedWith(`${FLATE} ${more}`, SCRIPT)]))).toBeNull()
    expect(pdfActs(pdfOf([CATALOG, PAGES, packedWith(`${FLATE} ${more}`, FONT)]))).toBeNull()
  })
  it('a word that only begins so changes nothing, and a picture may bear them', () => {
    expect(pdfActs(pdfOf([CATALOG, PAGES, packedWith(`${FLATE} /Ff 1 /DPI 2 /FT /Tx`, FONT)]))).toBe(false)
    expect(pdfActs(pdfOf([CATALOG, PAGES, packedWith(`${FLATE} /Ff 1`, SCRIPT)]))).toBe(true)
    expect(pdfActs(pdfOf([CATALOG, PAGES, { dict: '/Type /XObject /F /DCTDecode /DP << /K 1 >>', stream: 'picture' }]))).toBe(false)
  })
})
