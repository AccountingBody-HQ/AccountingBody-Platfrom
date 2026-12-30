// /free-courses/files/<name> — a file of a course, given by the site itself (CL1). The file stands in our store at Cloudflare; a page
// names it by this address, because the EthioTax Worker turns every other address of ours in a page into one of its own, where no
// store stands. Only a file that a course still names is given; nothing of the visitor is kept. The file is read whole from the
// store first and given then (cl2): a clock that ran over the giving cut a slow learner's file off.
import { TYPES_OF_FILES, courseFileNamed } from '@/lib/course-files-public'
import { FILE_MOST_BYTES, FILE_NAME, kindOfName } from '@/lib/course-files-view'
import { wholeAt } from '@/lib/podcast/store'
import { reportServerError } from '@/lib/report-error'

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'
const WAIT_MS = 20_000, plain = (text: string, status: number, more: Record<string, string> = {}) => new Response(text, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', ...more } })

export async function GET(_req: Request, { params }: { params: Promise<{ name: string }> }): Promise<Response> {
  const { name } = await params, kind = FILE_NAME.test(name) ? kindOfName(name) : null
  if (!kind) return plain('Not found', 404)
  const named = await courseFileNamed(name)
  if (named === null) return plain('The file could not be read just now. Please try again later.', 503, { 'Retry-After': '120' })
  if (!named) return plain('Not found', 404)
  let got: { status: number; bytes: Uint8Array | null }
  try {
    got = await wholeAt(`course/${name}`, FILE_MOST_BYTES, WAIT_MS)
  } catch (error) {
    reportServerError('course file not fetched', error, { area: 'public' })
    return plain('The file could not be read just now. Please try again later.', 503, { 'Retry-After': '120' })
  }
  // A file of a course is never empty and never larger than a file may be: such an answer is not the file.
  if (got.status !== 200 || !got.bytes || got.bytes.length === 0) {
    if (got.status !== 404) reportServerError('course file not fetched', new Error(got.status !== 200 ? `the store answered ${got.status}` : got.bytes ? 'the store gave an empty file' : 'the store gave more than a file may hold'), { area: 'public' })
    return plain(got.status === 404 ? 'Not found' : 'The file could not be read just now. Please try again later.', got.status === 404 ? 404 : 503)
  }
  return new Response(Buffer.from(got.bytes), { status: 200, headers: {
    'Content-Type': TYPES_OF_FILES[kind], 'Content-Disposition': `attachment; filename="${name}"`, 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex',
    'Cache-Control': 'public, max-age=300', 'Content-Length': String(got.bytes.length),
  } })
}
