// components/layout/nav-data.ts
// Shared navigation data — imported by server wrapper and client component

export interface NavLink {
  label:        string
  href:         string
  badge?:       string
  description?: string
  external?:    boolean
  noTranslate?: boolean
}

export interface NavSection {
  id:        string
  label:     string
  href?:     string
  external?: boolean
  featured?: NavLink
  groups?:   { title: string; links: NavLink[] }[]
  cta?:      { label: string; href: string; description: string }
}

export const ET_GET_HELP_LINKS = {
  groups: [
    {
      title: 'Find a Professional',
      links: [
        { label: 'Tax Filing & Compliance',    href: '/get-help/tax-filing-compliance',       description: 'Introductions to independent tax advisers' },
        { label: 'Accounting & Bookkeeping',   href: '/get-help/accounting-bookkeeping',      description: 'Introductions to accountants and bookkeepers' },
        { label: 'Business Consulting',        href: '/get-help/business-consulting',         description: 'Introductions to independent business advisers' },
        { label: 'Audit & Assurance',          href: '/get-help/audit-assurance',             description: 'Introductions to independent audit firms' },
        { label: 'Financial Planning',         href: '/get-help/financial-planning-advisory', description: 'Introductions to accountants for budgets and forecasts' },
      ],
    },
    {
      title: 'Our Own Services',
      links: [
        { label: 'Payroll Services',           href: '/get-help/payroll-services',            description: 'Payroll and Employer of Record in Ethiopia' },
        { label: 'Company Formation',          href: '/get-help/company-formation',           description: 'Company set-up and registration in Ethiopia' },
      ],
    },
  ],
  cta: {
    label:       'View all services →',
    href:        '/get-help',
    description: 'We aim to reply within one working day',
  },
}

// ET Company Navigation Links — added Session 37
export const ET_COMPANY_LINKS = {
  groups: [
    {
      title: 'About',
      links: [
        { label: 'About EthioTax', href: '/about-ethiotax', description: 'Our mission and values' },
        { label: 'How It Works',   href: '/how-it-works',   description: 'We introduce, and we deliver our own services' },
        { label: 'FAQ',            href: '/faq',            description: 'How EthioTax works, in plain answers' },
      ],
    },
    {
      title: 'Get Started',
      links: [
        { label: 'Enquire About a Service', href: '/get-help',     description: 'Tell us what you need — we aim to reply within one working day' },
        { label: 'Talk to Us on WhatsApp',  href: '/wa',           description: 'Speak to our team directly', noPrefetch: true },
        { label: 'Join as a Provider',      href: '/firms-freelancers', description: 'Apply to join the EthioTax network' },
      ],
    },
  ],
  cta: {
    label: 'About EthioTax →',
    href: '/about-ethiotax',
    description: 'The platform for the Ethiopian community',
  },
}

// Jobs Navigation — universal base (AB)
export const JOBS_NAV = {
  groups: [
    {
      title: 'For Professionals',
      links: [
        { label: 'Find Jobs',           href: '/jobs/listings',            description: 'Search live accounting and finance vacancies' },
        { label: 'Register as a Candidate', href: '/jobs/find-work',          description: 'Register with us and get matched to accounting and finance roles' },
        { label: 'How Placement Works', href: '/jobs/how-it-works',        description: 'We manage every placement — you never deal with employers directly' },
        { label: 'Explore Freelancing',  href: '/freelancing-pathways',     description: 'New to freelancing? Discover how to build your own practice' },
      ],
    },
    {
      title: 'For Employers',
      links: [
        { label: 'Post a Job',    href: '/jobs/post-a-job', badge: 'New', description: 'List your own vacancy free — checked by our team, live for 60 days' },
        { label: 'Hire Talent',   href: '/jobs/hire-talent', description: 'Tell us your hiring need and we will find the right candidate' },
        { label: 'Our Guarantee', href: '/jobs/guarantee', description: '90-day replacement guarantee on every permanent placement' },
      ],
    },
  ],
  cta: {
    label:       'Register as a Candidate →',
    href:        '/jobs/find-work',
    description: 'Accounting and finance professionals only — every profile reviewed',
  },
}

// Jobs Navigation — EthioTax variant (adds diaspora path)
export const ET_JOBS_NAV = {
  groups: [
    {
      title: 'For Professionals',
      links: [
        { label: 'Find Jobs',               href: '/jobs/listings',           description: 'Search live accounting and finance vacancies' },
        { label: 'Register as a Candidate', href: '/jobs/find-work',          description: 'Register with us and get matched to accounting and finance roles' },
        { label: 'How Placement Works',     href: '/jobs/how-it-works',       description: 'We manage every placement — you never deal with employers directly' },
        { label: 'Explore Freelancing',     href: '/freelancing-pathways',    description: 'Qualified but not yet freelancing? Discover your pathway' },
      ],
    },
    {
      title: 'Ethiopian Professionals Abroad',
      links: [
        { label: 'Qualified but not working in finance?', href: '/jobs/ethiopian-professionals', description: 'ACCA, CIMA, ETICPA or CPA qualified and working outside your field — we place you' },
        { label: 'Get your qualifications recognised',    href: '/jobs/ethiopian-professionals', description: 'We know your credentials and we advocate for you with UK and international employers' },
      ],
    },
    {
      title: 'For Employers',
      links: [
        { label: 'Post a Job',    href: '/jobs/post-a-job', badge: 'New', description: 'List your own vacancy free — checked by our team, live for 60 days' },
        { label: 'Hire Talent',   href: '/jobs/hire-talent', description: 'Access our vetted pool of Ethiopian-origin finance professionals' },
        { label: 'Our Guarantee', href: '/jobs/guarantee', description: '90-day replacement guarantee on every permanent placement' },
      ],
    },
  ],
  cta: {
    label:       'Are you a diaspora finance professional? →',
    href:        '/jobs/ethiopian-professionals',
    description: 'Qualified and underemployed — we can change that',
  },
}
