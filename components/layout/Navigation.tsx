// components/layout/Navigation.tsx
// AccountingBody Design System — Main Navigation
// Five sections: Get Help | Study | Practice Questions | Hire Talent | Firms & Freelancers
// Sticky, responsive, with mega-menu dropdowns and mobile drawer

'use client'

import React, { useState, useEffect, useLayoutEffect, useRef } from 'react'
import Link from '@/components/QuietLink'
import { usePathname, useRouter } from 'next/navigation'
import { LanguageSwitcher, MobileLangSwitcher } from './LanguageSwitcher'
import { JOBS_NAV, ET_JOBS_NAV } from './nav-data'
import { countryGroups } from '@/lib/countries'
import { nextOpenSection, shouldCloseOnFocusOut } from '@/lib/nav-disclosure'
import { useDialogFocus } from '@/lib/use-dialog-focus'
import { brandName } from '@/lib/brand'
import { menuPlacement } from '@/lib/menu-placement'
import { BUILT_IN_EXAM_BODIES, brandQualifications, qualificationFeature, qualificationMenuLinks } from '@/lib/qualification-links'

// ── Types ─────────────────────────────────────────────────────────────────────

interface NavLink {
  label:        string
  href:         string
  badge?:       string
  description?: string
  external?:    boolean
  noTranslate?: boolean
  noPrefetch?:  boolean // a link that redirects off the site (e.g. /wa): no background prefetch
}

interface NavSection {
  id:        string
  label:     string
  href?:     string
  external?: boolean
  badge?:    string
  featured?:  NavLink
  /** compact (STEP 1, D683): a list of plain labels, set closer together (Study › By Subject). */
  /** stack (SC-3): shown under the group before it, in the same column (Study › Scholarships under Free Tools). */
  groups?:    { title: string; links: NavLink[]; compact?: boolean; stack?: boolean }[]
  etGroups?:  { title: string; links: NavLink[] }[]
  cta?:       { label: string; href: string; description: string }
  etCta?:     { label: string; href: string; description: string }
}

// ── Nav data ──────────────────────────────────────────────────────────────────

