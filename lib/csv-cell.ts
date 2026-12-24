// lib/csv-cell.ts — one cell of an admin CSV download (A1-4). The values come from public forms, and a
// spreadsheet program treats a cell that begins with =, +, - or @ as a formula: such a cell gets an
// apostrophe in front, which the program reads as 'this is text'. Quotes are doubled as CSV asks. Pure.
export function csvCell(value: unknown): string {
  const text = String(value ?? '')
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text
  return '"' + safe.replace(/"/g, '""') + '"'
}
