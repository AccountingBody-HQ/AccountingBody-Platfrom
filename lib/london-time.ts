// MK2: a day and a time as the team types them (London), and the moment they mean. No server code.

const LONDON = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

/** A moment written as a date-and-time field holds it, in London: "2027-07-05T09:00". */
export function londonField(at: Date): string {
  const p = Object.fromEntries(LONDON.formatToParts(at).map(part => [part.type, part.value]))
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`
}

/** The moment that a typed London time means; null when it is no time, or one that the clocks leap over in spring. In autumn, when an hour comes twice, the first of the two. */
export function londonMoment(field: unknown): Date | null {
  if (typeof field !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(field)) return null
  for (const ahead of [1, 0]) {   // summer time is an hour ahead: tried first, so that the earlier of two equal times is meant
    const at = new Date(Date.parse(field + ':00Z') - ahead * 3_600_000)
    if (!Number.isNaN(at.getTime()) && londonField(at) === field) return at
  }
  return null
}
