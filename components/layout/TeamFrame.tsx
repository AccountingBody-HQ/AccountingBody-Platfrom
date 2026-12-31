// FR1: the outer frame of the team's own pages and of their sign-in page (app/layout.tsx chooses it by lib/team-frame.ts).
// It holds what every page needs (the way past the menu, the line that shows a page is coming, the button back to the
// top) and nothing of the public frame. Nothing here counts a visit, shows an advert or loads a script of another company;
// the site's own error reporting stays on every page, with the area's address written as "admin-area" and no search words.
import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import NavigationWatch from '@/components/NavigationWatch'
import RouteProgressBar from '@/components/RouteProgressBar'
import ScrollToTop from '@/components/ScrollToTop'
import TeamFrameWatch from './TeamFrameWatch'

/** In no search result, and with no words or picture for a shared link. */
export function teamMetadata(site: string, icon: string): Metadata {
  return {
    metadataBase: new URL(site),
    title: { default: 'Admin Console', template: '%s | Admin Console' },
    robots: { index: false, follow: false },
    icons: { icon: [{ url: icon, type: 'image/svg+xml' }] },
  }
}

export default function TeamFrame({ children }: { children: ReactNode }) {
  return (
    <html lang="en-GB">
      <body data-frame="team" className="antialiased min-h-screen flex flex-col" style={{ background: '#080d1a' }}>
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-navy-950 focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-navy-950"
        >
          Skip to main content
        </a>
        <RouteProgressBar />
        <NavigationWatch />
        <TeamFrameWatch />
        <main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none">{children}</main>
        <ScrollToTop />
      </body>
    </html>
  )
}
