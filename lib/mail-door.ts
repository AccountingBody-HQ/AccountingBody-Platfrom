// The one door for every e-mail the site sends (release MA1; the marketing suite's groundwork, D1309: delivery rented behind
// our own adapter). No other file makes a client of the mail service: a test holds the code to it. Each place says of which
// KIND its e-mails are, because the mailbox providers ask for a steady sender per kind: a complaint about a newsletter must
// not weigh on an e-mail that somebody is waiting for.
//   waited      an answer, a confirmation link, a decision, a receipt: somebody waits for it
//   team        a notice to ourselves
//   newsletter  an issue to the readers who subscribed
//   marketing   a campaign (nothing sends one yet)
// A kind may have a sender's address of its own, by a setting; without the setting every e-mail leaves exactly as it always
// did. Only the address changes, never the name before it, the words or who gets it. Another mail service would be put here.
import { Resend } from 'resend'
import { reportServerError } from '@/lib/report-error'

export type MailKind = 'waited' | 'team' | 'newsletter' | 'marketing'
/** The setting that names a kind's own sender. What somebody waits for keeps the address he knows. */
export const SENDER_SETTING: Readonly<Partial<Record<MailKind, () => string | undefined>>> = { newsletter: () => process.env.MAIL_FROM_NEWSLETTER, marketing: () => process.env.MAIL_FROM_MARKETING }
/** An address on our own domain or on one below it, and nothing else: a slip in a setting must not send in a stranger's name. */
const OUR_ADDRESS = /^[a-z0-9][a-z0-9._-]{0,63}@(?:[a-z0-9-]+\.)?accountingbody\.com$/
/** The kind's own sender, or null: no setting, or one that is not an address of ours (reported). */
export function ownSender(kind: MailKind): string | null {
  const address = (SENDER_SETTING[kind]?.() ?? '').trim().toLowerCase()
  if (address === '') return null
  if (OUR_ADDRESS.test(address)) return address
  reportServerError('mail door sender refused', new Error('the setting is no address of ours'), { area: 'public', code: kind })
  return null
}
/** "EthioTax <noreply@…>" with another address: the name stays as it is. */
export const withSender = (from: string, address: string): string => (/<[^<>]*>\s*$/.test(from) ? from.replace(/<[^<>]*>\s*$/, `<${address}>`) : address)

export function mailDoor(kind: MailKind): Resend {
  const client = new Resend(process.env.RESEND_API_KEY), address = ownSender(kind)
  if (address === null) return client
  const send = client.emails.send.bind(client.emails)
  client.emails.send = ((mail: Parameters<typeof send>[0], options?: Parameters<typeof send>[1]) => send({ ...mail, from: withSender(mail.from ?? '', address) } as Parameters<typeof send>[0], options)) as typeof client.emails.send
  return client
}
