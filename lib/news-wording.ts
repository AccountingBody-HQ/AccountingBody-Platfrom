// What the News pages say (release D1b). Each sentence was read against the legal rules and against what the record itself
// demands (migration 0070): checked, signed, an interest said, a correction for every change. Nothing here is advice.
import { NEWS_CLOSING } from '@/lib/content-engine'

export const NEWS_WORDING = {
  hub: 'News and analysis',
  eyebrow: 'News',
  intro: 'What happened in business, accounting and tax, told from official sources, and what it means for your work.',
  kind: { analysis: 'Analysis', brief: 'In brief' },
  published: (day: string) => `Published ${day}`,
  corrected: (day: string) => `Corrected ${day}`,
  sourcesTitle: 'Sources',
  sourcesHelp: 'Each part of “What happened” rests on an official source in this list. The numbers in the text lead here.',
  official: 'Official source',
  press: 'Press',
  source: (publisher: string, day: string) => [publisher, day && `read on ${day}`].filter(Boolean).join(', '),
  signed: 'The facts of this item were checked against its sources, and a person signed it off before it was published.',
  closing: NEWS_CLOSING,
  interest: (text: string) => `Our interest in this story: ${text}`,
  correctionsTitle: 'Corrections',
  correctionsIntro: 'Every change made to a published item, with the reason, the newest first.',
  correctionsNone: 'No published item has needed a correction.',
  correctionsLink: 'All corrections',
  wrong: 'Something wrong in this item?',
  tell: 'Tell us',
  withdrawn: 'Withdrawn',
  withdrawnHelp: 'This item was withdrawn. Its text is no longer shown. The reason:',
  more: 'More news',
  older: 'Older items',
  none: 'Nothing is published here at the moment.',
} as const
