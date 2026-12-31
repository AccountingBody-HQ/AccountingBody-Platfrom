'use client'
import { Suspense, useEffect, useRef, useState } from 'react'
import { adminFetch } from '@/lib/admin-fetch'
import OwnFrame from '@/components/layout/OwnFrame'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import {
  LayoutDashboard, Inbox, Users, Briefcase, Building2,
  Settings, LogOut, ExternalLink,
  ChevronRight, Menu, X, BookOpen, FileText, Server, ArchiveRestore, UserSearch, Layers, Library, GraduationCap, Send
} from 'lucide-react'

// Sanity Studio nav entry removed — Sanity CMS is fully decommissioned (replaced by Supabase).
const NAV = [
  { href: '/roodber8',                 exact: true,  icon: LayoutDashboard, label: 'Command Centre',  sub: 'Overview & live stats'     },
  { href: '/roodber8/submissions',     exact: false, icon: Inbox,           label: 'Submissions',     sub: 'Help & contact forms'      },
  { href: '/roodber8/candidates',      exact: false, icon: Users,           label: 'Candidates',      sub: 'Candidate registrations'   },
  { href: '/roodber8/employers',        exact: false, icon: Building2,        label: 'Employers',       sub: 'Employer briefs'           },
  { href: '/roodber8/providers',       exact: false, icon: Server,          label: 'Providers',       sub: 'Job data sources & pipeline' },
  { href: '/roodber8/jobs',            exact: false, icon: Briefcase,       label: 'Jobs',            sub: 'Direct employer listings'  },
  { href: '/roodber8/jobs-firms',      exact: false, icon: Briefcase,       label: 'Jobs & Firms',    sub: 'Listings & applications'   },
  { href: '/roodber8/subscribers',     exact: false, icon: Users,           label: 'Subscribers',     sub: 'Email list & export'       },
  { href: '/roodber8/newsletter',      exact: false, icon: Send,            label: 'Newsletter',      sub: 'Write & send an issue'     },
  { href: '/roodber8/content-studio',   exact: false, icon: Layers,          label: 'Content Studio',  sub: 'Plan, make and check content and courses', alsoActive: ['/roodber8/news-desk'] },
  { href: '/roodber8/articles',        exact: false, icon: FileText,        label: 'Articles',        sub: 'Manage and import content' },
  { href: '/roodber8/questions',        exact: false, icon: BookOpen,        label: 'Questions',       sub: 'Manage and publish question sets' },
  { href: '/roodber8/courses',          exact: false, icon: BookOpen,        label: 'Courses',         sub: 'Plan, build and publish courses', alsoActive: ['/roodber8/course-planner'] },
  { href: '/roodber8/subjects',        exact: false, icon: Library,         label: 'Subjects',        sub: 'Study subjects and qualifications' },
  { href: '/roodber8/ab-press',         exact: false, icon: BookOpen,        label: 'AB Press',        sub: 'Generate KDP-ready books'    },
  { href: '/roodber8/scholarships',    exact: false, icon: GraduationCap,   label: 'Scholarships',    sub: 'Scholarship directory listings' },
  { href: '/roodber8/personal-data',   exact: false, icon: UserSearch,      label: 'Personal data',   sub: 'Find, export or erase one person' },
  { href: '/roodber8/recycle-bin',     exact: false, icon: ArchiveRestore,  label: 'Recycle bin',     sub: 'Restore deleted items'     },
  { href: '/roodber8/settings',        exact: false, icon: Settings,        label: 'Settings',        sub: 'Connections & keys'   },
]

function isActive(pathname: string, href: string, exact: boolean) {
  if (exact) return pathname === href
  return pathname === href || pathname.startsWith(href + '/')
}