const navSections: NavSection[] = [
  {
    id:        'jobs',
    label:     'Jobs',
    href:      '/jobs',
    groups:    JOBS_NAV.groups,
    cta:       JOBS_NAV.cta,
    etGroups:  ET_JOBS_NAV.groups,
    etCta:     ET_JOBS_NAV.cta,
  },

  {
    id:    'practice',
    label: 'Practice Questions',
    href:  '/practice-questions',
    groups: [
      {
        title: 'Practise',
        links: [
          { label: 'All Question Sets', href: '/practice-questions',                            description: 'Exam-standard sets by subject — a fresh random set every session' },
          { label: 'Mock Examinations', href: '/study/mock-exams',                              description: 'Full timed mock exams' },
        ],
      },
      {
        title: 'By Difficulty',
        links: [
          { label: 'Intermediate',      href: '/practice-questions?difficulty=intermediate' },
          { label: 'Advanced',          href: '/practice-questions?difficulty=advanced' },
        ],
      },
    ],
    cta: {
      label:       'Start Practising Free →',
      href:        '/practice-questions',
      description: 'No account required',
    },
  },

  {
    id:    'study',
    label: 'Study',
    href:  '/study',
    groups: [
      {
        title: 'By Qualification',
        // QF-4a part 2 (D525): the admin list's links come from NavigationWrapper;
        // without them, the built-in list (same rules).
        links: qualificationMenuLinks(false, brandQualifications(false, BUILT_IN_EXAM_BODIES)),
      },
      {
        title: 'By Subject',
        compact: true,
        links: [
          { label: 'Financial Accounting',   href: '/study/financial-accounting' },
          { label: 'Financial Management',   href: '/study/financial-management' },
          { label: 'Management Accounting',  href: '/study/management-accounting' },
          { label: 'Financial Market',       href: '/study/financial-market' },
          { label: 'Business Management',    href: '/study/business-management' },
          { label: 'Audit and Assurance',    href: '/study/audit-assurance' },
          { label: 'Tax',                    href: '/study/taxation' },
          { label: 'Economics',              href: '/study/economics' },
          { label: 'Mock Exams',             href: '/study/mock-exams' },
        ],
      },
      {
        title: 'Free Courses',
        links: [
          { label: 'All Courses',             href: '/free-courses',               badge: 'New', description: 'All structured learning paths' },
          { label: 'Beginner Courses',         href: '/free-courses?level=beginner',          description: 'Start from the foundations' },
          { label: 'Intermediate Courses',     href: '/free-courses?level=intermediate',      description: 'Build on your knowledge' },
          { label: 'Advanced Courses',         href: '/free-courses?level=advanced',          description: 'Master complex topics' },
          { label: 'Professional Courses',     href: '/free-courses?level=professional',      description: 'Expert-level content' },
        ],
      },
      {
        title: 'Free Tools',
        links: [
          { label: 'Accounting Calculators', href: '/calculators', badge: 'New', description: 'Free calculators for students' },
          { label: 'Dictionary',             href: '/dictionary',                description: 'Every study note, A to Z and by subject' },
        ],
      },
    ],
    featured: qualificationFeature(brandQualifications(false, BUILT_IN_EXAM_BODIES)) ?? undefined,
    // STEP 1 (D678, D683): the footer line every other dropdown has; no address or label changed.
    cta: {
      label:       'Browse All Study Notes →',
      href:        '/study',
      description: 'Free study notes for every qualification and subject, with no sign-up',
    },
  },

  {
    id:    'firms',
    label: 'Firms & Freelancers',
    href:  '/firms-freelancers',
    groups: [
      {
        title: 'Join Our Network',
        links: [
          { label: 'Apply to Join',      href: '/firms-freelancers/join',  description: 'Apply to join our network of independent professionals' },
          { label: 'How It Works',       href: '/firms-freelancers',       description: 'How we introduce customers to members' },
          { label: 'Explore Freelancing', href: '/freelancing-pathways',    description: 'New to freelancing? Discover how to build your own practice' },
          // CN-1 (D673): the Contributor Network (Accounting Body only: removed on EthioTax below).
          { label: 'Contributor Network', href: '/contributors',            description: 'Students and experts: research and write with us' },
        ],
      },
      {
        title: 'Need Accounting Help?',
        links: [
          { label: 'Ask for an Introduction', href: '/get-help', description: 'Tell us what you need — a free introduction to an independent professional' },
          // W4-1 (D656): the Country Guide here too (Accounting Body only: removed on EthioTax below).
          { label: 'Country Guide',            href: '/countries', description: 'Jobs, payroll and professional help, country by country' },
        ],
      },
    ],
    cta: {
      label:       'Apply to Join Our Network →',
      href:        '/firms-freelancers/join',
      description: 'Free to join — we review every application',
    },
  },

  {
    id:    'global-payroll',
    label: 'Global Payroll',
    href:  '/global-payroll',
    groups: [
      {
        title: 'Entity & Setup',
        links: [
          { label: 'Entity Setup & Registration', href: '/global-payroll/entity-setup',            description: 'Set up and register a company' },
          { label: 'Payroll Set-up Support',            href: '/global-payroll/payroll-advisory',        description: 'Practical help setting up payroll' },
          // W4-1 (D656): the Country Guide here too (this section is Accounting Body only).
          { label: 'Country Guide',               href: '/countries',                              description: 'Hiring, payroll and set-up, country by country' },
        ],
      },
      {
        title: 'Payroll Services',
        links: [
          { label: 'Global Payroll Management',       href: '/global-payroll/global-payroll-management', description: 'Payroll run by us, in-country' },
          { label: 'Multi-Country Payroll',           href: '/global-payroll/multi-country-payroll',     description: 'One agreement, more than one country' },
          { label: 'Payroll Compliance & Reporting',  href: '/global-payroll/payroll-compliance',        description: 'The filings of the payroll we run' },
          { label: 'Employer of Record (EOR)',href: '/global-payroll/eor-support',               description: 'Hire without setting up a company' },
        ],
      },
    ],
    cta: {
      label:       'Submit a Global Payroll Brief →',
      href:        '/global-payroll',
      description: 'In-country, through our own entity',
    },
  },

  // W4-1 (D650, D651): the country guides + all guides. Accounting Body only:
  // dropped on EthioTax below, like Global Payroll (D652).
  {
    id:    'countries',
    label: 'Country Guide',
    href:  '/countries',
    groups: [
      // CG3: twelve countries stand in two columns, each country in one of them.
      ...countryGroups().map(g => ({ title: g.title, links: g.countries.map(c => ({ label: c.name, href: `/countries/${c.slug}`, description: 'Jobs, payroll, services and key facts' })) })),
    ],
    cta: {
      label:       'All Country Guides →',
      href:        '/countries',
      description: 'Jobs, payroll and professional help, country by country',
    },
  },

  {
    id:    'get-help',
    label: 'Get Help',
    href:  '/get-help',
    groups: [
      {
        title: 'Find a Professional',
        links: [
          { label: 'Tax Advice',         href: '/get-help/tax-advice', description: 'An introduction to an independent tax adviser' },
          { label: 'Bookkeeping',        href: '/get-help/bookkeeping', description: 'An introduction to an independent bookkeeper' },
          { label: 'Financial Planning', href: '/get-help/financial-planning', description: 'An introduction to an accountant for forecasts and cash flow' },
          { label: 'Audit',              href: '/get-help/audit', description: 'An introduction to an independent audit firm' },
          { label: 'Business Advisory',  href: '/get-help/business-advisory', description: 'An introduction to an independent business adviser' },
        ],
      },
      {
        title: 'More Introductions',
        links: [
          { label: 'VAT',                href: '/get-help/vat', description: 'An introduction to a tax adviser for VAT' },
          { label: 'Self Assessment',    href: '/get-help/self-assessment', description: 'An introduction to a tax adviser for your tax return' },
        ],
      },
      {
        title: 'Our Own Services',
        stack: true,
        links: [
          { label: 'Payroll',            href: '/get-help/payroll', description: 'Run by us, in-country' },
          { label: 'Company Formation',  href: '/get-help/company-formation', description: 'Company set-up by us, in-country' },
        ],
      },
    ],
    cta: {
      label:       'Find a Professional →',
      href:        '/get-help',
      description: 'A free introduction to an independent professional',
    },
  },
]

