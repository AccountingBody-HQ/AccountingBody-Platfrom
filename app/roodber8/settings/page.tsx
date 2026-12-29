import { CheckCircle, Circle, HelpCircle, Server } from "lucide-react"
import { requireAdmin } from "@/lib/admin-auth"
import { readSubjectsWithSource } from "@/lib/subjects"
import { SUBJECTS_WORDING } from "@/lib/subjects-wording"
import { version as nextVersion } from "next/package.json"

export default async function SettingsPage() {
  await requireAdmin()
  // QF-4c (D525): the qualifications as the admin Subjects list holds them (hidden ones marked), then EthioTax's own two.
  // LE-1 (D566): say so when the built-in list stands in for the table.
  const { subjects, fromTable } = await readSubjectsWithSource()
  const qualifications = [
    ...subjects.filter(s => s.kind === "exam-body").map(s => (s.shown ? s.name : `${s.name} (hidden)`)),
    "ETICPA CPA",
    "ETICPA ATQ",
  ].join(", ")
  const envVars = [
    { name: "NEXT_PUBLIC_SUPABASE_URL", required: true, description: "Supabase project URL" },
    { name: "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", required: true, description: "Supabase anon key" },
    { name: "SUPABASE_SECRET_KEY", required: true, description: "Supabase service role key — server only" },
    { name: "RESEND_API_KEY", required: true, description: "Resend email API key" },
    { name: "ANTHROPIC_API_KEY", required: true, description: "Claude AI — Content Studio and social posts" },
    { name: "ADMIN_SECRET", required: true, description: "Admin console password" },
    { name: "ADMIN_SESSION_SECRET", required: true, description: "Admin session signing key" },
    { name: "NEXT_PUBLIC_SITE_URL", required: true, description: "Public site URL" },
    { name: "NEXT_PUBLIC_GTM_ID", required: false, description: "Google Tag Manager ID" },
    { name: "NEXT_PUBLIC_ADSENSE_ID", required: false, description: "AdSense verification ID" },
    { name: "ADZUNA_APP_ID", required: true, description: "Adzuna API application ID" },
    { name: "ADZUNA_APP_KEY", required: true, description: "Adzuna API application key" },
    { name: "CRON_SECRET", required: true, description: "Gates all cron and ingest endpoints — server only" },
    { name: "LEMONSQUEEZY_API_KEY", required: false, description: "Required after Lemon Squeezy store approval" },
    { name: "LEMONSQUEEZY_STORE_ID", required: false, description: "Required after Lemon Squeezy store approval" },
    { name: "LEMONSQUEEZY_WEBHOOK_SECRET", required: false, description: "Lemon Squeezy webhook signing secret" },
    { name: "SENTRY_AUTH_TOKEN", required: false, description: "Sentry error tracking token" },
  ]

  const checklist: { label: string; done: boolean; manual?: boolean }[] = [
    { label: "Admin panel built", done: true },
    { label: "ADMIN_SECRET set", done: !!process.env.ADMIN_SECRET },
    { label: "ANTHROPIC_API_KEY set", done: !!process.env.ANTHROPIC_API_KEY },
    { label: "GTM ID configured", done: !!process.env.NEXT_PUBLIC_GTM_ID },
    { label: "AdSense ID configured", done: !!process.env.NEXT_PUBLIC_ADSENSE_ID },
    { label: "Supabase Pro upgrade", done: false, manual: true },
    { label: "Vercel Pro upgrade", done: false, manual: true },
    { label: "Rate limiting on AI routes", done: false, manual: true },
    { label: "CSP headers configured", done: false, manual: true },
    { label: "Contact form tested end-to-end", done: false, manual: true },
    { label: "Subscribe form tested end-to-end", done: false, manual: true },
    { label: "WordPress content migration", done: false, manual: true },
    { label: "EthioTax: HMRC AML registration", done: false, manual: true },
    { label: "EthioTax: ICO GDPR registration", done: false, manual: true },
    { label: "EthioTax: Terms of Service (UK solicitor)", done: false, manual: true },
    { label: "EthioTax: First real client testimonial", done: false, manual: true },
    { label: "EthioTax: GSC sitemap submitted", done: false, manual: true },
    { label: "Adzuna Publisher Programme applied (for CPC revenue)", done: false, manual: true },
    { label: "Lemon Squeezy store approved", done: false, manual: true },
    { label: "Lemon Squeezy 5 env vars set in Vercel", done: false, manual: true },
    { label: "Sentry SENTRY_AUTH_TOKEN configured", done: !!process.env.SENTRY_AUTH_TOKEN },
    { label: "UptimeRobot keepalive active on /api/health (every 5 min)", done: false, manual: true },
    { label: "Domain transfer to Cloudflare (before November expiry)", done: false, manual: true },
    { label: "LinkedIn Company Page live", done: false, manual: true },
  ]

  const completedCount = checklist.filter((i) => i.done).length

  return (
    <div>
      <div style={{ marginBottom: "32px" }}>
        <h1 style={{ fontSize: "28px", fontWeight: "700", color: "#ffffff", margin: "0 0 8px 0" }}>Settings</h1>
        <p style={{ fontSize: "14px", color: "#94a3b8", margin: 0 }}>Environment status, pre-launch checklist, and platform configuration</p>
      </div>

      {/* Pre-launch Checklist */}
      <div style={{ backgroundColor: "#0d1424", border: "1px solid #1a2238", borderRadius: "12px", marginBottom: "32px", overflow: "hidden" }}>
        <div style={{ padding: "20px 24px", borderBottom: "1px solid #1a2238", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <CheckCircle size={18} style={{ color: "#10b981" }} />
            <h2 style={{ fontSize: "16px", fontWeight: "600", color: "#ffffff", margin: 0 }}>Pre-Launch Checklist</h2>
          </div>
          <span style={{ fontSize: "14px", color: "#94a3b8" }}>{completedCount} / {checklist.length} complete</span>
        </div>
        <div style={{ padding: "24px", display: "flex", flexDirection: "column", gap: "12px" }}>
          {checklist.map((item) => (
            <div key={item.label} style={{ display: "flex", alignItems: "center", gap: "12px" }}>
              {item.done
                ? <CheckCircle size={16} style={{ color: "#10b981" }} />
                : item.manual
                  ? <HelpCircle size={16} style={{ color: "#f59e0b" }} />
                  : <Circle size={16} style={{ color: "#7c8aa5" }} />}
              <span style={{ fontSize: "14px", color: item.done ? "#10b981" : item.manual ? "#f59e0b" : "#94a3b8" }}>
                {item.label}
                {item.manual && !item.done && (
                  <span style={{ marginLeft: "8px", fontSize: "12px", color: "#94a3b8" }}>(Verify manually)</span>
                )}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Environment Variables */}
      <div style={{ backgroundColor: "#0d1424", border: "1px solid #1a2238", borderRadius: "12px", overflow: "hidden" }}>
        <div style={{ padding: "20px 24px", borderBottom: "1px solid #1a2238", display: "flex", alignItems: "center", gap: "12px" }}>
          <Server size={18} style={{ color: "#60a5fa" }} />
          <h2 style={{ fontSize: "16px", fontWeight: "600", color: "#ffffff", margin: 0 }}>Environment Variables</h2>
        </div>
        <div style={{ overflowX: "auto" }}>
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Environment"><table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr>
                <th style={{ padding: "12px 16px", textAlign: "left", fontSize: "12px", fontWeight: "600", color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.05em", borderBottom: "1px solid #1a2238" }}>Variable</th>
                <th style={{ padding: "12px 16px", textAlign: "left", fontSize: "12px", fontWeight: "600", color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.05em", borderBottom: "1px solid #1a2238" }}>Status</th>
                <th style={{ padding: "12px 16px", textAlign: "left", fontSize: "12px", fontWeight: "600", color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.05em", borderBottom: "1px solid #1a2238" }}>Description</th>
              </tr>
            </thead>
            <tbody>
              {envVars.map((env) => {
                const isSet = !!process.env[env.name]
                return (
                  <tr key={env.name}>
                    <td style={{ padding: "14px 16px", fontSize: "13px", color: "#ffffff", fontFamily: "monospace", borderBottom: "1px solid #1a2238" }}>{env.name}</td>
                    <td style={{ padding: "14px 16px", borderBottom: "1px solid #1a2238" }}>
                      <span style={{
                        backgroundColor: isSet ? "#10b98120" : env.required ? "#ef444420" : "#f59e0b20",
                        color: isSet ? "#10b981" : env.required ? "#f87171" : "#f59e0b",
                        padding: "2px 8px",
                        borderRadius: "4px",
                        fontSize: "12px",
                        fontWeight: "600"
                      }}>
                        {isSet ? "SET" : env.required ? "MISSING" : "OPTIONAL"}
                      </span>
                    </td>
                    <td style={{ padding: "14px 16px", fontSize: "13px", color: "#94a3b8", borderBottom: "1px solid #1a2238" }}>{env.description}</td>
                  </tr>
                )
              })}
            </tbody>
          </table></div>
        </div>
      </div>

      {/* Platform Info */}
      <div style={{ backgroundColor: "#0d1424", border: "1px solid #1a2238", borderRadius: "12px", padding: "24px", marginTop: "32px" }}>
        <h2 style={{ fontSize: "16px", fontWeight: "600", color: "#ffffff", margin: "0 0 16px 0" }}>Platform Configuration</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "16px" }}>
          {[
            { label: "Framework", value: `Next.js ${nextVersion}` },
            { label: "CMS", value: "Supabase" },
            { label: "Database", value: "Supabase" },
            { label: "Email", value: "Resend" },
            { label: "Deployment", value: "Vercel" },
            { label: "Qualifications", value: qualifications, note: fromTable ? "" : SUBJECTS_WORDING.listFallbackNote },
            { label: "Repository", value: "AccountingBody-Platfrom" },
          ].map((item) => (
            <div key={item.label}>
              <div style={{ fontSize: "11px", color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "4px" }}>{item.label}</div>
              <div style={{ fontSize: "14px", color: "#ffffff", fontWeight: "500" }}>{item.value}</div>
              {"note" in item && item.note ? <div role="status" style={{ fontSize: "12px", color: "#fbbf24", marginTop: "4px" }}>{item.note}</div> : null}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
