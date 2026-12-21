import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  RECHECK_MONTHS, VERIFICATION_WORDS as W, VERIFIED_BODY_MAX, VERIFIED_EVIDENCE_MAX, dayLabel, londonDay, realDay, recheckDay,
  verificationChange, verificationState,
} from './network-verification'

// VP-1 (D761, D762): the verification record of a network member - the pure rules.

describe('VP-1: days', () => {
  it('reads the London calendar day, also across midnight and the clock change', () => {
    expect(londonDay(new Date('2026-12-21T23:59:59Z'))).toBe('2026-12-21')
    expect(londonDay(new Date('2026-12-22T00:00:00Z'))).toBe('2026-12-22')
    expect(londonDay(new Date('2027-06-30T23:30:00Z'))).toBe('2027-07-01')
    expect(londonDay(new Date('2027-06-30T22:59:00Z'))).toBe('2027-06-30')
  })

  it('accepts only real days written YYYY-MM-DD', () => {
    expect(realDay('2026-12-21')).toBe('2026-12-21')
    expect(realDay('2028-02-29')).toBe('2028-02-29')
    for (const bad of ['2027-02-29', '2026-13-01', '2026-00-10', '2026-12-32', '21/12/2026', '2026-12-21T00:00:00Z', '', ' 2026-12-21', null, undefined, 20261221, {}]) {
      expect(realDay(bad)).toBeNull()
    }
  })

  it('puts the re-check one year on, on the last day of a shorter month', () => {
    expect(RECHECK_MONTHS).toBe(12)
    expect(recheckDay('2026-12-21')).toBe('2027-12-21')
    expect(recheckDay('2028-02-29')).toBe('2029-02-28')
    expect(recheckDay('2027-01-31')).toBe('2028-01-31')
    expect(recheckDay('not a day')).toBeNull()
  })

  it('labels a day as the admin card does', () => {
    expect(dayLabel('2026-12-21')).toBe('21 Dec 2026')
    expect(dayLabel('2027-01-05')).toBe('5 Jan 2027')
    expect(dayLabel('soon')).toBe('soon')
  })
})

describe('VP-1: what the card shows', () => {
  it('shows a state only for an approved application', () => {
    for (const status of ['pending', 'under_review', 'rejected', null, undefined, '']) {
      expect(verificationState({ status, verified_on: '2026-12-21' }, '2026-12-22')).toBe('none')
    }
    expect(verificationState({ status: 'approved', verified_on: null }, '2026-12-22')).toBe('none')
    expect(verificationState({ status: 'approved', verified_on: 'x' }, '2026-12-22')).toBe('none')
  })

  it('is verified until the re-check day, then due', () => {
    const row = { status: 'approved', verified_on: '2026-12-21' }
    expect(verificationState(row, '2026-12-21')).toBe('verified')
    expect(verificationState(row, '2027-12-20')).toBe('verified')
    expect(verificationState(row, '2027-12-21')).toBe('due')
    expect(verificationState(row, '2030-01-01')).toBe('due')
  })
})

