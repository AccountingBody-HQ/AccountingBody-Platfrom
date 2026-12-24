// lib/email-shape.ts — the shape of an e-mail address, ONE rule for the forms, the routes and the privacy
// tools (A1-3). It checks the shape only (something@domain.tld); whether the address exists is settled by
// the confirmation link. Pure and browser-safe.
export const EMAIL_SHAPE = /^[A-Za-z0-9.!#$%&'+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/

/** True for a typed address of the usual shape (spaces around it are ignored). */
export function isEmailShape(value: unknown): boolean {
  return typeof value === 'string' && value.trim().length <= 320 && EMAIL_SHAPE.test(value.trim())
}
