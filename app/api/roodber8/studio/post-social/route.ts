import { NextRequest, NextResponse } from 'next/server'
import { isAuthenticated, signedOutResponse } from '@/lib/admin-auth'
import { getServerSupabase } from '@/lib/supabase-server'
import { readSubjects } from '@/lib/subjects'
import type { Subject } from '@/lib/subjects-rules'
import { buildHashtags, socialQualificationName } from '@/lib/content-studio/social-tags'
import { askForPost, NoPost } from '@/lib/content-studio/social-caption'
import { WORDING } from '@/lib/content-studio/wording'
import { resolveArticlePath } from '@/lib/article-path'
import { checkRead } from '@/lib/db-check'
import { reportServerError } from '@/lib/report-error'
import { NEVER_SAY_HOW_MADE, saysMadeWithAi } from '@/lib/content-engine/packs/made-with-ai'

/** As the Studio's other routes that ask the AI: longer than one request may take. */
export const maxDuration = 300

const FACEBOOK_WAIT_MS = 30_000

function getSupabase() {
  return getServerSupabase('admin')
}

// ── Content fetchers ──────────────────────────────────────

/** A refusal in words, which the screen shows as they are. */
class Refusal extends Error { constructor(readonly status: number, readonly said: string) { super('social post: refused') } }

/** Only what visitors can open is ever posted: a link to a draft would lead to a missing page (PA5). */
async function published<T>(table: 'articles' | 'question_sets', columns: string, contentId: string): Promise<T> {
  const read = checkRead(await getSupabase().from(table).select(columns).eq('content_id', contentId).eq('status', 'published').limit(1).maybeSingle(), `social post: ${table}`)
  if (!read.ok) throw new Refusal(503, WORDING.socialNotRead)
  if (!read.data) throw new Refusal(404, WORDING.socialNotFound)
  return read.data as T
}
type Article = { title: string; slug: string; excerpt: string | null; category: string | null; category_title: string | null; exam_body: string[] | null }
type QuestionSet = { title: string; slug: string; excerpt: string | null; topic: string | null; exam_body: string[] | null; difficulty: string | null }
const fetchArticleById = (id: string) => published<Article>('articles', 'title, slug, excerpt, category, category_title, exam_body', id)
const fetchQuestionSetById = (id: string) => published<QuestionSet>('question_sets', 'title, slug, excerpt, topic, exam_body, difficulty', id)

// ── Caption generators ────────────────────────────────────

async function generateArticleCaption(article: Article, includeLink: boolean, subjects: readonly Subject[]): Promise<string> {
  // QF-4c (D525): the qualification's name and hashtag from the admin Subjects list; none when the note has none.
  const examBody = socialQualificationName(article.exam_body, subjects)
  const articleUrl = `https://accountingbody.com${resolveArticlePath(article)}`
  const hashtags = buildHashtags(examBody, article.category_title ?? article.category ?? '')

  const prompt = `You are a social media writer for a professional accounting and finance platform.
Write a Facebook post for the article below.

STYLE RULES — follow these exactly:
— No emoji anywhere in the post
— No bullet points or lists
— No bold or formatting marks
— Write in clean, natural prose — the kind a senior accountant or finance editor would write
— Do not sound like AI generated content
— ${NEVER_SAY_HOW_MADE}
— Do not use phrases like "dive in", "delve into", "unlock", "game-changer", "crucial", "key takeaways"
— Do not start with "In this article" or "This article"
— Write as if a knowledgeable colleague is recommending an article to a peer
— Maximum 3 short paragraphs

STRUCTURE:
${includeLink ? `Paragraph 1 (2-3 sentences): Open with a specific, thought-provoking observation or question
directly related to this article's topic. Make the reader feel this is relevant to their
professional life right now. Be specific — not generic accounting commentary.

Paragraph 2 (2-3 sentences): Describe what the article covers in plain, confident language.
What will the reader understand after reading it that they may not have before?
Do not list bullet points — write it as natural prose.

Then on its own line, just the URL — no "Read more" or "Read the full article" prefix:
${articleUrl}

Then on its own line, the hashtags:
${hashtags}` : `Paragraph 1 (2-3 sentences): Open with a specific, thought-provoking observation or question
directly related to this article's topic. Make the reader feel this is relevant to their
professional life right now. Be specific — not generic accounting commentary.

Paragraph 2 (2-3 sentences): Develop the insight further — share a second
observation, a professional implication, or a nuance that makes a practitioner
stop and think. Write as a self-contained post. Do not reference an article,
link, or external resource. Do not use phrases like "read more", "find out",
"learn how", or "click". The post must stand completely alone.

Then on its own line, the hashtags:
${hashtags}`}

ARTICLE:
Title: ${article.title}
Category: ${article.category_title ?? article.category ?? 'Accounting'}
Exam Body: ${examBody || 'none'}
Summary: ${article.excerpt ?? article.title}

Return ONLY the post text. No preamble, no explanation, no quotes around the output.`

  return askForPost(prompt)
}

