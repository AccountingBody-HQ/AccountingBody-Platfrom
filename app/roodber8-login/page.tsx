'use client'
import { useState } from "react"
import { useRouter } from "next/navigation"
import OwnFrame from "@/components/layout/OwnFrame"

export default function AdminLoginPage() {
  const [password, setPassword] = useState("")
  const [totpCode, setTotpCode] = useState("")
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)
  const router = useRouter()

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError("")

    // FR1: with no answer (the line is cut) the page says so and the button can be pressed again.
    const res = await fetch("/api/roodber8-auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password, totpCode }),
    }).catch(() => null)

    if (res?.ok) {
      router.push("/roodber8")
    } else {
      const data = await res?.json().catch(() => null)
      setError(!res ? "No answer came. Check your connection and try again." : typeof data?.error === "string" ? data.error : "Access denied.")
      setLoading(false)
    }
  }

  return (
    <div style={{ minHeight: "100vh", backgroundColor: "#080d1a", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "DM Sans, sans-serif" }}>
      <div style={{ backgroundColor: "#0d1424", border: "1px solid #1a2238", borderRadius: "12px", padding: "clamp(24px, 8vw, 48px)", width: "100%", maxWidth: "400px" }}>
        <div style={{ marginBottom: "32px", textAlign: "center" }}>
          <p style={{ fontSize: "24px", fontWeight: "700", color: "#ffffff", marginBottom: "8px" }}>Accounting Body</p>
          <h1 style={{ fontSize: "14px", fontWeight: "400", fontFamily: "inherit", letterSpacing: "normal", color: "#94a3b8" }}>Admin Console</h1>
        </div>
        <OwnFrame />
        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: "16px" }}>
            <label htmlFor="team-password" style={{ display: "block", fontSize: "13px", color: "#94a3b8", marginBottom: "8px" }}>
              Admin Password
            </label>
            <input
              id="team-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              style={{ width: "100%", backgroundColor: "#111827", border: "1px solid #1a2238", borderRadius: "8px", padding: "12px", color: "#ffffff", fontSize: "14px", boxSizing: "border-box" }}
              placeholder="Enter admin password"
            />
          </div>
          <div style={{ marginBottom: "16px" }}>
            <label htmlFor="team-code" style={{ display: "block", fontSize: "13px", color: "#94a3b8", marginBottom: "8px" }}>
              Verification Code
            </label>
            <input
              id="team-code"
              type="text"
              value={totpCode}
              onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              required
              maxLength={6}
              inputMode="numeric"
              autoComplete="one-time-code"
              style={{ width: "100%", backgroundColor: "#111827", border: "1px solid #1a2238", borderRadius: "8px", padding: "12px", color: "#ffffff", fontSize: "14px", boxSizing: "border-box", letterSpacing: "0.3em", textAlign: "center" }}
              placeholder="000000"
            />
          </div>
          {error && (
            <div role="alert" style={{ backgroundColor: "#ef444420", border: "1px solid #ef4444", borderRadius: "8px", padding: "12px", marginBottom: "16px", fontSize: "13px", color: "#f87171" }}>
              {error}
            </div>
          )}
          <button
            type="submit"
            disabled={loading}
            style={{ width: "100%", backgroundColor: "#2563eb", color: "#ffffff", border: "none", borderRadius: "8px", padding: "12px", fontSize: "14px", fontWeight: "600", cursor: loading ? "not-allowed" : "pointer", opacity: loading ? 0.7 : 1 }}
          >
            {loading ? "Verifying..." : "Access Admin Console"}
          </button>
        </form>
      </div>
    </div>
  )
}
