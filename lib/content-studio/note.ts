// Reads one published study note, the whole of it, for the Content Studio.
// The server always rebuilds the brief from this read, never from the browser.
import { questionSetOwner } from '@/lib/canonical'
import { checkRead } from '@/lib/db-check'
import { getServerSupabase } from '@/lib/supabase-server'

export interface StudyNote {
  contentId: string
  title: string
  slug: string
  category: string
  categoryTitle: string
  eticpaLevel: string | null
  eticpaModule: string | null
  html: string
  setTitle: string | null
  /** The note's home site; its practice set takes the same owner (D396). */
  home: 'accountingbody.com' | 'ethiotax.com'
  /** Set when the text is a lesson of a published course (YL1): its course, its page and the course's level. */
  lesson?: { course: string; path: string; level: string }
}

export type NoteRead = { kind: 'found'; note: StudyNote } | { kind: 'not-found' } | { kind: 'error' }

const NOTE_COLUMNS = 'content_id, title, slug, category, category_title, eticpa_level, eticpa_module, content, canonical_owner, show_on_sites'

/** A study note ID as AB-ART-<digits>, upper-case, or null. */
export function normaliseNoteId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const id = raw.trim().toUpperCase()
  return /^AB-ART-[0-9]{1,10}$/.test(id) ? id : null
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function optional(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null
}

/** The note's home domain by the site's own owner rule (lib/canonical.ts). */
function homeOf(row: Record<string, unknown>): StudyNote['home'] {
  const sites = Array.isArray(row.show_on_sites) ? row.show_on_sites.filter((s): s is string => typeof s === 'string') : null
  const owner = questionSetOwner({ canonical_owner: optional(row.canonical_owner), show_on_sites: sites })
  return owner === 'ethiotax' ? 'ethiotax.com' : 'accountingbody.com'
}

export async function readStudyNote(contentId: string): Promise<NoteRead> {
  const supabase = getServerSupabase('admin')
  const noteRead = checkRead(
    await supabase.from('articles').select(NOTE_COLUMNS).eq('content_id', contentId).eq('status', 'published').limit(1).maybeSingle(),
    'content studio: study note',
  )
  if (!noteRead.ok) return { kind: 'error' }
  const row = noteRead.data as Record<string, unknown> | null
  if (!row) return { kind: 'not-found' }
  const html = text(row.content)
  const slug = text(row.slug)
  // A note without text or address cannot be written from: treated as not published.
  if (html.trim() === '' || slug === '' || text(row.title).trim() === '') return { kind: 'not-found' }

  const setRead = checkRead(
    await supabase.from('question_sets').select('title').eq('article_slug', slug).limit(1).maybeSingle(),
    'content studio: existing set',
  )
  if (!setRead.ok) return { kind: 'error' }
  const set = setRead.data as Record<string, unknown> | null

  return {
    kind: 'found',
    note: {
      contentId: text(row.content_id) || contentId,
      title: text(row.title),
      slug,
      category: text(row.category),
      categoryTitle: text(row.category_title),
      eticpaLevel: optional(row.eticpa_level),
      eticpaModule: optional(row.eticpa_module),
      html,
      setTitle: set ? text(set.title) || null : null,
      home: homeOf(row),
    },
  }
}
