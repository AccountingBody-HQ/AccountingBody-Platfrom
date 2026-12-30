// The three choices beside the search of the Articles and Questions lists (PA3). Plain selects of a GET form: they work without a script.
import type { LibraryChoices } from '@/lib/library-choices'

export default function LibrarySelects({ chosen, bodies }: { chosen: LibraryChoices; bodies: { slug: string; name: string }[] }) {
  const lists: { name: 'status' | 'site' | 'body'; label: string; none: string; options: [string, string][] }[] = [
    { name: 'status', label: 'State', none: 'Any state', options: [['published', 'Published'], ['draft', 'Draft']] },
    { name: 'site', label: 'Site', none: 'Both sites', options: [['ab', 'AccountingBody'], ['et', 'EthioTax']] },
    { name: 'body', label: 'Qualification', none: 'Any qualification', options: bodies.map(b => [b.slug, b.name]) },
  ]
  return (
    <>
      {chosen.letter && <input type="hidden" name="letter" value={chosen.letter} />}
      {lists.map(l => (
        <select key={l.name} name={l.name} aria-label={l.label} defaultValue={chosen[l.name]} className="rounded-xl px-3 py-2 text-sm focus:outline-none"
          style={{ background: '#111827', border: '1px solid #1f2937', color: chosen[l.name] ? '#ffffff' : '#8a98b3' }}>
          <option value="">{l.none}</option>
          {l.options.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
        </select>
      ))}
    </>
  )
}
