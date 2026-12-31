'use client'
// FR3: the other direction of TeamFrameWatch. A page of the team's area that is reached by a move inside the site from a
// public page (Back, after the watch has loaded a public page anew) would be drawn in the PUBLIC frame, with its visit
// counting. The team's shell and the sign-in page draw this part: when the frame round them is not the team's, the page
// is loaded anew, once, and the door then gives it its own frame. It stands only in the team's own pages, so no public
// file names the area.
import { useEffect } from 'react'

/** The mark that components/layout/TeamFrame.tsx writes on its body. */
export const FRAME_MARK = 'team'

/** Whether to load anew: the frame is not the team's, and this page was not itself just loaded (so it can never loop). */
export function wrongFrame(mark: string | undefined, loaded: string, here: string): boolean {
  return mark !== FRAME_MARK && loaded !== here
}

export default function OwnFrame() {
  useEffect(() => {
    const entry = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
    if (wrongFrame(document.body.dataset.frame, entry?.name ?? '', window.location.href)) window.location.reload()
  }, [])
  return null
}
