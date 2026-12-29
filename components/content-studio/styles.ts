// The Content Studio's look (its card, input and state styles), from the
// admin colours; shared by both makers. Class names and styles only.
import { ADMIN_COLORS } from '@/lib/admin-theme'

export const C = {
  card: { background: ADMIN_COLORS.bg, border: `1px solid ${ADMIN_COLORS.border}`, borderRadius: 16 },
  input: { background: ADMIN_COLORS.card, border: `1px solid ${ADMIN_COLORS.borderLight}`, borderRadius: 10, color: ADMIN_COLORS.text },
  active: { background: ADMIN_COLORS.border, border: `1px solid ${ADMIN_COLORS.gold}`, color: ADMIN_COLORS.text },
  idle: { background: ADMIN_COLORS.card, border: `1px solid ${ADMIN_COLORS.borderLight}`, color: ADMIN_COLORS.textMuted },
  success: { background: ADMIN_COLORS.successBg, border: `1px solid ${ADMIN_COLORS.success}`, color: ADMIN_COLORS.success },
  warning: { background: ADMIN_COLORS.warningBg, border: `1px solid ${ADMIN_COLORS.warning}`, color: ADMIN_COLORS.warning },
  danger: { background: ADMIN_COLORS.dangerBg, border: `1px solid ${ADMIN_COLORS.danger}`, color: ADMIN_COLORS.danger },
  muted: { color: ADMIN_COLORS.textMuted },
  // A short confirmation such as "Copied": green text, no box.
  successText: { color: ADMIN_COLORS.success },
  // B4: a state line that asks for a look: amber text, no box.
  warningText: { color: ADMIN_COLORS.warning },
  gold: { color: ADMIN_COLORS.gold },
  // P-1: a Plan tab row, a subject summary card and a small subject label.
  row: { background: ADMIN_COLORS.card, border: `1px solid ${ADMIN_COLORS.border}`, borderRadius: 12 },
  pill: { background: ADMIN_COLORS.border, color: ADMIN_COLORS.gold, borderRadius: 9999 },
} as const

export const FOCUS = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-white'
export const BUTTON = `flex items-center gap-2 text-xs font-bold px-4 py-2 rounded-xl disabled:opacity-50 ${FOCUS}`
export const FIELD = `w-full text-sm rounded-xl px-3 py-2.5 ${FOCUS}`
/** A note in a coloured box: room round the words, corners as every box. */
export const NOTE = 'rounded-xl p-3 text-xs'
export const CARD = 'rounded-2xl border p-6 mb-6'
export const HEADING = 'text-white font-bold text-sm'
export const HELP = 'text-xs mb-3'
