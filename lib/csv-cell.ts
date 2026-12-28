// lib/csv-cell.ts — one cell of an admin CSV download (A1-4). The values come from public forms, and a
// spreadsheet program treats a cell that begins with =, +, - or @ (also in their full-width forms, or after a
// tab or a line break) as a formula: such a cell gets an apostrophe in front, which the program reads as
// 'this is text'. A telephone number or a plain number stays as it was typed: signs, digits, spaces, brackets
// and hyphens alone cannot be a command. Quotes are doubled as CSV asks. Pure.
export function csvCell(value: unknown): string {
  const text = String(value ?? '')
  const safe = /^[=+\-@\t\r\n\uFF1D\uFF0B\uFF0D\uFF20]/.test(text) && !/^[+\-\d ()]+$/.test(text) ? `'${text}` : text
  return '"' + safe.replace(/"/g, '""') + '"'
}
