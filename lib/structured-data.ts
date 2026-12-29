// lib/structured-data.ts — the one source of the site's hidden labels
// (JSON-LD, schema.org), rendered by components/StructuredData.tsx.
//
// Rules (owner decisions D348 item 16 and D350):
// - Every value repeats something the page visibly shows, or the page's own
//   canonical address. Callers pass the same values the page renders.
// - Addresses are the page's canonical (lib/canonical.ts), on both brands.
// - The organisation is the brand as shown (lib/brand.ts), with its home
//   address. No logo: the site has no public logo file.
// - No dates are emitted, and there is no FAQPage helper.
import { AB_URL, ET_URL, ownerUrl } from '@/lib/canonical'
import { brandName } from '@/lib/brand'
import { durationOf, paragraphsOf } from '@/lib/media-video'
import type { PublicVideo } from '@/lib/media-public'
import { PODCAST_FEED, PODCAST_HUB, spanOf } from '@/lib/podcast/episode'
import { PODCAST_WORDING } from '@/lib/podcast/wording'

const CONTEXT = 'https://schema.org'

export function brandHomeUrl(isEthioTax: boolean): string {
  return isEthioTax ? ET_URL : AB_URL
}

function organisation(isEthioTax: boolean) {
  return {
    '@type': 'Organization' as const,
    name:    brandName(isEthioTax),
    url:     brandHomeUrl(isEthioTax),
  }
}

export function organizationSchema(isEthioTax: boolean) {
  return { '@context': CONTEXT, ...organisation(isEthioTax) }
}

export function websiteSchema(isEthioTax: boolean) {
  return {
    '@context': CONTEXT,
    '@type':    'WebSite',
    name:        brandName(isEthioTax),
    url:         brandHomeUrl(isEthioTax),
  }
}

// An author name that names a team or an organisation (for example the
// default "Accounting Body Editorial Team", lib/article-normaliser.ts) is an
// Organization; any other name is a Person.
const ORGANISATION_AUTHOR = /\b(team|editorial|editors?|staff|ltd|limited)\b|accounting ?body|ethiotax/i

export function authorType(name: string): 'Organization' | 'Person' {
  return ORGANISATION_AUTHOR.test(name) ? 'Organization' : 'Person'
}

export function articleSchema({
  title,
  description,
  url,
  authorName,
  isEthioTax,
}: {
  title:        string
  description?: string
  url:          string
  authorName?:  string
  isEthioTax:   boolean
}) {
  return {
    '@context':  CONTEXT,
    '@type':     'Article',
    headline:     title,
    ...(description ? { description } : {}),
    url,
    mainEntityOfPage: { '@type': 'WebPage', '@id': url },
    ...(authorName ? { author: { '@type': authorType(authorName), name: authorName } } : {}),
    publisher:    organisation(isEthioTax),
  }
}

/** A news item (D1b): the site is its author and its publisher; no person is named. */
export function newsArticleSchema({ title, description, url, published, modified }: { title: string; description: string; url: string; published: string; modified: string }) {
  return { ...articleSchema({ title, description, url, isEthioTax: false }), '@type': 'NewsArticle', datePublished: published, dateModified: modified, author: organisation(false) }
}

/** The podcast (C4): the show, by its page and its feed. */
export function podcastSchema() {
  return { '@context': CONTEXT, '@type': 'PodcastSeries', name: PODCAST_WORDING.show, description: PODCAST_WORDING.intro, url: ownerUrl('accountingbody', PODCAST_HUB), webFeed: ownerUrl('accountingbody', PODCAST_FEED), inLanguage: 'en-GB', publisher: organisation(false) }
}
export function episodeSchema({ title, description, url, sound, seconds, published }: { title: string; description: string; url: string; sound: string; seconds: number; published: string }) {
  return {
    '@context': CONTEXT, '@type': 'PodcastEpisode', name: title, description, url, datePublished: published, duration: spanOf(seconds), inLanguage: 'en-GB',
    associatedMedia: { '@type': 'MediaObject', contentUrl: sound, encodingFormat: 'audio/mpeg' }, partOfSeries: { '@type': 'PodcastSeries', name: PODCAST_WORDING.show, url: ownerUrl('accountingbody', PODCAST_HUB) }, publisher: organisation(false),
  }
}

