// Sentry in the visitor's browser. Next 16 builds with Turbopack, which puts THIS file into every page by its name; the old
// name, sentry.client.config.ts, was put in by Sentry's webpack step only, so under Turbopack nothing started Sentry (sn1).
import * as Sentry from '@sentry/nextjs'
import {
  filterBrowserBreadcrumb,
  filterBrowserEvent,
  filterBrowserSpan,
  filterBrowserTransaction,
  limitEvents,
} from './lib/sentry-browser-privacy'

Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  tracesSampleRate: 0.1,
  // Page-load and navigation timings as before; interaction timing is not
  // recorded.
  integrations: [Sentry.browserTracingIntegration({ enableInp: false })],
  // Browser problem reports, trail entries and timings keep only what is
  // needed to fix a problem. At most 10 problem reports are sent per page load.
  beforeSend: limitEvents(filterBrowserEvent, 10),
  beforeBreadcrumb: filterBrowserBreadcrumb,
  beforeSendTransaction: filterBrowserTransaction,
  beforeSendSpan: filterBrowserSpan,
})

// Sentry's hook for the start of a move between pages (onRouterTransitionStart) is NOT handed over: with it the browser would
// send timings of moves that it did not send before Next 16, and this file restores what was sent, no more (cl4).
