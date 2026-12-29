import { ADMIN_COLORS } from '@/lib/admin-theme'

/** What must be known before a list of the admin is read: that it could not be read, or that it was cut (lib/admin-list.ts). */
export default function ListNote({ notes }: { notes: readonly (string | null)[] }) {
  const shown = notes.filter((n): n is string => n !== null)
  if (shown.length === 0) return null
  return (
    <div role="status" className="rounded-xl px-4 py-3 mb-6 text-sm font-semibold" style={{ background: ADMIN_COLORS.warningBg, border: `1px solid ${ADMIN_COLORS.warning}`, color: ADMIN_COLORS.warning }}>
      {shown.map((n) => <p className="text-inherit" key={n}>{n}</p>)}
    </div>
  )
}
