// app/contact/page.tsx
import type { Metadata } from 'next'
import ContactForm from './ContactForm'
import { ownerCanonical } from '@/lib/canonical'
import { getRequestBrand } from '@/lib/brand-server'

export async function generateMetadata(): Promise<Metadata> {
  const { name } = await getRequestBrand()
  return {
    title: `Contact ${name} — Get in Touch`,
    description:
      `Have a question about studying, jobs or getting help from a professional? Get in touch with the ${name} team — we aim to reply within 2 business days.`,
    ...ownerCanonical('accountingbody', '/contact'),
  }
}

const faqsFor = (name: string) => [
  {
    q: `Is ${name} really free?`,
    a: 'Study is free, with no sign-up: study notes, the dictionary, practice questions and mock exams. An introduction to an independent professional is free, and the professional agrees their fees with you. Our own services — payroll, Employer of Record and company set-up — are quoted to you before any work starts.',
  },
  {
    q: 'How quickly do you reply to messages?',
    a: 'We aim to reply to all messages within 2 business days. Requests for help and technical issues are answered first.',
  },
  {
    q: `How do I ask ${name} for help?`,
    a: 'Use the Get Help section. For accounting, tax, audit and advisory work we introduce you to an independent professional, and your agreement is with them. Payroll, Employer of Record and company set-up are delivered by us, under a signed agreement.',
  },
  {
    q: 'Can I contribute articles or study notes?',
    a: 'Yes — if you are a qualified accountant and want to contribute, select "Content Partnership" as the subject.',
  },
  {
    q: 'I found an error in your content. How do I report it?',
    a: 'Please use the contact form and select "Content Error". We take accuracy very seriously and aim to correct errors promptly.',
  },
  {
    q: 'Do you offer institutional or group licences?',
    a: 'Study on the site is free for everyone, so no licence is needed. Training providers, universities and employers who would like to work with us: select "Enterprise Enquiry" in the form.',
  },
]

export default async function ContactPage() {
  const { name, isEthioTax } = await getRequestBrand()
  const faqs = faqsFor(name)
  return (
    <>
      {/* HERO */}
      <section className="relative overflow-hidden bg-navy-950 py-20 md:py-28">
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[120%] h-[80%] opacity-25"
            style={{ background: 'radial-gradient(ellipse at center top, var(--hero-glow, #3a4f9a) 0%, transparent 70%)' }} />
          <div className="absolute inset-0 opacity-[0.03]"
            style={{
              backgroundImage: `linear-gradient(rgba(255,255,255,0.5) 1px, transparent 1px),
                                linear-gradient(90deg, rgba(255,255,255,0.5) 1px, transparent 1px)`,
              backgroundSize: '60px 60px',
            }} />
        </div>
        <div className="container-site relative z-10">
          <div className="max-w-2xl">
            <span className="eyebrow text-gold-400 mb-5 block">Get in Touch</span>
            <h1 className="font-display text-white mb-5 leading-tight">{`Contact ${name}`}</h1>
            <p className="text-white/65 text-xl leading-relaxed">
              Questions about our study platform, getting help from a professional, content partnerships, or technical issues — we read every message and aim to reply within 2 business days.
            </p>
          </div>
        </div>
      </section>

      {/* FORM + SIDEBAR */}
      <section className="section bg-slate-50">
        <div className="container-site">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-12">
            <div className="lg:col-span-2">
              <ContactForm isEthioTax={isEthioTax} />
            </div>
            <div className="space-y-6">
              <div className="bg-white rounded-xl border border-slate-200 p-6">
                <h3 className="font-display text-base text-navy-950 mb-4">Contact details</h3>
                <div className="space-y-4">
                  {[
                    
                    { label: 'Our aim to reply', value: 'Within 2 business days' },
                    { label: 'Coverage',       value: 'Global' },
                  ].map(item => (
                    <div key={item.label}>
                      <span className="text-xs text-slate-400 block">{item.label}</span>
                      <span className="text-sm font-medium text-navy-950">{item.value}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="bg-navy-950 rounded-xl p-6 relative overflow-hidden">
                <div className="absolute inset-0 opacity-10 pointer-events-none"
                  style={{ background: 'radial-gradient(circle at 80% 20%, #C9982A 0%, transparent 60%)' }} />
                <div className="relative z-10">
                  <p className="text-gold-400 text-xs font-semibold uppercase tracking-widest mb-3">Stay Ahead</p>
                  <h4 className="font-display text-white text-lg mb-2 leading-snug">Get free exam tips by email</h4>
                  <p className="text-white/60 text-sm leading-relaxed">
                    Weekly study tips written or reviewed by qualified accountants. Subscribe using the contact form — just tick the box.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="section bg-white">
        <div className="container-site">
          <div className="max-w-2xl mb-10">
            <span className="eyebrow mb-3 block">FAQ</span>
            <h2 className="section-title mb-4">Common questions</h2>
          </div>
          <div className="max-w-3xl space-y-4">
            {faqs.map(faq => (
              <div key={faq.q} className="bg-slate-50 rounded-xl border border-slate-200 p-6">
                <h3 className="font-semibold text-navy-950 mb-2 text-sm">{faq.q}</h3>
                <p className="text-slate-500 text-sm leading-relaxed">{faq.a}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  )
}
