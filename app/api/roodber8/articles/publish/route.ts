import { NextRequest, NextResponse } from 'next/server'
import { isAuthenticated, signedOutResponse } from '@/lib/admin-auth'
import { refreshArticleCaches } from '@/lib/article-cache'
import { getServerSupabase } from '@/lib/supabase-server'
import { SITE_CODE_MAP } from '@/lib/site-codes'
import type { NormalisedArticle } from '@/lib/article-normaliser'
import { nextArticleContentId } from '@/lib/article-content-id'
import { reportServerError } from '@/lib/report-error'
import { WORDING } from '@/lib/content-studio/wording'
import { WRITE_UNSURE, writeRefused } from '@/lib/write-refused'
import { cleanLabels } from '@/lib/article-labels'
import { COURSE_SYSTEM_MESSAGES, isLessonStatus, isOrdinaryArticleStatus } from '@/lib/course-kinds'

export const runtime = 'nodejs'
export const maxDuration = 60

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null
}

// ── POST /api/roodber8/articles/publish
// Receives a pre-normalised NormalisedArticle (from the import preview step),
// generates content_id, applies SITE_CODE_MAP, and inserts one row into the
// Supabase articles table. Does NOT re-normalise.
export async function POST(req: NextRequest) {
  if (!(await isAuthenticated(req))) {
    return signedOutResponse()
  }

  let wrote = false // until the first write, a failure has saved nothing for certain (PA5)
  try {
    const bodyRaw: unknown = await req.json()
    const body = isRecord(bodyRaw) ? bodyRaw : {}

    if (!isRecord(body.article)) {
      return NextResponse.json({ error: 'article object is required' }, { status: 400 })
    }
    const articleInput = body.article as unknown as NormalisedArticle

    const title = typeof articleInput.title === 'string' ? articleInput.title.trim() : ''
    if (!title) {
      return NextResponse.json({ error: 'article.title is required' }, { status: 400 })
    }

    const content = typeof articleInput.content === 'string' ? articleInput.content.trim() : ''
    if (!content) {
      return NextResponse.json({ error: 'article.content is required' }, { status: 400 })
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    const supabaseKey = process.env.SUPABASE_SECRET_KEY
    if (!supabaseUrl || !supabaseKey) {
      return NextResponse.json({ error: 'Supabase environment variables are not set' }, { status: 500 })
    }

    const supabase = getServerSupabase('admin')

    const showOnSites = Array.isArray(body.showOnSites)
      ? body.showOnSites.filter((s): s is string => typeof s === 'string')
      : ['accountingbody', 'ethiotax']
    const canonicalOwner = typeof body.canonicalOwner === 'string' ? body.canonicalOwner : 'accountingbody'

    const showOnSitesCodes = Array.from(new Set(
      showOnSites.map(s => SITE_CODE_MAP[s] ?? s)
    ))
    const platform = SITE_CODE_MAP[canonicalOwner] ?? canonicalOwner

    // A lesson of a planned course is written by the course system, never here.
    if (isLessonStatus(articleInput.status)) {
      return NextResponse.json({ error: COURSE_SYSTEM_MESSAGES.lessonStatusPublish }, { status: 400 })
    }
    // Only a known status word is written by hand (none given is kept as none).
    if (articleInput.status !== undefined && articleInput.status !== null && !isOrdinaryArticleStatus(articleInput.status)) {
      return NextResponse.json({ error: 'The status must be published, draft or archived. Nothing was published.' }, { status: 400 })
    }

    // The next AB-ART-XXXXX content_id (lib/article-content-id.ts)
    const next = await nextArticleContentId(supabase, 'articles/publish: last content_id')
    if (!next.ok) {
      return NextResponse.json({ error: 'Could not assign a content ID. Nothing was published.' }, { status: 500 })
    }
    const contentId = next.contentId

    // Trust the slug the normaliser already generated; only fall back if the
    // caller bypassed /import and posted an article without one.
    const providedSlug = typeof articleInput.slug === 'string' ? articleInput.slug.trim() : ''
    const fallbackSlug = title.toLowerCase()
      .replace(/[^a-z0-9\s-]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .slice(0, 200)
    const initialSlug = providedSlug || fallbackSlug || 'untitled-article'

    const buildRow = (slug: string): Record<string, unknown> => {
      return {
        title,
        slug,
        content,
        excerpt:             articleInput.excerpt ?? null,
        category:            articleInput.category ?? null,
        category_title:      articleInput.category_title ?? null,
        exam_body:           articleInput.exam_body ?? null,
        show_on_sites:       showOnSitesCodes,
        labels:              cleanLabels(body.labels),
        featured_image_url:  articleInput.featured_image_url ?? null,
        seo_title:           articleInput.seo_title ?? null,
        seo_description:     articleInput.seo_description ?? null,
        mcq_url:             articleInput.mcq_url ?? null,
        read_time:           articleInput.read_time ?? null,
        author_name:         articleInput.author_name ?? null,
        last_reviewed:       articleInput.last_reviewed ?? null,
        status:              articleInput.status ?? null,
        platform,
        canonical_owner:     canonicalOwner,
        wp_id:               articleInput.wp_id ?? null,
        content_id:          contentId,
        ai_summary:          articleInput.ai_summary ?? null,
        ai_key_terms:        articleInput.ai_key_terms ?? null,
        ai_searchable:       articleInput.ai_searchable ?? null,
        eticpa_level:        articleInput.eticpa_level ?? null,
        eticpa_module:       articleInput.eticpa_module ?? null,
        eticpa_topic:        articleInput.eticpa_topic ?? null,
        content_type:        articleInput.content_type ?? null,
        difficulty:          articleInput.difficulty ?? null,
        published_at:        articleInput.published_at ?? new Date().toISOString(),
      }
    }

    wrote = true
    let { data: inserted, error: insertError } = await supabase
      .from('articles')
      .insert(buildRow(initialSlug))
      .select('id, slug, content_id, title')
      .single()

    // Slug unique-constraint violation — retry once with a random suffix
    if (insertError && insertError.code === '23505' && insertError.message.includes('slug')) {
      const retrySlug = initialSlug + '-' + Math.random().toString(36).slice(2, 6)
      const retry = await supabase
        .from('articles')
        .insert(buildRow(retrySlug))
        .select('id, slug, content_id, title')
        .single()

      inserted = retry.data
      insertError = retry.error

      if (insertError) {
        return NextResponse.json(
          { error: 'Slug conflict — please set a unique slug manually' },
          { status: 409 }
        )
      }
    }

    if (insertError || !inserted) {
      console.error('articles/publish insert error:', insertError)
      const refused = writeRefused(insertError)
      return NextResponse.json(refused.body, { status: refused.status })
    }

    // Refresh the article caches (lib/article-cache.ts): the lists and counts,
    // and getArticleBySlug's entry, including a cached "not found" from before
    // this insert. inserted.slug, not initialSlug — the slug-conflict retry
    // above may have changed it.
    refreshArticleCaches({ slugs: [inserted.slug] })

    return NextResponse.json({
      success:    true,
      documentId: inserted.id,
      contentId:  inserted.content_id,
      title:      inserted.title,
      slug:       inserted.slug,
    })

  } catch (err: unknown) {
    reportServerError('admin article publish failed', err, { area: 'admin' })
    return NextResponse.json({ error: wrote ? WRITE_UNSURE : WORDING.somethingWrong }, { status: 500 })
  }
}
