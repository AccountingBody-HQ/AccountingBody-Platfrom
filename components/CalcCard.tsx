'use client'
import { useId, useState } from 'react'
import type { CalcField, CalcResult } from '@/lib/calculators'

type Field = CalcField
type Result = CalcResult
interface CalcCardProps {
  title: string
  tag: string
  description: string
  fields: readonly Field[]
  calculate: (values: Record<string, string>) => Result[] | null
}

export default function CalcCard({ title, tag, description, fields, calculate }: CalcCardProps) {
  const [values, setValues] = useState<Record<string, string>>({})
  const [results, setResults] = useState<Result[] | null>(null)
  const uid = useId()

  const handleChange = (id: string, val: string) => {
    const next = { ...values, [id]: val }
    setValues(next)
    setResults(calculate(next))
  }

  const reset = () => { setValues({}); setResults(null) }

  return (
    <div style={{ background: '#fff', borderRadius: 20, border: '1px solid #E2E8F0', overflow: 'hidden', boxShadow: '0 2px 12px rgba(0,0,0,0.06)', display: 'flex', flexDirection: 'column' }}>
      <div style={{ height: 4, background: 'linear-gradient(to right, #C9982A, rgba(212,160,23,0.3))' }} />
      <div style={{ padding: 24 }}>
        <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.12em', textTransform: 'uppercase', color: '#88671c', background: 'rgba(212,160,23,0.1)', border: '1px solid rgba(212,160,23,0.25)', borderRadius: 20, padding: '3px 10px' }}>{tag}</span>
        <h3 style={{ fontFamily: 'DM Serif Display, serif', fontSize: '1.25rem', color: 'var(--brand-ink, #0C1A3D)', margin: '12px 0 6px', lineHeight: 1.2 }}>{title}</h3>
        <p style={{ fontSize: 13, color: '#64748B', lineHeight: 1.6, marginBottom: 20 }}>{description}</p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 20 }}>
          {fields.map(f => (
            <div key={f.id}>
              <label htmlFor={`${uid}${f.id}`} style={{ fontSize: 11, fontWeight: 700, color: '#475569', display: 'block', marginBottom: 4 }}>{f.label}</label>
              <input
                id={`${uid}${f.id}`}
                type="number"
                step="any"
                value={values[f.id] ?? ''}
                onChange={e => handleChange(f.id, e.target.value)}
                placeholder={f.placeholder}
                style={{ width: '100%', padding: '10px 14px', borderRadius: 10, border: '1.5px solid #E2E8F0', fontSize: 14, color: 'var(--brand-ink, #0C1A3D)', background: '#F8F7F4', boxSizing: 'border-box' }}
              />
            </div>
          ))}
        </div>
        <div role="status" aria-live="polite">
        {results && results.length > 0 && (
          <div style={{ background: 'var(--brand-surface, #0C1A3D)', borderRadius: 12, padding: 16, marginBottom: 12 }}>
            {results.map((r, i) => (
              <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, paddingTop: i > 0 ? 8 : 0, borderTop: i > 0 ? '1px solid rgba(255,255,255,0.07)' : 'none', marginTop: i > 0 ? 8 : 0 }}>
                <span style={{ fontSize: 12, color: 'var(--brand-muted-text, rgba(255,255,255,0.5))' }}>{r.label}</span>
                <span style={{ fontSize: 15, fontWeight: 800, color: 'var(--brand-gold-text, #C9982A)', textAlign: 'right', overflowWrap: 'anywhere' }}>{r.value}</span>
              </div>
            ))}
          </div>
        )}
        </div>
        {Object.keys(values).length > 0 && (
          <button type="button" onClick={reset} style={{ fontSize: 11, fontWeight: 700, color: '#475569', background: 'none', border: 'none', cursor: 'pointer', padding: '8px 0', minHeight: 32 }}>Clear<span className="sr-only">: {title}</span></button>
        )}
      </div>
    </div>
  )
}
