// app/glossary/page.tsx — W3-4 (D491 call A, D505): one home for terms.
// The glossary hub held no terms of its own (every link went to /dictionary),
// so its address forwards permanently (308) to the dictionary, whose front now
// carries the A–Z bar and the subjects. Read at request time so the answer is
// always the permanent forward, on both sites.
import { permanentRedirect } from 'next/navigation'

export const dynamic = 'force-dynamic'

export default function GlossaryPage(): never {
  permanentRedirect('/dictionary')
}