async function generatePqCaption(qs: QuestionSet, includeLink: boolean, subjects: readonly Subject[]): Promise<string> {
  const examBody = socialQualificationName(qs.exam_body, subjects)
  const pqUrl = `https://accountingbody.com/practice-questions/${qs.slug}`
  const hashtags = buildHashtags(examBody, qs.topic ?? '', true)

  const prompt = `You are a social media writer for a professional accounting and finance platform.
Write a Facebook post promoting a practice question set for the article below.

STYLE RULES — follow these exactly:
— No emoji anywhere in the post
— No bullet points or lists
— No bold or formatting marks
— Do not mention how many questions are in the set
— Write in clean, natural prose — the kind a senior accountant or finance editor would write
— Do not sound like AI generated content
— ${NEVER_SAY_HOW_MADE}
— Do not use phrases like "dive in", "delve into", "unlock", "game-changer", "crucial"
— Write as if a knowledgeable colleague is recommending a revision resource to a peer
— Maximum 2 short paragraphs

STRUCTURE:
${includeLink ? `Paragraph 1 (2 sentences): Open with a direct, specific challenge or question that tests
whether the reader actually understands this topic at exam level. Be specific to the topic —
not generic exam advice.

Paragraph 2 (2 sentences): Describe what the practice questions test, in plain confident
language. Mention the exam body and level naturally. Do not mention question count.

Then on its own line, just the URL — no prefix:
${pqUrl}

Then on its own line, the hashtags:
${hashtags}` : `Paragraph 1 (2 sentences): Open with a direct, specific challenge or question that tests
whether the reader actually understands this topic at exam level. Be specific to the topic —
not generic exam advice.

Paragraph 2 (2 sentences): Follow with a second exam-relevant observation or
a common mistake candidates make on this topic. Write as a self-contained post.
Do not reference a link, quiz, question set, or external resource. Do not use
phrases like "test yourself", "try our", "find out", or "click". The post must
stand completely alone.

Then on its own line, the hashtags:
${hashtags}`}

QUESTION SET:
Title: ${qs.title}
Topic: ${qs.topic ?? 'Accounting'}
Exam Body: ${examBody || 'none'}
Difficulty: ${qs.difficulty ?? 'intermediate'}
Summary: ${qs.excerpt ?? qs.title}

Return ONLY the post text. No preamble, no explanation, no quotes around the output.`

  return askForPost(prompt)
}

// ── Facebook poster ───────────────────────────────────────