// Below this width the menu is a drawer (Tailwind's lg).
const NARROW = '(max-width: 1023.98px)'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function getBreadcrumb(pathname: string) {
  const map: Record<string, string> = {
    '/roodber8':                    'Command Centre',
    '/roodber8/submissions':        'Submissions',
    '/roodber8/subscribers':        'Subscribers',
    '/roodber8/newsletter':         'Newsletter',
    '/roodber8/jobs-firms':         'Jobs & Firms',
    '/roodber8/jobs':               'Jobs',
    '/roodber8/providers':          'Providers',
    '/roodber8/providers/new':      'Add Provider',
    '/roodber8/candidates':         'Candidates',
    '/roodber8/employers':          'Employers',
    '/roodber8/content-studio':     'Content Studio',
    '/roodber8/questions':          'Questions',
    '/roodber8/questions/import':   'Import',
    '/roodber8/articles':           'Articles',
    '/roodber8/articles/import':    'Import Article',
    '/roodber8/subjects':           'Subjects',
    '/roodber8/scholarships':       'Scholarships',
    '/roodber8/courses':            'Courses',
    '/roodber8/course-planner':     'Course Planner',
    '/roodber8/news-desk':          'News desk',
    '/roodber8/ab-press':           'AB Press',
    '/roodber8/recycle-bin':        'Recycle bin',
    '/roodber8/personal-data':      'Personal data',
    '/roodber8/settings':           'Settings',
  }
  if (map[pathname]) return map[pathname]

  const segments = pathname.split('/')
  if (segments[1] === 'roodber8' && segments[2] === 'questions' && segments[3] && UUID_RE.test(segments[3])) {
    return 'Manage Set'
  }
  if (segments[1] === 'roodber8' && segments[2] === 'articles' && segments[3] && UUID_RE.test(segments[3])) {
    return 'Edit Article'
  }
  if (segments[1] === 'roodber8' && segments[2] === 'courses' && segments[3] && UUID_RE.test(segments[3])) {
    return 'Edit Course'
  }
  if (segments[1] === 'roodber8' && segments[2] === 'providers' && segments[3] && segments[3] !== 'new') {
    if (segments[4] === 'edit') return 'Edit Provider'
    return 'Provider Detail'
  }

  const base = '/' + segments.slice(1, 3).join('/')
  return map[base] ?? 'Admin'
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const crumb = getBreadcrumb(pathname)
  const [logoutFailed, setLogoutFailed] = useState(false)
  // On a phone the menu is a drawer (from lg up it stands beside the page, and this state changes nothing).
  const [menuOpen, setMenuOpen] = useState(false)
  const menuButton = useRef<HTMLButtonElement | null>(null)
  const closeButton = useRef<HTMLButtonElement | null>(null)
  const drawer = useRef<HTMLElement | null>(null)
  const closeMenu = () => setMenuOpen(false)

  // Another page: the drawer closes by itself.
  useEffect(() => { setMenuOpen(false) }, [pathname])
  // Open: the focus goes into the drawer and the page behind is out of use. Escape closes it, and so does every press on a
  // link or on "Log out" (before a page that asks "leave?" is asked, so that its question can be seen and answered).
  // However it closes, the focus goes to the button that opens it, once the page behind is in use again.
  useEffect(() => {
    if (!menuOpen) return
    const opener = menuButton.current, narrow = window.matchMedia(NARROW), scroll = document.body.style.overflow
    closeButton.current?.focus()
    document.body.style.overflow = 'hidden'
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') closeMenu() }
    const onPress = (event: MouseEvent) => {
      const pressed = event.target instanceof Element ? event.target.closest('a[href],[data-leaves-page]') : null
      if (pressed && drawer.current?.contains(pressed)) closeMenu()
    }
    const onWidth = () => { if (!narrow.matches) closeMenu() }
    window.addEventListener('keydown', onKey)
    window.addEventListener('click', onPress, true)
    narrow.addEventListener('change', onWidth)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('click', onPress, true)
      narrow.removeEventListener('change', onWidth)
      document.body.style.overflow = scroll
      opener?.focus()
    }
  }, [menuOpen])

  async function handleLogout() {
    setLogoutFailed(false)
    const res = await adminFetch('/api/roodber8-logout', { method: 'POST' }).catch(() => null)
    if (!res || (!res.ok && !res.signedOut)) {
      setLogoutFailed(true)
      if (window.matchMedia(NARROW).matches) setMenuOpen(true)   // the sentence stands in the menu
      return
    }
    router.push('/roodber8-login')
  }

  return (
    <div className="admin-shell min-h-screen flex">
      <OwnFrame />

      {/* SIDEBAR */}
      {menuOpen && <div aria-hidden="true" className="fixed inset-0 z-40 lg:hidden" style={{ background: 'rgba(0,0,0,0.6)' }} onClick={closeMenu} />}
      <aside ref={drawer} id="admin-menu" role={menuOpen ? 'dialog' : undefined} aria-modal={menuOpen ? true : undefined} aria-label="Admin menu" className={`${menuOpen ? 'flex fixed inset-y-0 left-0 z-50 max-w-[85vw]' : 'hidden'} lg:flex lg:static lg:z-auto lg:max-w-none w-64 shrink-0 flex-col border-r`} style={{ background: '#0d1424', borderColor: '#1a2238' }}>

        {/* Logo */}
        <div className="px-5 py-5 border-b" style={{ borderColor: '#1a2238' }}>
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              style={{ background: 'linear-gradient(135deg,#2563eb,#1d4ed8)' }}>
              <LayoutDashboard size={17} className="text-white" />
            </div>
            <div>
              <p className="text-white font-bold text-sm tracking-tight">AccountingBody</p>
              <div className="flex items-center gap-1.5 mt-0.5">
                <div className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                <p className="text-xs font-semibold" style={{ color: '#34d399' }}>Admin Console</p>
              </div>
            </div>
            <button ref={closeButton} type="button" aria-label="Close the menu" onClick={closeMenu}
              className="lg:hidden ml-auto w-11 h-11 rounded-xl flex items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
              style={{ color: '#94a3b8' }}>
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Nav */}
        <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
          {NAV.map(item => {
            // D1048 (the hub): the two course tools are reached from the Content Studio, which is lit on their pages too.
            const active = isActive(pathname, item.href, item.exact) || (item.alsoActive ?? []).some(also => isActive(pathname, also, false))
            return (
              <Link key={item.href} href={item.href} target={item.href.startsWith("https://") ? "_blank" : undefined} rel={item.href.startsWith("https://") ? "noopener noreferrer" : undefined}
                className="flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all relative"
                style={{
                  background: active ? 'rgba(37,99,235,0.12)' : 'transparent',
                  borderLeft: active ? '2px solid #2563eb' : '2px solid transparent',
                }}>
                {active && (
                  <div className="absolute inset-0 rounded-xl pointer-events-none"
                    style={{ background: 'linear-gradient(90deg,rgba(37,99,235,0.06),transparent)' }} />
                )}
                <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-all"
                  style={{ background: active ? '#2563eb' : 'rgba(255,255,255,0.04)' }}>
                  <item.icon size={15} style={{ color: active ? '#ffffff' : '#7c8aa5' }} />
                </div>
                <div className="relative">
                  <p className="text-sm font-semibold" style={{ color: active ? '#ffffff' : '#94a3b8' }}>
                    {item.label}
                  </p>
                  <p className="text-xs" style={{ color: active ? 'rgba(255,255,255,0.7)' : '#7c8aa5' }}>
                    {item.sub}
                  </p>
                </div>
              </Link>
            )
          })}
        </nav>

        {/* Footer */}
        <div className="px-3 py-4 border-t space-y-0.5" style={{ borderColor: '#1a2238' }}>
          <a href="/"
            target="_blank" rel="noopener noreferrer"
            className="flex items-center justify-between px-3 py-2.5 rounded-xl transition-all"
            style={{ background: 'rgba(255,255,255,0.02)' }}>
            <div className="flex items-center gap-2">
              <div className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              <span className="text-xs font-semibold" style={{ color: '#94a3b8' }}>View Live Platform</span>
            </div>
            <ExternalLink size={11} style={{ color: '#1e293b' }} />
          </a>
          <button data-leaves-page="" onClick={handleLogout}
            className="flex items-center gap-2 px-3 py-2.5 rounded-xl transition-all w-full text-left"
            style={{ background: 'transparent' }}>
            <LogOut size={14} style={{ color: '#f87171' }} />
            <span className="text-xs font-semibold" style={{ color: '#f87171' }}>Log out</span>
          </button>
          {logoutFailed && (
            <p role="alert" className="px-3 text-xs" style={{ color: '#f87171' }}>
              Could not log out. Please try again.
            </p>
          )}
        </div>
      </aside>

      {/* MAIN */}
      <div inert={menuOpen} className="flex-1 flex flex-col min-w-0">

        {/* Topbar */}
        <header className="h-12 shrink-0 flex items-center gap-3 px-4 sm:px-6 border-b"
          style={{ background: '#0d1424', borderColor: '#1a2238' }}>
          <button ref={menuButton} type="button" aria-label="Open the menu" aria-expanded={menuOpen} aria-controls="admin-menu" onClick={() => setMenuOpen(true)}
            className="lg:hidden w-11 h-11 -ml-2 rounded-xl flex items-center justify-center shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
            style={{ color: '#94a3b8' }}>
            <Menu size={18} aria-hidden="true" />
          </button>
          <div className="flex items-center gap-2 text-xs min-w-0">
            <span className="font-semibold" style={{ color: '#7c8aa5' }}>Admin</span>
            <ChevronRight size={12} style={{ color: '#1e293b' }} />
            <span className="font-semibold truncate" style={{ color: '#94a3b8' }}>{crumb}</span>
          </div>
          <div className="ml-auto flex items-center gap-3">
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full"
              style={{ background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.2)' }}>
              <div className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              <span className="text-xs font-bold" style={{ color: '#34d399' }}>Live</span>
            </div>
          </div>
        </header>

        {/* Page content */}
        <div className="flex-1 overflow-auto">
          <Suspense fallback={
            <div className="p-4 sm:p-8 space-y-4 animate-pulse">
              <div className="h-8 w-64 rounded-xl" style={{ background: '#0d1424' }} />
              <div className="h-4 w-96 max-w-full rounded-lg" style={{ background: '#0d1424' }} />
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-6">
                {[...Array(4)].map((_,i) => (
                  <div key={i} className="h-28 rounded-2xl" style={{ background: '#0d1424' }} />
                ))}
              </div>
            </div>
          }>
            {children}
          </Suspense>
        </div>
      </div>
    </div>
  )
}