export function courseSchema({
  name,
  description,
  url,
  level,
  isEthioTax,
  planned,
}: {
  name:         string
  description?: string
  url:          string
  level?:       string
  isEthioTax:   boolean
  /** A planned course: what its page says of its time (PT1H30M), its outcomes and what is needed first. */
  planned?:     { time: string; teaches: readonly string[]; needs: readonly string[] }
}) {
  return {
    '@context':  CONTEXT,
    '@type':     'Course',
    name,
    ...(description ? { description } : {}),
    url,
    ...(level ? { educationalLevel: level } : {}),
    isAccessibleForFree: true,
    ...(planned ? {
      ...(planned.teaches.length ? { teaches: planned.teaches } : {}),
      ...(planned.needs.length ? { coursePrerequisites: planned.needs } : {}),
      offers: { '@type': 'Offer', category: 'Free', price: 0, priceCurrency: 'GBP' },
      ...(planned.time ? { hasCourseInstance: { '@type': 'CourseInstance', courseMode: 'Online', courseWorkload: planned.time } } : {}),
    } : {}),
    provider:    organisation(isEthioTax),
  }
}

/** A video shown on a page: its words are the transcript the page shows. The picture's address is read by search engines, never loaded by the page. */
export function videoSchema({ name, video }: { name: string; video: PublicVideo }) {
  return {
    '@context':   CONTEXT,
    '@type':      'VideoObject',
    name,
    description:  paragraphsOf(video.transcript)[0] ?? name,
    thumbnailUrl: `https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`,
    uploadDate:   video.since,
    duration:     durationOf(video.seconds),
    embedUrl:     `https://www.youtube-nocookie.com/embed/${video.id}`,
    transcript:   paragraphsOf(video.transcript).join('\n\n'),
  }
}

export function itemListSchema(items: { name: string; url: string }[]) {
  return {
    '@context':      CONTEXT,
    '@type':         'ItemList',
    itemListElement: items.map((item, index) => ({
      '@type':   'ListItem',
      position:   index + 1,
      name:       item.name,
      url:        item.url,
    })),
  }
}

export function lessonSchema({
  name,
  url,
  course,
  isEthioTax,
}: {
  name:       string
  url:        string
  course:     { name: string; url: string }
  isEthioTax: boolean
}) {
  return {
    '@context':  CONTEXT,
    '@type':     'LearningResource',
    name,
    url,
    learningResourceType: 'lesson',
    isPartOf:    { '@type': 'Course', name: course.name, url: course.url },
    provider:    organisation(isEthioTax),
  }
}

export function breadcrumbSchema(items: { name: string; url: string }[]) {
  return {
    '@context':      CONTEXT,
    '@type':         'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type':   'ListItem',
      position:   index + 1,
      name:       item.name,
      item:       item.url,
    })),
  }
}

// A practice set: its name and description only — never its questions or
// answers (owner decision D350 E).
export function quizSchema({
  name,
  description,
  url,
  isEthioTax,
}: {
  name:         string
  description?: string
  url:          string
  isEthioTax:   boolean
}) {
  return {
    '@context':       CONTEXT,
    '@type':          'Quiz',
    name,
    ...(description ? { description } : {}),
    url,
    isAccessibleForFree: true,
    provider:          organisation(isEthioTax),
  }
}

// A question explainer page (D401): its title and summary only — never the
// question, its options or its answer (the same rule as quizSchema, D350 E).
export function explainerSchema({
  name,
  description,
  url,
  set,
  isEthioTax,
}: {
  name:         string
  description?: string
  url:          string
  set:          { name: string; url: string }
  isEthioTax:   boolean
}) {
  return {
    '@context':           CONTEXT,
    '@type':              'LearningResource',
    name,
    ...(description ? { description } : {}),
    url,
    learningResourceType: 'explanation',
    isAccessibleForFree:  true,
    isPartOf:             { '@type': 'Quiz', name: set.name, url: set.url },
    provider:             organisation(isEthioTax),
  }
}

export function webPageSchema({
  type,
  name,
  description,
  url,
}: {
  type:         'WebPage' | 'CollectionPage'
  name:         string
  description?: string
  url:          string
}) {
  return {
    '@context': CONTEXT,
    '@type':    type,
    name,
    ...(description ? { description } : {}),
    url,
  }
}

export function definedTermSetSchema({
  name,
  url,
  terms,
}: {
  name:  string
  url:   string
  terms: { name: string; description?: string }[]
}) {
  return {
    '@context':     CONTEXT,
    '@type':        'DefinedTermSet',
    name,
    url,
    hasDefinedTerm: terms.map(term => ({
      '@type': 'DefinedTerm',
      name:     term.name,
      ...(term.description ? { description: term.description } : {}),
    })),
  }
}
