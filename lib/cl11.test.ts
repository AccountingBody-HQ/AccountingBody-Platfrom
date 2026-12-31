// cl11: from the reading of CL10. A key with no value before `>>` (one reader takes the `>>` for the value and keeps the dictionary
// open); the word trailer behind a comment sign on the same line (opened by CL10 itself); the count of /First takes the word only
// with a number behind it (`/First%20Aid.pdf` is a link); a `#` in a name without two hex digits.
import { describe, expect, it } from 'vitest'
import { pdfActs } from './course-file-look'
import { packedObjects, pdfOf } from './course-file-fixtures'

const CATALOG = '<< /Type /Catalog /Pages 2 0 R /OpenAction 8 0 R >>', PAGES = '<< /Type /Pages /Kids [] /Count 0 >>', SCRIPT = '<< /S /JavaScript /JS (app.alert(1)) >>'
const inStream = (text: string) => pdfActs(pdfOf([CATALOG, PAGES, { dict: '/Type /XObject', stream: text }]))
const timed = <T>(ms: number, work: () => T): T => { const from = Date.now(), out = work(); expect(Date.now() - from).toBeLessThan(ms); return out }
const packed = packedObjects(SCRIPT), body = Buffer.from(packed.stream)
const fileOf = (third: string) => new Uint8Array(Buffer.concat([Buffer.from(`%PDF-1.7\n1 0 obj\n${CATALOG}\nendobj\n2 0 obj\n${PAGES}\nendobj\n3 0 obj\n${third}\nstream\n`, 'latin1'), body, Buffer.from('\nendstream\nendobj\n5 0 obj\n4\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n', 'latin1')]))
const one = (dict: string) => pdfActs(pdfOf([CATALOG, PAGES, dict]))

describe('a key with no value before the closing sign', () => {
  it('the files of the reading of CL10', () => {
    expect(pdfActs(fileOf(`<< /N 1 /Filter /FlateDecode /A >>\nstream\n/First 4 /Length ${body.length} >>`))).toBeNull()
    expect(pdfActs(fileOf(`<< /N 1 /First 5 0 R /Filter /FlateDecode /A >> obj << /Length ${body.length} >>`))).toBeNull()
    expect(pdfActs(fileOf(`<< /N 1 /First 4 0 R_ /Filter /FlateDecode /A >> obj << /Length ${body.length} >>`))).toBeNull()
  })
  it('ends the look wherever it stands, and behind a nested value too', () => {
    for (const dict of ['<< /A >>', '<< /A 1 /B >>', '<< /A << /B >> >>', '<< /A [ << /B >> ] >>', '<< /A /B /C >>', '<< /A (x) /B >>', '<< /A <00> /B >>', '<< /A [ ] /B >>', '<< /A << >> /B >>', '<< /A 1 0 R /B >>']) expect([dict, one(dict)]).toEqual([dict, null])
  })
  it('a file that acts is still named as one', () => {
    for (const dict of ['<< /JavaScript >>', '<< /A >> << /S /JavaScript /JS (x) >>']) expect([dict, one(dict)]).toEqual([dict, true])
  })
  it('every dictionary whose keys all have a value is read as before', () => {
    for (const dict of ['<< >>', '<< /A /B >>', '<< /A /B /C /D >>', '<< /A 1 0 R /B [ /C /D /E ] /F << /G /H >> >>', '<< /A (x) /B <00> /C null /D true >>', '<< /A [ /B ] >>', '<< /A [ /B /C /D ] /E 1 >>', '<< /A << /B << /C /D >> >> >>', '<< /A/B/C<</D/E>>/F[/G]/H(x)/I<00>/J 1 >>', '[ /A ]', '[ /A /B /C ]']) expect([dict, one(dict)]).toEqual([dict, false])
  })
})

