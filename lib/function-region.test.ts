import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// Owner decision D325: server functions run in Dublin, next to the database.

const text = readFileSync(join(process.cwd(), 'vercel.json'), 'utf8')
const config = JSON.parse(text) as { regions: unknown; crons: unknown[]; headers: unknown[] }
const sha256 = (value: string) => createHash('sha256').update(value).digest('hex')

describe('function region', () => {
  it('is Dublin, and nothing else', () => {
    expect(config.regions).toStrictEqual(['dub1'])
  })

  it('the seven crons are unchanged, then the daily Google notice (FI-2)', () => {
    expect(config.crons).toStrictEqual([
      { path: '/api/cron/expire-jobs', schedule: '0 6 * * *' },
      { path: '/api/ingest/orchestrator', schedule: '*/15 * * * *' },
      { path: '/api/cron/prune-pending-subscribers', schedule: '30 6 * * *' },
      { path: '/api/cron/prune-saved-jobs', schedule: '0 7 * * *' },
      { path: '/api/cron/prune-expired-jobs', schedule: '30 7 * * *' },
      { path: '/api/cron/prune-import-logs', schedule: '45 7 * * *' },
      { path: '/api/cron/similar-jobs', schedule: '4 3 * * *' },
      { path: '/api/cron/google-indexing', schedule: '17 8 * * *' },
      // SC-4 (D714): the daily scholarship link check, re-pinned on purpose.
      { path: '/api/cron/check-scholarships', schedule: '23 4 * * *' },
      // TD1A: the adviser's door, every two minutes (it does nothing while the owner's switch is closed).
      { path: '/api/cron/adviser-door', schedule: '*/2 * * * *' },
      { path: '/api/cron/film-pages', schedule: '41 * * * *' },
      { path: '/api/cron/newsletter', schedule: '9,24,39,54 * * * *' },
      { path: '/api/cron/waiting-reminder', schedule: '12 8,10 * * 1-5' },
    ])
  })

  it('the headers are unchanged', () => {
    expect(config.headers).toHaveLength(1)
    // P1Z: the header lets a page play the podcast's sound from our store (lib/podcast/pages.test.tsx); re-pinned on purpose.
    expect(sha256(JSON.stringify(config.headers))).toBe('3e473cb58eddb3f4aece2ee1c6994765cb7f1e8ff735ee126de2e8d45f8453c9')
  })

  it('without the region line the file is byte-identical to the one before', () => {
    const lines = text.split('\n')
    const line = '  "regions": ["dub1"],'
    expect(lines.filter((x) => x === line)).toHaveLength(1)
    expect(sha256(lines.filter((x) => x !== line).join('\n'))).toBe('872dca19f9712c4b8bff99737c2ddfd1290736e2ecd12c2ee7b964ab44e1596a')
  })
})
