// lib/email-colours.ts — the two small colours of our e-mails that depend on what they stand on (CT1). An
// e-mail has no style sheet of ours, so each template writes its colours itself. Pure.

/** The gold of the small line at the top. #C9982A is 6.5:1 on Accounting Body's navy but 4.0:1 on EthioTax's
 *  green #1A4731, too weak to read; there the light gold of the site is used, 5.4:1. */
export const goldOn = (ground: string): string => (ground.toUpperCase() === '#0C1A3D' ? '#C9982A' : '#e8b030')
