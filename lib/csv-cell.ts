// lib/csv-cell.ts — one cell of an admin CSV download (A1-4). The values come from public forms, and a
// spreadsheet program treats a cell that begins with =, +, - or @ (also in their full-width forms, or after a
// tab or a line break) as a formula: such a cell gets an apostrophe in front, which the program reads as
// 'this is text'. Left as typed are a plain number and a telephone number written as +44 20 7946 0000 or +44 (0)20 7946 0000 (one
// sign, then groups of digits with a space between), which is neither a number nor a sum. Without a space it
// would be read as a number, and with a second sign (+44-20-7946) as a sum (CT1). A number that begins with 0, or has twelve digits or more, is kept as
// text too: a spreadsheet would drop the 0 or shorten it (GH2). Quotes are doubled as CSV asks. Pure.
export function csvCell(value: unknown): string {
  const text = String(value ?? '')
  const lost = /^0\d+$|^\d{12,}$/.test(text)
  const plain = /^-?\d+(?:\.\d+)?$/.test(text) || /^\+\d{1,4} (?:\(\d+\) ?)?\d+(?: \d+)*$/.test(text)
  const safe = lost || (/^[=+\-@\t\r\n\uFF1D\uFF0B\uFF0D\uFF20]/.test(text) && !plain) ? `'${text}` : text
  return '"' + safe.replace(/"/g, '""') + '"'
}
