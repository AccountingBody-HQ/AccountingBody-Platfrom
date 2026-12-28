// Draws the certificate on this device: a picture first (so that a name in any alphabet shows as the browser shows it),
// then a one-page PDF around it. Loaded only when the button is pressed. Nothing leaves the device;
// the only things asked for are the site's own: the code that makes the PDF and, if it is not there yet, a weight of its font.
import { certificateLines } from '@/lib/course-certificate'

const W = 2380, H = 1684 // A4 landscape at 203 dots an inch

/** Breaks a text into lines no wider than `max`; a single word wider than that stands alone. */
export function wrap(measure: (text: string) => number, text: string, max: number): string[] {
  const lines: string[] = []
  for (const word of text.split(' ')) {
    const last = lines[lines.length - 1]
    if (last !== undefined && measure(`${last} ${word}`) <= max) lines[lines.length - 1] = `${last} ${word}`
    else lines.push(word)
  }
  return lines
}

export async function certificatePdf(c: Parameters<typeof certificateLines>[0], look: { ink: string; gold: string; display: string; body: string }): Promise<Blob> {
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H
  const g = canvas.getContext('2d')
  if (!g) throw new Error('no canvas')
  const [heading, name, has, course, facts, site, note] = certificateLines(c)
  // The canvas does not wait for a font: the ones used are asked for first (a browser that cannot is drawn with what it has).
  try { for (const f of [`600 48px ${look.body}`, `400 48px ${look.body}`, `500 48px ${look.body}`, `500 120px ${look.display}`, `600 104px ${look.display}`]) await document.fonts.load(f, `${name}${course}`) } catch { /* drawn with the fonts at hand */ }
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H)
  g.strokeStyle = look.ink; g.lineWidth = 10; g.strokeRect(70, 70, W - 140, H - 140)
  g.strokeStyle = look.gold; g.lineWidth = 4; g.strokeRect(98, 98, W - 196, H - 196)
  g.textAlign = 'center'; g.textBaseline = 'alphabetic'
  /** Writes a text centred from `y` down, smaller until it fits `most` lines; gives the y of its last line. */
  const write = (text: string, y: number, size: number, font: string, colour: string, most = 1, max = 1900): number => {
    let lines: string[] = [], s = size
    for (; s >= 26; s -= 4) { g.font = font.replace('SIZE', String(s)); lines = wrap(t => g.measureText(t).width, text, max); if (lines.length <= most && lines.every(l => g.measureText(l).width <= max)) break }
    g.fillStyle = colour; lines.forEach((l, i) => g.fillText(l, W / 2, y + i * s * 1.25))
    return y + (lines.length - 1) * s * 1.25
  }
  write(site, 260, 48, `600 SIZEpx ${look.body}`, look.ink)
  write(heading, 440, 120, `500 SIZEpx ${look.display}`, look.ink)
  g.fillStyle = look.gold; g.fillRect(W / 2 - 150, 495, 300, 6)
  write(name, 690, 104, `600 SIZEpx ${look.display}`, look.ink, 2)
  write(has, 890, 46, `400 SIZEpx ${look.body}`, '#475569')
  const end = write(course, 1020, 84, `500 SIZEpx ${look.display}`, look.ink, 2)
  write(facts, Math.max(1210, end + 110), 44, `500 SIZEpx ${look.body}`, '#334155')
  write(note, 1440, 34, `400 SIZEpx ${look.body}`, '#475569', 3, 1800)
  const png = await new Promise<Blob>((done, fail) => canvas.toBlob(b => (b ? done(b) : fail(new Error('no picture'))), 'image/png'))
  const { PDFDocument } = await import('pdf-lib')
  const pdf = await PDFDocument.create()
  pdf.setTitle(`${heading}: ${course}`); pdf.setProducer(c.site); pdf.setCreator(c.site)
  const page = pdf.addPage([841.89, 595.28])
  page.drawImage(await pdf.embedPng(await png.arrayBuffer()), { x: 0, y: 0, width: 841.89, height: 595.28 })
  return new Blob([(await pdf.save()) as BlobPart], { type: 'application/pdf' })
}