describe('the word trailer behind a comment sign on the same line', () => {
  const ROOT = `<< /Root << /Type /Catalog /Pages 2 0 R /OpenAction ${SCRIPT} >> >>`
  it('the file of the reading of CL10, and its neighbours', () => {
    for (const text of [`trailer % xref 0 1 0000000000 65535 f trailer ${ROOT}`, `trailer %trailer${ROOT}`, `a % b trailer\n${ROOT}`, `trailer %a trailer %b trailer %c\r${ROOT}`, `trailer %a\n%b trailer ${ROOT}`, `%trailer\n${ROOT}`, `trailer %a trailer x\n${ROOT}`]) expect([text, inStream(text)]).toEqual([text, null])
  })
  it('a sentence with the word and a percent sign is still read', () => {
    for (const text of ['cost per trailer % of the total', 'trailer % << >>', 'trailer %a\n%b\rx << >>', 'trailer % trailers << >>', 'trailer %a\ntrailer x << >>']) expect([text, inStream(text)]).toEqual([text, false])
  })
  it('one pass on the worst files for it', () => {
    expect(timed(4_000, () => inStream('trailer %'.repeat(450_000)))).toBe(false)
    expect(timed(4_000, () => inStream('trailer %trailer\n'.repeat(240_000)))).toBe(false)
    expect(timed(4_000, () => inStream(`${'t'.repeat(2_000_000)}${'trailer % '.repeat(200_000)}`))).toBe(false)
  })
})

describe('the count takes the word only with a number behind it', () => {
  it('a link, a title and a style that begin with the whole word are read', () => {
    for (const dict of ['<< /URI (https://example.org/First%20Aid.pdf) >>', '<< /URI (https://example.org/First/) /T (Second/First (draft)) >>', '<< /S /First#20line#20indent >>', '<< /Note (a/First) >>', '<< /Note (/First x 4) >>']) expect([dict, pdfActs(pdfOf([CATALOG, PAGES, dict, { dict: '/Type /XObject', stream: 'q Q' }]))]).toEqual([dict, false])
  })
  it('the word with a number behind it, hidden in a text, still ends the look: behind spaces, a comment or two, a sign', () => {
    for (const hide of ['(/First 4)', '(/First\n\t4)', '(/First%c\n4)', '(/First %a\r%b\n 4)', '(/First+4)', '(/First .4)', '(/First -4)', '(/First 4 0 R_)', '(/First 4 0 Rx)', '(/First 4 0 R.)', '(/Fir#73t 4)']) expect([hide, pdfActs(fileOf(`<< /Filter /FlateDecode /Length ${body.length} /X ${hide} >>`))]).toEqual([hide, null])
  })
  it('a reference ends where a word ends', () => {
    for (const end of [' ', ')', '/', '>', ']', '\n', '%']) expect([end, pdfActs(fileOf(`<< /Filter /FlateDecode /Length ${body.length} /X (/First 4 0 R${end}x) >>`))]).toEqual([end, false])
  })
  it('one pass on the worst files for the count', () => {
    expect(timed(4_000, () => one(`<< /X (${'/First%'.repeat(500_000)}) >>`))).toBe(false)
    expect(timed(4_000, () => one(`<< /X (${'/First %\n'.repeat(400_000)}) >>`))).toBe(false)
    expect(timed(4_000, () => one(`<< /X (${`/First %${'c'.repeat(199)}`.repeat(15_000)}) >>`))).toBe(false)
  })
})

describe('a number sign in a name without two hex digits behind it', () => {
  it('ends the look, in the file and in packed objects', () => {
    for (const dict of ['<< /#3Mirst 4 >>', '<< /S /#3QavaScript >>', '<< /A#G0 1 >>', '<< /A# 1 >>', '<< /A#1 1 >>', '<< /A /B#x >>']) expect([dict, one(dict)]).toEqual([dict, null])
    expect(pdfActs(pdfOf([CATALOG, PAGES, packedObjects('<< /S /#3QavaScript /#3QS 1 >>')]))).toBeNull()
  })
  it('a name with two hex digits behind each sign, and the sign in a text, are read as before', () => {
    for (const dict of ['<< /A#20B 1 >>', '<< /#41#42 /C#2Fd >>', '<< /Note (#1 of 3, #fff) >>', '<< /A 1 >> %#x']) expect([dict, one(dict)]).toEqual([dict, false])
    expect(one('<< /S /Java#53cript >>')).toBe(true)
    expect(pdfActs(pdfOf([CATALOG, PAGES, packedObjects('<< /A#20B (#1) >>')]))).toBe(false)
  })
})
