import { unstable_cache } from 'next/cache'
import { getServerSupabase } from '@/lib/supabase-server'
import { guardCachedRead } from '@/lib/cache-guard'

export interface DictionaryArticle {
  id:              string
  title:           string
  slug:            string
  excerpt?:        string
  category?:       string
  category_title?: string
  published_at?:   string
}

// Same small rule as readProblem in lib/db.ts (private there): a real Error
// with fixed text and the database's short code only.
function readProblem(message: string, error: { code?: unknown }): Error & { code?: string } {
  const failed = new Error(message) as Error & { code?: string }
  if (typeof error.code === 'string' && /^[A-Za-z0-9_.-]{1,40}$/.test(error.code)) failed.code = error.code
  return failed
}

// The published dictionary terms whose title starts with one letter ('#'
// means a digit), A to Z. Returns an empty list only for a genuine empty
// result; any failure is thrown, so the page renders its error page with a 500.
async function fetchDictionaryArticlesByLetter(letter: string): Promise<DictionaryArticle[]> {
  const supabase = getServerSupabase('publicRead')
  let query = supabase
    .from('articles')
    .select('id, title, slug, excerpt, category, category_title, published_at')
    .eq('status', 'published')
    .contains('show_on_sites', ['ab'])

  if (letter === '#') {
    // Everything no letter page shows: a figure, a quotation mark, a letter of another alphabet.
    query = query.not('title', 'imatch', '^[a-z]')
  } else {
    // By the letter itself, not "from Z up to [": where a database sorts signs before letters, that gives Z nothing at all.
    query = query.ilike('title', `${letter.toUpperCase()}%`)
  }

  const { data, error, status } = await query.order('title', { ascending: true }).limit(5000)
  if (error) throw readProblem(`getDictionaryArticlesByLetter: articles query failed (status ${status})`, error)
  if (!data) return []
  return data as DictionaryArticle[]
}

// The published dictionary terms in one category, A to Z. Returns an empty
// list only for a genuine empty result; any failure is thrown, so the page
// renders its error page with a 500.
async function fetchDictionaryArticlesByCategory(categorySlug: string): Promise<DictionaryArticle[]> {
  const supabase = getServerSupabase('publicRead')
  const { data, error, status } = await supabase
    .from('articles')
    .select('id, title, slug, excerpt, category, category_title, published_at')
    .eq('status', 'published')
    .contains('show_on_sites', ['ab'])
    .eq('category', categorySlug)
    .order('title', { ascending: true })
    .limit(5000)
  if (error) throw readProblem(`getDictionaryArticlesByCategory: articles query failed (status ${status})`, error)
  if (!data) return []
  return data as DictionaryArticle[]
}

// W3-4: both lists are cached for an hour, as the other public article lists
// are (the 'articles' tag refreshes them when a note is saved), behind the
// cache guard; a failure is thrown and never cached.
const LETTER_KEY = ['dictionary-by-letter']
const cachedByLetter = guardCachedRead(LETTER_KEY, (letter: string) =>
  unstable_cache(fetchDictionaryArticlesByLetter, LETTER_KEY, { revalidate: 3600, tags: ['articles'] })(letter)
)
const CATEGORY_KEY = ['dictionary-by-category']
const cachedByCategory = guardCachedRead(CATEGORY_KEY, (categorySlug: string) =>
  unstable_cache(fetchDictionaryArticlesByCategory, CATEGORY_KEY, { revalidate: 3600, tags: ['articles'] })(categorySlug)
)

export async function getDictionaryArticlesByLetter(letter: string): Promise<DictionaryArticle[]> {
  return cachedByLetter(letter)
}

// Only an address of the subjects list is cached (`known`); any other value a
// visitor types is read directly, as before, so typed addresses cannot fill
// the cache.
export async function getDictionaryArticlesByCategory(categorySlug: string, known: boolean): Promise<DictionaryArticle[]> {
  return known ? cachedByCategory(categorySlug) : fetchDictionaryArticlesByCategory(categorySlug)
}
