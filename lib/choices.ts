// lib/choices.ts — several choices kept as ONE text (FX1). The registration of a candidate stores role types,
// jurisdictions and languages in text columns, as "Permanent, Remote only". The registration page sends them that way; the
// candidate's own edit page works with a list. ONE place reads either form, and the older form that a list left in a text
// column (["Permanent","Remote only"]). No choice of these questions holds a comma. Pure: used by pages and by routes.

/** The choices as a list, each once, in their order; [] when there is none. */
export function choicesOf(value: unknown): string[] {
  let list: unknown = value
  if (typeof value === 'string') {
    if (value.trim().startsWith('[')) try { list = JSON.parse(value) } catch { /* not a list after all: read as text below */ }
    if (typeof list === 'string') list = list.split(',')
  }
  if (!Array.isArray(list)) return []
  return Array.from(new Set(list.filter((x): x is string => typeof x === 'string').map((x) => x.trim()).filter(Boolean)))
}

/** The choices as the one text that is stored and shown. */
export const choicesText = (value: unknown): string => choicesOf(value).join(', ')