describe('VP-1: the rule for one save', () => {
  const today = '2026-12-21'

  it('marks an approved application as verified today, with tidy texts', () => {
    expect(verificationChange({ verified: true, body: '  ICAEW \n register ', evidence: ' Membership  number seen ' }, 'approved', today)).toStrictEqual({
      ok: true, update: { verified_on: today, verified_body: 'ICAEW register', verified_evidence: 'Membership number seen' },
    })
    expect(verificationChange({ verified: true, body: 'ACCA', evidence: '   ' }, 'approved', today)).toStrictEqual({
      ok: true, update: { verified_on: today, verified_body: 'ACCA', verified_evidence: null },
    })
  })

  it('never takes a date from the request', () => {
    const r = verificationChange({ verified: true, body: 'ACCA', verified_on: '1999-01-01', date: '1999-01-01' }, 'approved', today)
    expect(r).toStrictEqual({ ok: true, update: { verified_on: today, verified_body: 'ACCA', verified_evidence: null } })
  })

  it('refuses any status but approved', () => {
    for (const status of ['pending', 'under_review', 'rejected', null, undefined, 'APPROVED']) {
      expect(verificationChange({ verified: true, body: 'ACCA' }, status, today)).toStrictEqual({ ok: false, error: W.onlyApproved })
    }
  })

  it('needs a body and keeps to the lengths the database checks', () => {
    expect(verificationChange({ verified: true, body: '   ' }, 'approved', today)).toStrictEqual({ ok: false, error: W.needBody })
    expect(verificationChange({ verified: true, body: 42 }, 'approved', today)).toStrictEqual({ ok: false, error: W.needBody })
    expect(verificationChange({ verified: true, body: 'a'.repeat(VERIFIED_BODY_MAX + 1) }, 'approved', today)).toStrictEqual({ ok: false, error: W.tooLong })
    expect(verificationChange({ verified: true, body: 'a', evidence: 'b'.repeat(VERIFIED_EVIDENCE_MAX + 1) }, 'approved', today)).toStrictEqual({ ok: false, error: W.tooLong })
    const full = verificationChange({ verified: true, body: 'a'.repeat(VERIFIED_BODY_MAX), evidence: 'b'.repeat(VERIFIED_EVIDENCE_MAX) }, 'approved', today)
    expect(full.ok).toBe(true)
  })

  it('clears the record at any status, and refuses anything unclear', () => {
    const cleared = { ok: true, update: { verified_on: null, verified_body: null, verified_evidence: null } }
    expect(verificationChange({ verified: false }, 'approved', today)).toStrictEqual(cleared)
    expect(verificationChange({ verified: false, body: 'kept?' }, 'rejected', today)).toStrictEqual(cleared)
    for (const payload of [null, undefined, 'x', 7, [], {}, { verified: 'true' }, { verified: 1 }]) {
      expect(verificationChange(payload, 'approved', today)).toStrictEqual({ ok: false, error: W.failed })
    }
    expect(verificationChange({ verified: true, body: 'ACCA' }, 'approved', 'tomorrow')).toStrictEqual({ ok: false, error: W.failed })
  })
})

describe('VP-1: the migration and the screen', () => {
  const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8')

  it('migration 0056 adds exactly the three columns and the check, and keeps to the same lengths', () => {
    const sql = read('migrations/0056_network_verification.sql')
    const partB = sql.slice(sql.indexOf('\nBEGIN;'), sql.indexOf('\nCOMMIT;'))
    expect(partB.match(/ADD COLUMN /g)).toHaveLength(3)
    expect(partB).toContain('ADD COLUMN verified_on date,')
    expect(partB).toContain(`char_length(verified_body) BETWEEN 1 AND ${VERIFIED_BODY_MAX}`)
    expect(partB).toContain(`char_length(verified_evidence) BETWEEN 1 AND ${VERIFIED_EVIDENCE_MAX}`)
    expect(partB).not.toMatch(/INSERT INTO|DELETE FROM|UPDATE public|DROP (TABLE|COLUMN|CONSTRAINT)|GRANT |REVOKE |TRUNCATE/)
    expect(partB).toContain("NOTIFY pgrst, 'reload schema';")
  })

  it('nothing about verification reaches a public page or the public application route', () => {
    for (const path of ['app/firms-freelancers/page.tsx', 'app/firms-freelancers/join/page.tsx', 'app/api/firms-application/route.ts', 'lib/network-invite.ts']) {
      expect(read(path)).not.toMatch(/verified_on|verified_body|verified_evidence|network-verification/)
    }
    const lib = read('lib/network-verification.ts')
    expect(lib).not.toMatch(/localStorage|sessionStorage|document\.cookie|fetch\(|process\.env/)
  })
})
