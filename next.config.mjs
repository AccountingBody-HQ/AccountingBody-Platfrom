import { withSentryConfig } from '@sentry/nextjs/config'
import { LEGACY_WORDPRESS_REDIRECTS } from './lib/legacy-wordpress-redirects.mjs'
import { LEGACY_WORDPRESS_PATTERNS } from './lib/legacy-wordpress-redirects.mjs'
import { OLD_PRACTICE_SET_REDIRECTS } from './lib/old-practice-set-redirects.mjs'

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: {
    scrollRestoration: true,
    // BM-1 (D699): Next.js's own memory savers for the build (same output): compile in a separate worker
    // that exits before the lint and type check, and lighter compile caches.
    webpackMemoryOptimizations: true,
    webpackBuildWorker: true,
  },
  images: {
    remotePatterns: [],
  },
  async redirects() {
    return [
      // /free-courses/ is the canonical URL — everything else redirects here
      {
        source: '/courses',
        destination: '/free-courses',
        permanent: true,
      },
      {
        source: '/courses/:path*',
        destination: '/free-courses/:path*',
        permanent: true,
      },
      {
        source: '/course',
        destination: '/free-courses',
        permanent: true,
      },
      {
        source: '/course/:path*',
        destination: '/free-courses/:path*',
        permanent: true,
      },
      // Lesson redirect must come before the general /study/courses/:path* redirect
      // below, so this more specific path matches first — the old lesson URL segment
      // is "lessons", the new one is "learn".
      {
        source: '/study/courses/:slug/lessons/:lessonSlug',
        destination: '/free-courses/:slug/learn/:lessonSlug',
        permanent: true,
      },
      {
        source: '/study/courses/:slug',
        destination: '/free-courses/:slug',
        permanent: true,
      },
      {
        source: '/study/courses',
        destination: '/free-courses',
        permanent: true,
      },
      {
        source: '/study/courses/:path*',
        destination: '/free-courses/:path*',
        permanent: true,
      },
      // One course has a new address (owner decision D320)
      { source: '/free-courses/test-3', destination: '/free-courses/bookkeeping-essentials-recording-financial-transactions', permanent: true },
      { source: '/free-courses/test-3/:path*', destination: '/free-courses/bookkeeping-essentials-recording-financial-transactions/:path*', permanent: true },
      // Old practice-set addresses Google still asks for (Search Console, 4 Dec 2026; frozen list)
      ...OLD_PRACTICE_SET_REDIRECTS.map(({ source, destination }) => ({ source, destination, permanent: true })),

      // Legacy WordPress URLs — safe redirects (no existing routes affected)
      { source: '/module/:slug', destination: '/articles/:slug', permanent: true },
      { source: '/firms', destination: '/firms-freelancers', permanent: true },
      { source: '/all-resources', destination: '/study', permanent: true },
      { source: '/study-hub', destination: '/study', permanent: true },
      { source: '/practitioner-apply', destination: '/firms-freelancers/join', permanent: true },

      // /hire-talent is the legacy, orphaned route — /jobs/hire-talent is current
      { source: '/hire-talent', destination: '/jobs/hire-talent', permanent: true },
      { source: '/hire-talent/:path*', destination: '/jobs/hire-talent/:path*', permanent: true },

      // Old WordPress attachment, category, author and tag addresses (frozen list)
      ...LEGACY_WORDPRESS_REDIRECTS.map(({ source, destination }) => ({ source, destination, permanent: true })),
      // Old WordPress address classes without an exact row (frozen patterns; after every exact rule)
      ...LEGACY_WORDPRESS_PATTERNS.map(({ source, destination }) => ({ source, destination, permanent: true })),
    ]
  },
  async rewrites() {
    return {
      // Google's site-ownership file for the daily Google notice's robot
      // account (FI-2b, D486): /google<16 hex>.html is answered by
      // app/api/google-site-file, which serves only the robot's own token.
      afterFiles: [
        { source: '/:file(google[0-9a-f]{16}\\.html)', destination: '/api/google-site-file?file=:file' },
      ],
    }
  },
}
export default withSentryConfig(nextConfig, {
  org: 'accounting-body',
  project: 'javascript-accountingbody-website',
  silent: !process.env.CI,
  telemetry: false,
  widenClientFileUpload: true,
  // The browser bundle carries no list of the site's page routes.
  routeManifestInjection: false,
  webpack: {
    treeshake: {
      removeDebugLogging: true,
    },
  },
  _experimental: {
    vercelCronsMonitoring: true,
  },
})