/** Posts once. A refusal of Facebook's says that nothing was posted; no answer, or one that names no post, says that nobody knows. */
async function postToFacebook(caption: string): Promise<{ id: string }> {
  const pageId = process.env.FB_PAGE_ID
  const pageToken = process.env.FB_PAGE_ACCESS_TOKEN
  if (!pageId || !pageToken) throw new Refusal(409, WORDING.socialNoKey)
  const unsure = (error: unknown) => {
    reportServerError('admin social post not answered', error, { area: 'admin' })
    return new Refusal(504, WORDING.socialPostUnsure)
  }
  let res: Response, data: { id?: unknown; error?: { message?: unknown } } | null
  try {
    res = await fetch(`https://graph.facebook.com/v26.0/${pageId}/feed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: caption, access_token: pageToken }),
      cache: 'no-store',
      signal: AbortSignal.timeout(FACEBOOK_WAIT_MS),
    })
    data = await res.json().catch(() => null) as typeof data
  } catch (error) {
    throw unsure(error)
  }
  if (res.ok && typeof data?.id === 'string' && data.id !== '') return { id: data.id }
  if (res.status >= 400 && res.status < 500) {
    const why = typeof data?.error?.message === 'string' ? data.error.message.split(pageToken).join('').replace(/\s+/g, ' ').trim().replace(/[.!]+$/, '').slice(0, 200) : ''
    throw new Refusal(502, WORDING.socialPostRefused(why))
  }
  throw unsure(new Error(`an unexpected answer (${res.status})`))
}

/** The line of a post is written BEFORE it goes out (PG): when Facebook's answer is lost, the line stands without a number and stops a second press. */
async function sameToday(caption: string, but: string | null): Promise<'none' | 'posted' | 'perhaps'> {
  const since = new Date(Date.now() - 24 * 3600_000).toISOString()
  const read = checkRead(await getSupabase().from('social_posts').select('id, caption, post_id').eq('platform', 'facebook').gte('posted_at', since).order('posted_at', { ascending: false }).limit(50), 'social post: posted today')
  if (!read.ok) throw new Refusal(503, WORDING.socialRecordDown)
  const same = ((read.data ?? []) as { id?: unknown; caption: unknown; post_id?: unknown }[]).filter(p => p.id !== but && typeof p.caption === 'string' && p.caption.trim() === caption.trim())
  return same.length === 0 ? 'none' : same.some(p => p.post_id) ? 'posted' : 'perhaps'
}
async function postOnce(caption: string, includeLink: boolean): Promise<string> {
  if (!process.env.FB_PAGE_ID || !process.env.FB_PAGE_ACCESS_TOKEN) throw new Refusal(409, WORDING.socialNoKey)
  const stop = (found: 'posted' | 'perhaps') => new Refusal(409, found === 'posted' ? WORDING.socialPostedAlready : WORDING.socialPostedPerhaps)
  const before = await sameToday(caption, null)
  if (before !== 'none') throw stop(before)
  const line = await getSupabase().from('social_posts').insert({ platform: 'facebook', caption, post_id: null, posted_at: new Date().toISOString(), platform_ab: 'ab', link_included: includeLink }).select('id').single()
  const id = typeof line.data?.id === 'string' ? line.data.id : ''
  if (line.error || id === '') throw new Refusal(503, WORDING.socialRecordDown)
  const drop = async () => {
    const { error } = await getSupabase().from('social_posts').delete().eq('id', id)
    if (error) reportServerError('admin social post record not kept', new Error('the line of a post that did not go out stands'), { area: 'admin' })
  }
  // Two presses at the same moment: each finds the other's line, and neither goes out.
  let twin: 'none' | 'posted' | 'perhaps'
  try { twin = await sameToday(caption, id) } catch (error) { await drop(); throw error }
  if (twin !== 'none') { await drop(); throw stop(twin) }
  let result: { id: string }
  try { result = await postToFacebook(caption) } catch (error) {
    // Refused: nothing went out, so the line goes. No answer: it stays.
    if (error instanceof Refusal && error.status === 502) await drop()
    throw error
  }
  // The post stands: a number that is not kept is reported, never told as a failure of the post.
  const kept = await getSupabase().from('social_posts').update({ post_id: result.id }).eq('id', id).then(r => r.error, (error: unknown) => error)
  if (kept) reportServerError('admin social post record not kept', new Error('the number of a post was not kept'), { area: 'admin' })
  return result.id
}

// ── Route handler ─────────────────────────────────────────

const NO_STORE = { 'Cache-Control': 'no-store' }
const says = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: NO_STORE })

export async function POST(req: NextRequest) {
  if (!(await isAuthenticated(req))) {
    return signedOutResponse()
  }

  try {
    const body = await req.json() as { action?: unknown; contentId?: unknown; caption?: unknown; includeLink?: unknown } | null
    const includeLink = body?.includeLink !== false

    if (body?.action === 'generate') {
      const id = (typeof body.contentId === 'string' ? body.contentId : '').trim().toUpperCase()
      if (/^AB-ART-[0-9]{1,10}$/.test(id)) {
        const article = await fetchArticleById(id)
        return says({ caption: await generateArticleCaption(article, includeLink, await readSubjects()), title: article.title, includeLink })
      }
      if (/^AB-QZ-[0-9]{1,10}$/.test(id)) {
        const qs = await fetchQuestionSetById(id)
        return says({ caption: await generatePqCaption(qs, includeLink, await readSubjects()), title: qs.title, includeLink })
      }
      return says({ error: WORDING.socialIdInvalid }, 400)
    }

    if (body?.action === 'post') {
      if (typeof body.caption !== 'string' || !body.caption.trim()) return says({ error: WORDING.socialNoText }, 400)
      // An edited or pasted post is read again: what goes out is never changed behind the back of the person who sends it.
      if (saysMadeWithAi(body.caption)) return says({ error: 'Nothing was posted: the post says how it was written. Take that sentence out, then post it again.' }, 400)
      return says({ success: true, postId: await postOnce(body.caption, includeLink) })
    }

    return says({ error: WORDING.somethingWrong }, 400)
  } catch (error) {
    if (error instanceof Refusal) return says({ error: error.said }, error.status)
    if (error instanceof NoPost) return says({ error: error.message }, 502)
    reportServerError('admin social post failed', error, { area: 'admin' })
    return says({ error: WORDING.somethingWrong }, 500)
  }
}