// ── Sub-components ────────────────────────────────────────────────────────────

function ExternalIcon() {
  return (
    <svg className="w-3 h-3 inline-block ml-1 opacity-60" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeWidth="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
    </svg>
  )
}

function ChevronDown({ open }: { open: boolean }) {
  return (
    <svg
      className={`w-3.5 h-3.5 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
      fill="none" stroke="currentColor" viewBox="0 0 24 24"
    >
      <path strokeLinecap="round" strokeWidth="2.5" d="M19 9l-7 7-7-7" />
    </svg>
  )
}

// ── Mega-menu dropdown ────────────────────────────────────────────────────────
// W1-2: the panel's left edge used to sit at the middle of its button (the
// slide-down animation's transform overrode the centring class), so the
// right-hand menus ran off the screen on 1280–1440px laptops. When the panel
// opens it is now centred under its button and kept 16px inside the window;
// the pointer arrow still points at the button. Measured with margin-left,
// which the animation does not touch.
const MENU_EDGE_GAP = 16

/** The desktop panel's cells: a group marked `stack` joins the cell of the group before it. */
function menuCells<G extends { stack?: boolean }>(groups: G[]): G[][] {
  const cells: G[][] = []
  for (const g of groups) {
    if (g.stack && cells.length > 0) cells[cells.length - 1].push(g)
    else cells.push([g])
  }
  return cells
}

function MegaMenu({ section, onClose, open }: { section: NavSection; onClose: () => void; open: boolean }) {
  const hasFeatured = Boolean(section.featured)
  const colCount    = menuCells(section.groups ?? []).length
  const panelRef    = useRef<HTMLDivElement>(null)
  const marginRef   = useRef(0)
  const [place, setPlace] = useState({ margin: 0, arrow: 0 })

  useLayoutEffect(() => {
    if (!open) return
    const fit = () => {
      const el = panelRef.current
      if (!el) return
      const box   = el.getBoundingClientRect()
      const next  = menuPlacement(box.left - marginRef.current, box.width, document.documentElement.clientWidth, MENU_EDGE_GAP)
      marginRef.current = next.margin
      setPlace(next)
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [open])

  return (
    <div
      ref={panelRef}
      className="absolute top-full left-1/2 mt-1 animate-slide-down"
      style={{ minWidth: hasFeatured ? (colCount >= 4 ? '760px' : '680px') : colCount >= 2 ? '560px' : '280px', marginLeft: place.margin }}
    >
      {/* Pointer arrow */}
      <div className="w-full flex justify-center -mb-1" style={{ transform: `translateX(${place.arrow}px)` }}>
        <div className="w-3 h-3 rotate-45 bg-white border-l border-t border-slate-200 relative z-10" />
      </div>

      <div className="bg-white rounded-xl shadow-xl border border-slate-200 overflow-hidden">
        <div className="flex">
          {/* Featured panel */}
          {section.featured && (
            <div className="w-56 bg-gradient-navy p-5 flex flex-col justify-between shrink-0">
              <div>
                <p className="text-xs font-semibold text-gold-400 uppercase tracking-widest mb-2">Featured</p>
                <p className="font-display text-white text-lg leading-snug mb-2">{section.featured.label}</p>
                <p className="text-xs text-white/60 leading-relaxed">{section.featured.description}</p>
              </div>
              <Link
                href={section.featured.href}
                onClick={onClose}
                className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-gold-400 hover:text-gold-300 transition-colors"
              >
                Explore
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" />
                </svg>
              </Link>
            </div>
          )}

          {/* Link groups */}
          <div className="flex-1 p-5">
            <div className={`grid gap-6 ${colCount >= 2 ? 'grid-cols-2' : 'grid-cols-1'}`}>
              {menuCells(section.groups ?? []).map(cell => (
                <div key={cell[0].title} className="space-y-5">
                {cell.map(group => (
                <div key={group.title}>
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-widest mb-3">
                    {group.title}
                  </p>
                  <ul className={group.compact ? '' : 'space-y-0.5'}>
                    {group.links.map(link => (
                      <li key={link.href}>
                        <Link
                          href={link.href}
                          {...(link.noPrefetch ? { prefetch: false } : {})}
                          target={link.external ? '_blank' : undefined}
                          rel={link.external ? 'noopener noreferrer' : undefined}
                          onClick={onClose}
                          className={`group/link flex items-start gap-2 px-2 ${group.compact ? 'py-1' : 'py-1.5'} rounded-lg hover:bg-slate-50 transition-colors duration-100`}
                        >
                          <span className="flex-1 min-w-0">
                            <span className="flex items-center gap-1.5">
                              <span className="text-sm font-medium text-navy-950 group-hover/link:text-navy-700" {...(link.noTranslate ? { translate: "no" } : {})}>
                                {link.label}
                              </span>
                              {link.badge && (
                                <span className="text-xs font-semibold px-1.5 py-0.5 rounded-full bg-teal-50 text-teal-700 border border-teal-200">
                                  {link.badge}
                                </span>
                              )}
                              {link.external && <ExternalIcon />}
                            </span>
                            {link.description && (
                              <span className="text-xs text-slate-500 mt-0.5 block leading-tight">
                                {link.description}
                              </span>
                            )}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
                ))}
                </div>
              ))}
            </div>

            {/* CTA bar */}
            {section.cta && (
              <div className="mt-4 pt-4 border-t border-slate-100 flex items-center justify-between">
                <p className="text-xs text-slate-500">{section.cta.description}</p>
                <Link
                  href={section.cta.href}
                  onClick={onClose}
                  className="text-xs font-semibold text-navy-700 hover:text-gold-600 transition-colors whitespace-nowrap"
                >
                  {section.cta.label}
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

// ── Mobile nav ────────────────────────────────────────────────────────────────
function MobileMenu({ open, onClose, onSearch, sections, isEthioTax }: { open: boolean; onClose: () => void; onSearch: () => void; sections: NavSection[]; isEthioTax?: boolean }) {
  const [expandedSection, setExpandedSection] = useState<string | null>(null)
  const drawerRef = useRef<HTMLDivElement>(null)
  useDialogFocus(open, drawerRef, onClose)

  return (
    <>
      {/* Backdrop */}
      <div
        className={`fixed inset-0 bg-navy-950/50 backdrop-blur-sm z-40 transition-opacity duration-300 xl:hidden ${
          open ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Drawer */}
      <div
        className={`fixed top-0 right-0 h-full w-[88vw] max-w-sm bg-white z-50 flex flex-col
          transition-transform duration-300 ease-decelerate xl:hidden
          ${open ? 'translate-x-0 shadow-2xl' : 'translate-x-full'}
        `}
        role="dialog"
        aria-modal="true"
        aria-label="Mobile navigation"
        data-open={open ? 'true' : 'false'}
        ref={drawerRef}
        inert={!open}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <Link href="/" onClick={onClose}>
            <span className="font-display text-xl text-navy-950 whitespace-nowrap">{brandName(Boolean(isEthioTax))}</span>
          </Link>
          <button
            onClick={onClose}
            className="w-11 h-11 flex items-center justify-center rounded-lg hover:bg-slate-100 transition-colors"
            aria-label="Close menu"
          >
            <svg className="w-5 h-5 text-slate-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Language switcher — ET only, below header */}
        {isEthioTax && <MobileLangSwitcher />}

        {/* Nav items */}
        <nav className="overflow-y-auto py-2">
          {sections.map(section => {
            const isExpanded  = expandedSection === section.id
            const hasDropdown = Boolean(section.groups?.length)

            if (!hasDropdown && section.href) {
              return (
                <Link
                  key={section.id}
                  href={section.href}
                  target={section.external ? '_blank' : undefined}
                  rel={section.external ? 'noopener noreferrer' : undefined}
                  onClick={onClose}
                  className="flex items-center gap-2 w-full text-left px-5 py-3.5 text-sm font-medium text-navy-950 transition-colors hover:bg-slate-50"
                >
                  {section.label}
                  {section.external && <ExternalIcon />}
                </Link>
              )
            }

            return (
              <div key={section.id} className="border-b border-slate-100 last:border-none">
                <button
                  onClick={() => setExpandedSection(isExpanded ? null : section.id)}
                  className="flex items-center justify-between w-full px-5 py-3.5 text-sm font-medium text-navy-950 hover:bg-slate-50 transition-colors"
                  aria-expanded={isExpanded}
                >
                  {section.label}
                  <ChevronDown open={isExpanded} />
                </button>

                {isExpanded && (
                  <div className="bg-slate-50 border-t border-slate-100 py-2 animate-slide-down">
                    {section.href && (
                      <Link
                        href={section.href}
                        onClick={onClose}
                        className="flex items-center justify-between px-5 py-3 text-sm font-semibold text-navy-950 hover:bg-slate-100 transition-colors border-b border-slate-200 mb-2"
                      >
                        <span>{section.label}</span>
                        <svg className="w-3.5 h-3.5 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg>
                      </Link>
                    )}
                    {section.groups?.map(group => (
                      <div key={group.title} className="mb-3">
                        <p className="px-5 py-1.5 text-xs font-semibold text-slate-500 uppercase tracking-widest">
                          {group.title}
                        </p>
                        {group.links.map(link => {
                          const isPostAJob = link.href === '/jobs/post-a-job'
                          return (
                          <Link
                            key={link.href}
                            href={link.href}
                            {...(link.noPrefetch ? { prefetch: false } : {})}
                            target={link.external ? '_blank' : undefined}
                            rel={link.external ? 'noopener noreferrer' : undefined}
                            onClick={onClose}
                            className={[
                              'flex items-center gap-2 px-5 py-2 text-sm hover:bg-slate-100 transition-colors',
                              isPostAJob ? 'text-gold-600 hover:text-gold-700' : 'text-slate-700 hover:text-navy-950',
                            ].join(' ')}
                          >
                            {isPostAJob && <span aria-hidden="true" style={{ color: '#C9982A' }}>●</span>}
                            <span {...(link.noTranslate ? { translate: "no" } : {})}>{link.label}</span>
                            {link.badge && (
                              <span className="text-xs font-semibold px-1.5 py-0.5 rounded-full bg-teal-50 text-teal-700">
                                {link.badge}
                              </span>
                            )}
                            {link.external && <ExternalIcon />}
                          </Link>
                          )
                        })}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </nav>

        {/* Post a Job CTA — bottom of drawer, pinned above footer search */}
        <div className="px-4 pb-3 pt-3 border-t border-slate-100">
          <Link
            href="/jobs/post-a-job"
            onClick={onClose}
            className="flex items-center justify-center gap-2 w-full bg-[#C9982A] hover:bg-[#b8871f] text-[#0C1A3D] font-semibold text-sm rounded-xl py-3.5 transition-colors duration-200"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="2" y="7" width="20" height="14" rx="2" ry="2"/>
              <path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/>
              <line x1="12" y1="12" x2="12" y2="17"/>
              <line x1="9" y1="14.5" x2="15" y2="14.5"/>
            </svg>
            Post a Job
          </Link>
        </div>

        {/* Mobile footer — search */}
        <div className="border-t border-slate-200">
          <div className="p-5">
            <button
              onClick={() => { onSearch(); onClose() }}
              className="flex items-center justify-center gap-2 w-full h-10 px-4 rounded-lg text-sm font-semibold text-navy-950 border border-slate-300 hover:border-navy-950 transition-colors"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              Search the platform
            </button>
          </div>
        </div>
      </div>
    </>
  )
}

// ── Main Navigation ───────────────────────────────────────────────────────────

export function Navigation({ studyQualificationLinks, studySubjectLinks, studyFeature, scholarshipLinks, etGetHelpLinks, etCompanyLinks }: { studyQualificationLinks?: NavLink[], studySubjectLinks?: NavLink[], studyFeature?: NavLink, scholarshipLinks?: NavLink[], etGetHelpLinks?: { groups: { title: string, links: NavLink[] }[], cta: { label: string, href: string, description: string } }, etCompanyLinks?: { groups: { title: string, links: NavLink[] }[], cta: { label: string, href: string, description: string } } }) {
  const isEthioTax = Boolean(etGetHelpLinks)
  const etCompanySection: NavSection | null = etCompanyLinks ? {
    id: 'company',
    label: 'Company',
    href: '/about-ethiotax',
    groups: etCompanyLinks.groups,
    cta: etCompanyLinks.cta,
  } : null

  const sections = [
    ...navSections.filter(section => !(etGetHelpLinks && (section.id === 'global-payroll' || section.id === 'countries'))).map(section => {
      if (section.id === 'study') {
        const isET = Boolean(etGetHelpLinks)
        return {
          ...section,
          featured: studyFeature ?? section.featured,
          // SC-3 (D680, D686): the Scholarships group only when the brand has listings (the wrapper gives no links otherwise).
          groups: [...(section.groups ?? []), ...(scholarshipLinks && scholarshipLinks.length > 0 ? [{ title: 'Scholarships', links: scholarshipLinks, stack: true }] : [])].map(group => {
            if (group.title === 'By Qualification' && studyQualificationLinks) {
              return { ...group, links: studyQualificationLinks }
            }
            if (group.title === 'By Subject') {
              // S-1e: the subjects list's links when given (lib/menu-subjects.ts); else today's.
              return {
                ...group,
                links: (studySubjectLinks ?? group.links).map(link =>
                  link.href === '/study/mock-exams'
                    ? { ...link, href: isET ? '/study/mock-exams' : '/mock-exams' }
                    : link
                ),
              }
            }
            return group
          }),
        }
      }
      if (section.id === 'firms' && etGetHelpLinks) {
        // D652/D656: no Country Guide on EthioTax; CN-1 (D673): no Contributor Network there yet (CN-4).
        return { ...section, groups: section.groups?.map(group => ({ ...group, links: group.links.filter(link => link.href !== '/countries' && link.href !== '/contributors') })) }
      }
      if (section.id === 'get-help' && etGetHelpLinks) {
        return {
          ...section,
          groups: etGetHelpLinks.groups,
          cta: etGetHelpLinks.cta,
        }
      }
      if (section.id === 'practice') {
        const isET = Boolean(etGetHelpLinks)
        return {
          ...section,
          groups: section.groups?.map(group => {
            if (group.title !== 'Practise') return group
            return {
              ...group,
              links: group.links.map(link =>
                link.label === 'Mock Examinations'
                  ? { ...link, href: isET ? '/study/mock-exams' : '/mock-exams', label: isET ? 'Mock Examinations' : 'Mock Examinations', description: isET ? 'Full timed mock exams' : 'Full timed mock exams by subject' }
                  : link
              ),
            }
          }),
        }
      }
        if (section.id === 'jobs' && etGetHelpLinks) {
        return {
          ...section,
          groups: section.etGroups ?? section.groups,
          cta:    section.etCta    ?? section.cta,
        }
      }
      return section
    }),
    ...(etCompanySection ? [etCompanySection] : []),
  ]
  const [activeDropdown, setActiveDropdown] = useState<string | null>(null)
  const [mobileOpen,     setMobileOpen]     = useState(false)
  const [scrolled,       setScrolled]       = useState(false)
  const navRef    = useRef<HTMLElement>(null)
  const pathname  = usePathname()
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    setActiveDropdown(null)
    setMobileOpen(false)
  }, [pathname])

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 8)
    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setActiveDropdown(null)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveDropdown(null)
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [])

  useEffect(() => {
    document.body.style.overflow = mobileOpen ? 'hidden' : ''
    return () => { document.body.style.overflow = '' }
  }, [mobileOpen])

  const router = useRouter()

  const handleMouseEnter = (id: string) => {
    if (closeTimer.current) clearTimeout(closeTimer.current)
    setActiveDropdown(id)
  }

  const handleMouseLeave = () => {
    closeTimer.current = setTimeout(() => setActiveDropdown(null), 120)
  }

  return (
    <>
      <header
        ref={navRef}
        className={`fixed top-0 left-0 right-0 z-nav bg-white transition-shadow duration-200 ${
          scrolled ? 'shadow-md' : 'border-b border-slate-200'
        }`}
        style={{ height: 'var(--nav-height, 64px)' }}
      >
        <div className="container-wide h-full grid grid-cols-[auto_1fr_auto] items-center gap-4 xl:gap-3 2xl:gap-4 px-6">

          {/* Logo */}
          <Link
            href="/"
            className="flex items-center gap-2 shrink-0 mr-2"
            aria-label={isEthioTax ? 'EthioTax home' : 'Accounting Body home'}
          >
            {isEthioTax ? (
              <svg width="20" height="20" viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                <path d="M16 2L4 8v8c0 7 5.4 13.5 12 15.5C22.6 29.5 28 23 28 16V8L16 2z" fill="#C9982A" stroke="#1A4731" strokeWidth="1.5" strokeLinejoin="round"/>
                <path d="M16 7l-2.5 5-5.5.8 4 3.9-.95 5.5L16 19.5l4.95 2.7-.95-5.5 4-3.9-5.5-.8z" fill="#1A4731"/>
              </svg>
            ) : (
            <svg width="20" height="20" viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg">
              <rect x="0"  y="0" width="9" height="20" fill="#1e3a7a"/>
              <rect x="11" y="0" width="9" height="9"  fill="#1e3a7a"/>
              <rect x="11" y="11" width="9" height="9" fill="#1e3a7a"/>
            </svg>
            )}
            <span className="font-sans font-semibold block whitespace-nowrap" style={{ color: isEthioTax ? '#1A4731' : '#1e3a7a', fontSize: '21px', lineHeight: '24px' }}>
              {isEthioTax ? 'EthioTax' : 'Accounting Body'}<sup style={{ fontSize: '20px', verticalAlign: 'top', position: 'relative', top: '4px' }}>®</sup>
            </span>
          </Link>

          {/* Desktop nav */}
          {/* W4-1 (D650, D653): labels never split; 1280–1439 px (below 2xl) slightly tighter gaps, measured so every label fits unchanged and nothing leaves the screen. */}
          <nav className="hidden xl:flex items-center justify-center gap-0 2xl:gap-1.5" aria-label="Main navigation">
            {sections.map(section => {
              const isActive      = activeDropdown === section.id
              const hasDropdown   = Boolean(section.groups?.length)
              const isCurrentPage = section.href
                ? (section.href === '/' ? pathname === '/' : pathname.startsWith(section.href))
                : false

              if (!hasDropdown && section.href) {
                return (
                  <Link
                    key={section.id}
                    href={section.href}
                    target={section.external ? '_blank' : undefined}
                    rel={section.external ? 'noopener noreferrer' : undefined}
                    className={[
                      'relative flex items-center gap-1 px-1.5 2xl:px-3 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors duration-150',
                      isCurrentPage
                        ? 'text-gold-600 font-semibold'
                        : 'text-navy-950 hover:text-navy-700 hover:bg-slate-50',
                    ].join(' ')}
                  >
                    {section.label}
                    {isCurrentPage && (
                      <span className="absolute bottom-0 left-3 right-3 h-0.5 bg-gold-500 rounded-full" />
                    )}
                    {section.external && <ExternalIcon />}
                  </Link>
                )
              }

              return (
                <div
                  key={section.id}
                  className="relative"
                  onMouseEnter={() => handleMouseEnter(section.id)}
                  onMouseLeave={handleMouseLeave}
                  onKeyDown={e => {
                    if (e.key !== 'Escape' || !isActive) return
                    setActiveDropdown(null)
                    e.currentTarget.querySelector<HTMLButtonElement>('[data-menu-toggle]')?.focus()
                  }}
                  onBlur={e => {
                    if (shouldCloseOnFocusOut(isActive, e.currentTarget, e.relatedTarget)) setActiveDropdown(null)
                  }}
                >
                  <div className={[
                    'flex items-center rounded-lg transition-colors duration-150',
                    isActive ? 'bg-slate-50' : '',
                  ].join(' ')}>
                    <Link
                      href={section.href ?? '#'}
                      className={[
                        'relative flex items-center pl-1.5 2xl:pl-3 pr-0.5 py-2 text-sm font-medium whitespace-nowrap transition-colors duration-150',
                        isCurrentPage
                          ? 'text-gold-600 font-semibold'
                          : 'text-navy-950 hover:text-navy-700',
                      ].join(' ')}
                    >
                      <span className="flex items-center gap-1.5">
                        {section.label}
                        {section.badge && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-gold-500 text-navy-950 leading-none">
                            {section.badge}
                          </span>
                        )}
                      </span>
                      {isCurrentPage && (
                        <span className="absolute bottom-0 left-1.5 2xl:left-3 right-0.5 h-0.5 bg-gold-500 rounded-full" />
                      )}
                    </Link>
                    <button
                      type="button"
                      data-menu-toggle
                      onClick={e => setActiveDropdown(nextOpenSection(activeDropdown, section.id, e.detail))}
                      className="flex items-center pl-0.5 pr-2 py-2 text-navy-950 hover:text-navy-700"
                      aria-label={`${section.label} menu`}
                      aria-expanded={isActive}
                    >
                      <ChevronDown open={isActive} />
                    </button>
                  </div>

                  <div
                    style={{
                      visibility: isActive ? 'visible' : 'hidden',
                      opacity: isActive ? 1 : 0,
                      pointerEvents: isActive ? 'auto' : 'none',
                      transition: 'opacity 120ms ease, visibility 120ms ease',
                      position: 'absolute',
                      top: '100%',
                      left: '50%',
                      transform: 'translateX(-50%)',
                      zIndex: 50,
                    }}
                  >
                    <MegaMenu
                      section={section}
                      open={isActive}
                      onClose={() => setActiveDropdown(null)}
                    />
                  </div>
                </div>
              )
            })}
            {isEthioTax && (
              <Link
                href="/jobs/post-a-job"
                className="inline-flex items-center gap-2 bg-[#C9982A] hover:bg-[#C9982A] hover:text-[#163d2a] text-[#163d2a] text-sm font-semibold px-5 py-2 rounded-full transition-colors duration-200 whitespace-nowrap ml-3"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="2" y="7" width="20" height="14" rx="2" ry="2"/>
                  <path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/>
                  <line x1="12" y1="12" x2="12" y2="17"/>
                  <line x1="9" y1="14.5" x2="15" y2="14.5"/>
                </svg>
                Post a Job
              </Link>
            )}
          </nav>

          {/* Desktop right actions — search (always visible) */}
          <div className="hidden xl:flex items-center justify-end gap-3 shrink-0 pl-3 2xl:pl-6 border-l border-slate-200/70">
            {!isEthioTax && (
              <Link
                href="/jobs/post-a-job"
                className="inline-flex items-center gap-2 bg-[#C9982A] hover:bg-[#b8891f] text-[#0C1A3D] text-sm font-semibold px-4 2xl:px-5 py-2 rounded-full transition-colors duration-200 whitespace-nowrap"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="2" y="7" width="20" height="14" rx="2" ry="2"/>
                  <path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/>
                  <line x1="12" y1="12" x2="12" y2="17"/>
                  <line x1="9" y1="14.5" x2="15" y2="14.5"/>
                </svg>
                Post a Job
              </Link>
            )}
            <button
              type="button"
              onClick={() => router.push('/search')}
              className="flex items-center justify-center w-8 h-8 rounded-lg text-slate-500 hover:text-navy-950 hover:bg-slate-100 transition-colors duration-150"
              aria-label="Search"
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="11" cy="11" r="8"/>
                <path d="m21 21-4.35-4.35"/>
              </svg>
            </button>
            {etGetHelpLinks && (
              <div className="flex items-center">
                <LanguageSwitcher />
              </div>
            )}
          </div>

          {/* Mobile menu button */}
          <div className="flex items-center gap-2 justify-end xl:hidden">
            <button
              onClick={() => router.push('/search')}
              className="w-11 h-11 flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 transition-colors"
              aria-label="Search"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </button>
            <button
              onClick={() => setMobileOpen(true)}
              className="w-11 h-11 flex items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 transition-colors"
              aria-label="Open menu"
              aria-expanded={mobileOpen}
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeWidth="2" d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>
          </div>

        </div>
      </header>

      <MobileMenu
        open={mobileOpen}
        onClose={() => setMobileOpen(false)}
        onSearch={() => router.push('/search')}
        sections={sections}
        isEthioTax={Boolean(etGetHelpLinks)}
      />
    </>
  )
}

export default Navigation
