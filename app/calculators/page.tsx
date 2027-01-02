'use client'
import CalcCard from '@/components/CalcCard'
import { useIsEthioTaxView } from '@/components/EthioTaxViewContext'
import { brandText } from '@/lib/et-wording'
import { CALC_INTRO, calculatorsFor } from '@/lib/calculators'

export default function CalculatorsPage() {
  const isEthioTax = useIsEthioTaxView()
  const sections = calculatorsFor(isEthioTax)
  return (
    <div style={{ background: '#F8F7F4', minHeight: '100vh' }}>
      <section style={{ background: 'var(--brand-surface, #0C1A3D)', padding: '72px 0 56px' }}>
        <div style={{ maxWidth: 1200, margin: '0 auto', padding: '0 24px' }}>
          <span style={{ color: 'var(--brand-gold-text, #C9982A)', fontSize: 11, fontWeight: 900, letterSpacing: '0.15em', textTransform: 'uppercase' }}>Free Tools</span>
          <h1 style={{ fontFamily: 'DM Serif Display, serif', fontSize: 'clamp(2rem, 4vw, 3rem)', color: '#fff', margin: '12px 0 16px', lineHeight: 1.1 }}>Accounting Calculators</h1>
          <p style={{ color: 'var(--brand-muted-text, rgba(255,255,255,0.55))', fontSize: 17, maxWidth: 600, lineHeight: 1.7, margin: 0 }}>{brandText(isEthioTax, CALC_INTRO)}</p>
        </div>
      </section>

      {sections.map(s => (
        <Section key={s.title} title={s.title} color={s.color}>
          {s.calculators.map(c => <CalcCard key={c.title} title={c.title} tag={c.tag} description={c.description} fields={c.fields} calculate={c.calculate} />)}
        </Section>
      ))}

      <div style={{ maxWidth: 1200, margin: '0 auto', padding: '48px 24px' }}>
        <p style={{ fontSize: 12, color: '#475569', textAlign: 'center', lineHeight: 1.7 }}>
          {brandText(isEthioTax, 'These calculators use standard accounting formulas and are suitable for professional accounting exam preparation. For professional decisions always consult a qualified accountant.')}
        </p>
      </div>
    </div>
  )
}

function Section({ title, color, children }: { title: string; color: string; children: React.ReactNode }) {
  return (
    <section style={{ maxWidth: 1200, margin: '0 auto', padding: '48px 24px 0' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24 }}>
        <div className="brand-accent-bar" style={{ width: 4, height: 28, borderRadius: 4, background: color }} />
        <h2 style={{ fontFamily: 'DM Serif Display, serif', fontSize: '1.5rem', color: 'var(--brand-ink, #0C1A3D)', margin: 0 }}>{title}</h2>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 20 }}>
        {children}
      </div>
    </section>
  )
}
