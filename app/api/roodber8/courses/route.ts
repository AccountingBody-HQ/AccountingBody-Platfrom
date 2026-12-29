// The Courses screen (CS1). POST starts a course that is built from our notes: an empty draft, opened in the course
// editor. GET ?notes= finds the notes a person names by number, content id or address, before they are added to a lesson.
// A planned course (lib/course-kinds.ts) is started in the Course Planner, never here.
import { NextRequest, NextResponse } from 'next/server'
import { isAuthenticated, signedOutResponse } from '@/lib/admin-auth'
import { getServerSupabase } from '@/lib/supabase-server'
import { checkRead } from '@/lib/db-check'
import { reportServerError } from '@/lib/report-error'
import { errorCode } from '@/lib/recycle-bin'
import { NOTES_AT_ONCE, addressOf, findNotes, noteNames } from '@/lib/course-build'

export const runtime = 'nodejs'

const fail = (error: string, status: number) => NextResponse.json({ error }, { status })
const SITES = ['ab', 'et']

export async function GET(req: NextRequest) {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  const names = noteNames(req.nextUrl.searchParams.get('notes'))
  if (names.length === 0) return fail('Type at least one number, content id or address of a note.', 400)
  if (names.length > NOTES_AT_ONCE) return fail(`At most ${NOTES_AT_ONCE} notes can be found at once.`, 400)
  try {
    const found = await findNotes(getServerSupabase('admin'), names)
    return found ? NextResponse.json(found) : fail('The notes could not be read just now. Please try again.', 500)
  } catch (error) {
    reportServerError('admin course notes lookup failed', error, { area: 'admin' })
    return fail('The notes could not be read just now. Please try again.', 500)
  }
}

export async function POST(req: NextRequest) {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  const body = (await req.json().catch(() => null)) as { title?: unknown; sites?: unknown } | null
  const title = typeof body?.title === 'string' ? body.title.replace(/\s+/g, ' ').trim() : ''
  const sites = Array.isArray(body?.sites) ? SITES.filter((s) => (body.sites as unknown[]).includes(s)) : []
  if (!title) return fail('Give the course a title.', 400)
  if (title.length > 200) return fail('The title is too long (at most 200 characters).', 400)
  if (sites.length === 0) return fail('Choose at least one site.', 400)
  const slug = addressOf(title)
  if (!slug) return fail('The title needs at least one letter or number of the Latin alphabet: the course gets its web address from it.', 400)
  try {
    const supabase = getServerSupabase('admin')
    const used = checkRead(await supabase.from('courses').select('id').eq('slug', slug).maybeSingle(), 'new course address check')
    if (!used.ok) return fail('The courses could not be read just now. Nothing was created.', 500)
    const taken = 'A course with this web address already exists. Choose another title.'
    if (used.data) return fail(taken, 409)
    const owner = sites.includes('ab') ? 'ab' : 'et'
    const { data, error } = await supabase
      .from('courses')
      .insert({ title, slug, description: '', level: 'beginner', status: 'draft', is_featured: false, show_on_sites: sites, canonical_owner: owner === 'ab' ? 'accountingbody' : 'ethiotax', platform: owner })
      .select('id')
      .single()
    if (error || !data) {
      if (errorCode(error) === '23505') return fail(taken, 409)
      console.error('courses: create failed', errorCode(error))
      return fail('The course could not be created. Nothing was saved.', 500)
    }
    return NextResponse.json({ id: data.id })
  } catch (error) {
    reportServerError('admin course create failed', error, { area: 'admin' })
    return fail('The course could not be created. Please look at the list before you try again.', 500)
  }
}
