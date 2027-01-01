// Which of the Studio's own publishing routes takes a piece of work from the shelf, and what it is sent (TD5): the very
// bodies the four makers send for an answer that was pasted. Pure.
import type { ShelfKind } from '@/lib/content-studio/shelf'
import type { PublishPayload } from '@/lib/content-studio/publish'
import { bodies } from './view'

/** `route`: under the Studio's own address; null: the question sets' publishing route. */
export function publishBody(work: { kind: ShelfKind; ask: Record<string, unknown>; answer: string; check: { publish?: unknown } | null }, owner: string): { route: string | null; body: unknown } {
  const pasted = { ...work.ask, door: 'copy', answer: work.answer }
  if (work.kind === 'questions') return { route: null, body: bodies.publish(work.check?.publish as PublishPayload) }
  if (work.kind === 'document') return { route: 'publish-note', body: { ...pasted, canonicalOwner: owner } }
  return { route: work.kind === 'explainer' ? 'publish-explainer' : 'publish-upgrade', body: pasted }
}
