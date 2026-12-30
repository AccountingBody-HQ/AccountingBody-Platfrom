import { getServerSupabase } from "@/lib/supabase-server"
import { adminReads } from "@/lib/admin-list"
import ListNote from "@/components/roodber8/ListNote"
import { unstable_noStore as noStore } from "next/cache"
import Link from "next/link"
import AutoRefresh from "@/components/roodber8/AutoRefresh"
import { getAllProviders } from "@/lib/providers"
import { requireAdmin } from "@/lib/admin-auth"
import { NOT_A_LESSON_ITEM } from "@/lib/course-kinds"
import { waitingItems } from "@/lib/admin-waiting"
import { contentWaiting, countsOf } from "@/lib/content-waiting"
import { keysEnding } from "@/lib/site-settings"
import { untoldIn } from "@/lib/decision-told"
import { FIRST_STATUS, londonDate } from "@/lib/admin-records"
import {
  Mail, Users, HelpCircle, Building2, Briefcase,
  ArrowRight, TrendingUp, Inbox, BookOpen, FileText, Layers, Server
} from "lucide-react"

export const dynamic = "force-dynamic"

// An application whose e-mail address is not confirmed waits for its sender, not for us.
const CONFIRMED_ONLY = "confirm_token.is.null,confirmed_at.not.is.null"

async function getStats() {
  noStore()
  const supabase = getServerSupabase("admin")
  const reads = adminReads()

  const [
    { count: contactCount },
    { count: subscriberCount },
    { count: helpCount },
    { count: firmsCount },
    { count: jobsDirectCount },
    { count: jobsPendingCount },
    { count: jobsPendingAB },
    { count: jobsPendingET },
    { count: openHelpCount },
    { count: pendingFirmsCount },
    { count: etHelpCount },
    { count: etSubscriberCount },
    { count: etOpenHelpCount },
    { count: articleCount },
    { count: articleEtCount },
    { count: questionSetsCount },
    { count: questionsCount },
    { count: publishedCoursesCount },
    { count: totalCoursesCount },
  ] = await reads.all([
    supabase.from("contact_submissions").select("*", { count: "exact", head: true }).eq("platform", "ab"),
    supabase.from("email_subscribers").select("*", { count: "exact", head: true }).eq("platform", "ab").neq("status", "pending"),
    supabase.from("help_requests").select("*", { count: "exact", head: true }).eq("platform", "ab"),
    supabase.from("firms_applications").select("*", { count: "exact", head: true }).or(CONFIRMED_ONLY),
    supabase.from("jobs").select("*", { count: "exact", head: true }).eq("source", "employer").eq("status", "active").contains("platform", ["ab"]),
    supabase.from("jobs").select("*", { count: "exact", head: true }).eq("status", "pending_approval"),
    supabase.from("jobs").select("*", { count: "exact", head: true }).eq("status", "pending_approval").contains("platform", ["ab"]),
    supabase.from("jobs").select("*", { count: "exact", head: true }).eq("status", "pending_approval").contains("platform", ["et"]),
    supabase.from("help_requests").select("*", { count: "exact", head: true }).eq("platform", "ab").eq("status", "open"),
    supabase.from("firms_applications").select("*", { count: "exact", head: true }).in("status", ["pending", "under_review"]).or(CONFIRMED_ONLY),
    // EthioTax stats
    supabase.from("help_requests").select("*", { count: "exact", head: true }).eq("platform", "et"),
    supabase.from("email_subscribers").select("*", { count: "exact", head: true }).eq("platform", "et").neq("status", "pending"),
    supabase.from("help_requests").select("*", { count: "exact", head: true }).eq("platform", "et").eq("status", "open"),
    supabase.from("articles").select("*", { count: "exact", head: true }).contains("show_on_sites", ["ab"]).or(NOT_A_LESSON_ITEM),
    supabase.from("articles").select("*", { count: "exact", head: true }).contains("show_on_sites", ["et"]).or(NOT_A_LESSON_ITEM),
    supabase.from("question_sets").select("*", { count: "exact", head: true }).is("course_id", null),
    supabase.from("questions").select("*", { count: "exact", head: true }),
    supabase.from("courses").select("*", { count: "exact", head: true }).eq("status", "published"),
    supabase.from("courses").select("*", { count: "exact", head: true }),
  ])

  const [
    { data: recentSubmissions },
    { data: recentSubscribers },
    { data: openHelpRequests },
    { data: pendingFirms },
    openContactAb, openContactEt, newBriefs, newCandidates, newFirms, reviewFirms, newScholarships, untoldCandidates, untoldFirms, untoldJobs,
  ] = await reads.all([
    supabase
      .from("contact_submissions")
      .select("id, name, email, subject, created_at")
      .eq("platform", "ab")
      .order("created_at", { ascending: false })
      .limit(5),
    supabase
      .from("email_subscribers")
      .select("id, email, subscribed_at")
      .eq("platform", "ab")
      .neq("status", "pending")
      .order("subscribed_at", { ascending: false })
      .limit(5),
    // PA1: what is still open, of both sites, the longest waiting first.
    supabase
      .from("help_requests")
      .select("id, name, platform, service_type, created_at")
      .in("platform", ["ab", "et"])
      .eq("status", "open")
      .order("created_at", { ascending: true })
      .limit(5),
    supabase
      .from("firms_applications")
      .select("id, firm_name, platform, firm_type, status, created_at")
      .in("status", ["pending", "under_review"])
      .or(CONFIRMED_ONLY)
      .order("created_at", { ascending: true })
      .limit(5),
    // The numbers of "Waiting for you", read beside the lists.
    supabase.from("contact_submissions").select("*", { count: "exact", head: true }).eq("platform", "ab").eq("status", FIRST_STATUS.contact_submissions),
    supabase.from("contact_submissions").select("*", { count: "exact", head: true }).eq("platform", "et").eq("status", FIRST_STATUS.contact_submissions),
    supabase.from("employer_briefs").select("*", { count: "exact", head: true }).eq("status", "pending"),
    supabase.from("job_seeker_registrations").select("*", { count: "exact", head: true }).eq("status", "pending_review"),
    supabase.from("firms_applications").select("*", { count: "exact", head: true }).eq("status", "pending").or(CONFIRMED_ONLY),
    supabase.from("firms_applications").select("*", { count: "exact", head: true }).eq("status", "under_review").or(CONFIRMED_ONLY),
    supabase.from("scholarships").select("*", { count: "exact", head: true }).eq("status", "pending_review"),
    untoldIn("job_seeker_registrations", supabase.from("job_seeker_registrations").select("*", { count: "exact", head: true })),
    untoldIn("firms_applications", supabase.from("firms_applications").select("*", { count: "exact", head: true })),
    untoldIn("jobs", supabase.from("jobs").select("*", { count: "exact", head: true })),
  ])

  const [providers, content] = await Promise.all([reads.one(getAllProviders(), null), contentWaiting("/roodber8")])
  const providerDown = providers?.filter(p => p.health_status === "down").length ?? null
  const providerActiveCount = (providers ?? []).filter(p => p.status === "active").length
  const providerJobsToday = (providers ?? []).reduce((sum, p) => sum + (p.jobs_today ?? 0), 0)

  return {
    contactCount:      contactCount      ?? 0,
    subscriberCount:   subscriberCount   ?? 0,
    helpCount:         helpCount         ?? 0,
    firmsCount:        firmsCount        ?? 0,
    jobsDirectCount:   jobsDirectCount   ?? 0,
    jobsPendingCount:  jobsPendingCount  ?? 0,
    jobsPendingAB:     jobsPendingAB     ?? 0,
    jobsPendingET:     jobsPendingET     ?? 0,
    openHelpCount:     openHelpCount     ?? 0,
    pendingFirmsCount: pendingFirmsCount ?? 0,
    recentSubmissions:   (recentSubmissions   ?? []) as Array<{id: string; name: string; email: string; subject: string; created_at: string}>,
    recentSubscribers:   (recentSubscribers   ?? []) as Array<{id: string; email: string; subscribed_at: string}>,
    openHelpRequests:    (openHelpRequests    ?? []) as Array<{id: string; name: string; platform: string; service_type: string; created_at: string}>,
    pendingFirms:        (pendingFirms        ?? []) as Array<{id: string; firm_name: string; platform: string; firm_type: string; status: string; created_at: string}>,
    etHelpCount:         etHelpCount         ?? 0,
    etSubscriberCount:   etSubscriberCount   ?? 0,
    etOpenHelpCount:     etOpenHelpCount     ?? 0,
    articleCount:        articleCount        ?? 0,
    articleEtCount:      articleEtCount      ?? 0,
    questionSetsCount:   questionSetsCount   ?? 0,
    questionsCount:      questionsCount      ?? 0,
    publishedCoursesCount: publishedCoursesCount ?? 0,
    totalCoursesCount:     totalCoursesCount     ?? 0,
    providerActiveCount,
    providerJobsToday,
    providerDownCount: providerDown ?? 0,
    providersRead: providers !== null,
    providerTotalCount: providers?.length ?? 0,
    waiting: waitingItems({
      helpAb: openHelpCount, helpEt: etOpenHelpCount, contactAb: openContactAb.count, contactEt: openContactEt.count,
      briefs: newBriefs.count, candidates: newCandidates.count, firms: newFirms.count, firmsReview: reviewFirms.count,
      jobs: jobsPendingCount, scholarships: newScholarships.count, providersDown: providerDown, keysEnding: keysEnding(),
      untoldCandidates: untoldCandidates.count, untoldFirms: untoldFirms.count, untoldJobs: untoldJobs.count,
      ...countsOf(content),
    }, "/roodber8"),
    note: reads.note(),
  }
}

export default async function AdminCommandCentre() {
  await requireAdmin()
  const stats = await getStats()

  const STAT_CARDS = [
    {
      label: "Contact Submissions",
      value: stats.contactCount,
      sub: "from contact form",
      color: "#60a5fa",
      bg: "rgba(59,130,246,0.08)",
      border: "rgba(59,130,246,0.2)",
      icon: Mail,
      href: "/roodber8/submissions",
    },
    {
      label: "Email Subscribers",
      value: stats.subscriberCount,
      sub: "on the mailing list",
      color: "#10b981",
      bg: "rgba(16,185,129,0.08)",
      border: "rgba(16,185,129,0.2)",
      icon: Users,
      href: "/roodber8/subscribers",
    },
    {
      label: "Help Requests",
      value: stats.helpCount,
      sub: stats.openHelpCount + " open — needs action",
      color: "#f59e0b",
      bg: "rgba(245,158,11,0.08)",
      border: "rgba(245,158,11,0.2)",
      icon: HelpCircle,
      href: "/roodber8/submissions",
    },
    {
      label: "Firm Applications",
      value: stats.firmsCount,
      sub: stats.pendingFirmsCount + " pending review",
      color: "#a78bfa",
      bg: "rgba(139,92,246,0.08)",
      border: "rgba(139,92,246,0.2)",
      icon: Building2,
      href: "/roodber8/jobs-firms",
    },
    {
      label: "Jobs (Direct)",
      value: stats.jobsDirectCount,
      sub: "active employer listings",
      color: "#60a5fa",
      bg: "rgba(96,165,250,0.08)",
      border: "rgba(96,165,250,0.2)",
      icon: Briefcase,
      href: "/roodber8/jobs",
    },
    {
      label: "Pending Approval",
      value: stats.jobsPendingCount,
      sub: "job listings awaiting review",
      color: "#fbbf24",
      bg: "rgba(245,158,11,0.08)",
      border: "rgba(245,158,11,0.2)",
      icon: Briefcase,
      href: "/roodber8/jobs?status=pending_approval",
    },
    {
      label: "Courses",
      value: stats.publishedCoursesCount,
      sub: stats.totalCoursesCount + " total · " + stats.publishedCoursesCount + " published",
      color: "#14b4a3",
      bg: "rgba(20,180,163,0.08)",
      border: "rgba(20,180,163,0.2)",
      icon: BookOpen,
      href: "/roodber8/courses",
    },
    {
      label: "Question Sets",
      value: stats.questionSetsCount,
      sub: stats.questionsCount + " total questions",
      color: "#C9982A",
      bg: "rgba(212,160,23,0.08)",
      border: "rgba(212,160,23,0.2)",
      icon: HelpCircle,
      href: "/roodber8/questions",
    },
    {
      label: "Articles",
      value: stats.articleCount,
      sub: stats.articleCount + " on AB · " + stats.articleEtCount + " on ET",
      color: "#C9982A",
      bg: "rgba(212,160,23,0.08)",
      border: "rgba(212,160,23,0.2)",
      icon: FileText,
      href: "/roodber8/articles",
    },
    {
      label: "Job Providers",
      value: stats.providerActiveCount,
      sub: stats.providerJobsToday.toLocaleString() + " jobs today · " + (stats.providerDownCount > 0 ? stats.providerDownCount + " down" : stats.providersRead ? "none is down" : "could not be read"),
      color: "#60a5fa",
      bg: "rgba(96,165,250,0.08)",
      border: "rgba(96,165,250,0.2)",
      icon: Server,
      href: "/roodber8/providers",
    },
  ]

  const QUICK_ACTIONS = [
    { label: "Provider Pipeline",  sub: "Manage job data sources",  href: "/roodber8/providers",       icon: Server,      color: "#60a5fa" },
    { label: "Content Studio",     sub: "Plan, make and check content and courses", href: "/roodber8/content-studio", icon: Layers, color: "#C9982A" },
    { label: "View Submissions",   sub: "Help & contact forms",     href: "/roodber8/submissions",     icon: Inbox,       color: "#60a5fa" },
    { label: "Manage Subscribers", sub: "Email list & CSV export",  href: "/roodber8/subscribers",     icon: Users,       color: "#10b981" },
    { label: "Jobs & Firms",       sub: "Listings & applications",  href: "/roodber8/jobs-firms",      icon: Briefcase,   color: "#a78bfa" },
    { label: "Manage Jobs",        sub: "Approve, reject & feature listings", href: "/roodber8/jobs",  icon: Briefcase,   color: "#60a5fa" },
    { label: "Post a Job",         sub: "Public employer posting form", href: "/jobs/post-a-job",      icon: Briefcase,   color: "#C9982A", external: true },
    { label: "Questions",          sub: "Manage and publish question sets", href: "/roodber8/questions",       icon: HelpCircle,  color: "#C9982A" },
    { label: "Articles",           sub: "Manage and import study content", href: "/roodber8/articles",   icon: FileText,    color: "#C9982A" },
    { label: "Courses",            sub: "Assemble, manage and publish courses", href: "/roodber8/courses", icon: BookOpen, color: "#14b4a3" },
    { label: "AB Press",           sub: "Generate KDP-ready study books", href: "/roodber8/ab-press",        icon: BookOpen,    color: "#C9982A" },
  ]

  return (
    <div className="p-4 sm:p-8">
      <AutoRefresh />

      {/* Header */}
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-white mb-1">Command Centre</h1>
        <p className="text-sm" style={{ color: "#8a98b3" }}>
          AB: {stats.subscriberCount} subscribers · {stats.contactCount} contacts · {stats.helpCount} help requests &nbsp;|&nbsp; ET: {stats.etSubscriberCount} subscribers · {stats.etHelpCount} help requests · {stats.etOpenHelpCount} open
        </p>
      </div>

      <ListNote notes={[stats.note]} />

      {/* PA1: what a person must look at, each line opens its own list */}
      <section aria-labelledby="waiting" className="rounded-2xl border mb-8 px-6 py-5" style={{ background: "#0d1424", borderColor: "#C9982A" }}>
        <h2 id="waiting" className="text-white font-bold text-sm mb-3">Waiting for you</h2>
        {stats.waiting.length === 0 ? (
          <p className="text-sm" style={{ color: "#8a98b3" }}>Nothing new is waiting.</p>
        ) : (
          <ul className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {stats.waiting.map(item => (
              <li key={item.label}>
                <Link href={item.href} className="flex items-center gap-3 rounded-xl px-3 py-2 text-sm hover:bg-white/5" style={{ color: "#e2e8f0", border: "1px solid #1a2238" }}>
                  <span className="font-black" style={{ color: "#C9982A" }}>{item.count === null ? "?" : item.count.toLocaleString("en-GB")}</span>
                  <span className="flex-1">{item.count === null ? "Could not be read: " + item.label : item.label}</span>
                  <ArrowRight size={13} style={{ color: "#8a98b3" }} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        {STAT_CARDS.map(card => (
          <Link key={card.label} href={card.href}
            className="rounded-2xl p-5 border transition-all hover:scale-[1.02] group"
            style={{ background: card.bg, borderColor: card.border }}>
            <div className="flex items-start justify-between mb-4">
              <div className="w-9 h-9 rounded-xl flex items-center justify-center"
                style={{ background: `${card.color}20` }}>
                <card.icon size={17} style={{ color: card.color }} />
              </div>
              <ArrowRight size={14} style={{ color: card.color }} className="opacity-0 group-hover:opacity-100 transition-opacity mt-1" />
            </div>
            <p className="text-3xl font-black text-white mb-1">{card.value}</p>
            <p className="text-xs font-bold uppercase tracking-wider mb-1" style={{ color: card.color }}>{card.label}</p>
            <p className="text-xs" style={{ color: "#7c8aa5" }}>{card.sub}</p>
            {card.label === "Pending Approval" && (
              <p className="text-xs mt-0.5" style={{ color: "#7c8aa5" }}>
                AB: {stats.jobsPendingAB} · ET: {stats.jobsPendingET}
              </p>
            )}
          </Link>
        ))}
      </div>

      {/* Main grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">

        {/* Recent Submissions */}
        <div className="lg:col-span-2 rounded-2xl border overflow-hidden"
          style={{ background: "#0d1424", borderColor: "#1a2238" }}>
          <div className="px-6 py-4 border-b flex items-center justify-between flex-wrap lg:flex-nowrap gap-3"
            style={{ borderColor: "#1a2238" }}>
            <div className="flex items-center gap-2">
              <Inbox size={15} style={{ color: "#60a5fa" }} />
              <h2 className="text-white font-bold text-sm">Recent Contact Submissions</h2>
            </div>
            <Link href="/roodber8/submissions"
              className="text-xs font-semibold flex items-center gap-1"
              style={{ color: "#8a98b3" }}>
              View all <ArrowRight size={11} />
            </Link>
          </div>
          <div className="divide-y" style={{ borderColor: "#1a2238" }}>
            {stats.recentSubmissions.length === 0 ? (
              <div className="px-6 py-8 text-center">
                <p className="text-sm" style={{ color: "#7c8aa5" }}>No submissions yet.</p>
              </div>
            ) : (
              stats.recentSubmissions.map((item) => (
                <div key={item.id} className="px-6 py-3.5 flex items-center justify-between"
                  style={{ borderColor: "#1a2238" }}>
                  <div>
                    <p className="text-white text-sm font-semibold">{item.name}</p>
                    <p className="text-xs" style={{ color: "#8a98b3" }}>{item.email} · {item.subject ?? "No subject"}</p>
                  </div>
                  <p className="text-xs" style={{ color: "#7c8aa5" }}>
                    {londonDate(item.created_at)}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Recent Subscribers */}
        <div className="rounded-2xl border overflow-hidden"
          style={{ background: "#0d1424", borderColor: "#1a2238" }}>
          <div className="px-5 py-4 border-b flex items-center gap-2"
            style={{ borderColor: "#1a2238" }}>
            <Users size={14} style={{ color: "#10b981" }} />
            <h2 className="text-white font-bold text-sm">Recent Subscribers</h2>
          </div>
          <div className="divide-y" style={{ borderColor: "#1a2238" }}>
            {stats.recentSubscribers.length === 0 ? (
              <div className="px-5 py-6 text-center">
                <p className="text-xs" style={{ color: "#7c8aa5" }}>No subscribers yet.</p>
              </div>
            ) : (
              stats.recentSubscribers.map((item) => (
                <div key={item.id} className="px-5 py-3 flex items-center gap-3"
                  style={{ borderColor: "#1a2238" }}>
                  <div className="w-7 h-7 rounded-full flex items-center justify-center shrink-0"
                    style={{ background: "rgba(16,185,129,0.1)" }}>
                    <Users size={12} style={{ color: "#10b981" }} />
                  </div>
                  <div className="flex-1 min-w-[11rem] sm:min-w-0">
                    <p className="text-white text-xs font-semibold truncate">{item.email}</p>
                    <p className="text-xs" style={{ color: "#7c8aa5" }}>
                      {londonDate(item.subscribed_at)}
                    </p>
                  </div>
                  <div className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: "#10b981" }} />
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Open Help Requests */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 mb-6">
        <div className="rounded-2xl border overflow-hidden"
          style={{ background: "#0d1424", borderColor: "#1a2238" }}>
          <div className="px-6 py-4 border-b flex items-center justify-between flex-wrap lg:flex-nowrap gap-3"
            style={{ borderColor: "#1a2238" }}>
            <div className="flex items-center gap-2">
              <HelpCircle size={15} style={{ color: "#f59e0b" }} />
              <h2 className="text-white font-bold text-sm">Open Help Requests</h2>
            </div>
            <div className="flex items-center gap-3">
              {stats.openHelpCount + stats.etOpenHelpCount > 0 && (
                <span className="text-xs px-2 py-0.5 rounded-full font-semibold"
                  style={{ background: "rgba(245,158,11,0.12)", color: "#f59e0b" }}>
                  {stats.openHelpCount + stats.etOpenHelpCount} open
                </span>
              )}
              <Link href="/roodber8/submissions"
                className="text-xs font-semibold flex items-center gap-1"
                style={{ color: "#8a98b3" }}>
                View all <ArrowRight size={11} />
              </Link>
            </div>
          </div>
          <div className="divide-y" style={{ borderColor: "#1a2238" }}>
            {stats.openHelpRequests.length === 0 ? (
              <div className="px-6 py-8 text-center">
                <p className="text-sm" style={{ color: "#7c8aa5" }}>No open help requests.</p>
              </div>
            ) : (
              stats.openHelpRequests.map((item) => (
                <div key={item.id} className="px-6 py-3.5 flex items-center justify-between gap-4"
                  style={{ borderColor: "#1a2238" }}>
                  <div className="flex-1 min-w-[11rem] sm:min-w-0">
                    <p className="text-white text-sm font-semibold truncate">{item.name}</p>
                    <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                      {item.service_type && (
                        <span className="text-xs px-1.5 py-0.5 rounded font-medium"
                          style={{ background: "rgba(37,99,235,0.1)", color: "#60a5fa" }}>
                          {item.service_type}
                        </span>
                      )}
                      <span className="text-xs" style={{ color: "#7c8aa5" }}>
                        {item.platform === "et" ? "EthioTax" : "Accounting Body"} · since {londonDate(item.created_at)}
                      </span>
                    </div>
                  </div>
                  <Link href={"/roodber8/submissions?status=open&platform=" + item.platform}
                    aria-label={"Open the request of " + item.name}
                    className="text-xs font-semibold px-2.5 py-1 rounded-lg shrink-0"
                    style={{ background: "rgba(37,99,235,0.1)", color: "#60a5fa", border: "1px solid rgba(37,99,235,0.2)" }}>
                    Open
                  </Link>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Pending Firm Applications */}
        <div className="rounded-2xl border overflow-hidden"
          style={{ background: "#0d1424", borderColor: "#1a2238" }}>
          <div className="px-6 py-4 border-b flex items-center justify-between flex-wrap lg:flex-nowrap gap-3"
            style={{ borderColor: "#1a2238" }}>
            <div className="flex items-center gap-2">
              <Building2 size={15} style={{ color: "#a78bfa" }} />
              <h2 className="text-white font-bold text-sm">Pending Applications</h2>
            </div>
            <div className="flex items-center gap-3">
              {stats.pendingFirmsCount > 0 && (
                <span className="text-xs px-2 py-0.5 rounded-full font-semibold"
                  style={{ background: "rgba(139,92,246,0.12)", color: "#a78bfa" }}>
                  {stats.pendingFirmsCount} pending
                </span>
              )}
              <Link href="/roodber8/jobs-firms"
                className="text-xs font-semibold flex items-center gap-1"
                style={{ color: "#8a98b3" }}>
                View all <ArrowRight size={11} />
              </Link>
            </div>
          </div>
          <div className="divide-y" style={{ borderColor: "#1a2238" }}>
            {stats.pendingFirms.length === 0 ? (
              <div className="px-6 py-8 text-center">
                <p className="text-sm" style={{ color: "#7c8aa5" }}>No pending applications.</p>
              </div>
            ) : (
              stats.pendingFirms.map((item) => (
                <div key={item.id} className="px-6 py-3.5 flex items-center justify-between gap-4"
                  style={{ borderColor: "#1a2238" }}>
                  <div className="flex-1 min-w-[11rem] sm:min-w-0">
                    <p className="text-white text-sm font-semibold truncate">{item.firm_name}</p>
                    <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                      {item.firm_type && (
                        <span className="text-xs px-1.5 py-0.5 rounded font-medium"
                          style={{ background: "rgba(139,92,246,0.1)", color: "#a78bfa" }}>
                          {item.firm_type}
                        </span>
                      )}
                      <span className="text-xs" style={{ color: "#7c8aa5" }}>
                        {item.platform === "et" ? "EthioTax" : "Accounting Body"} · since {londonDate(item.created_at)}
                      </span>
                    </div>
                  </div>
                  <Link href={"/roodber8/jobs-firms?status=" + item.status}
                    aria-label={"Open the application of " + item.firm_name}
                    className="text-xs font-semibold px-2.5 py-1 rounded-lg shrink-0"
                    style={{ background: "rgba(37,99,235,0.1)", color: "#60a5fa", border: "1px solid rgba(37,99,235,0.2)" }}>
                    Open
                  </Link>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Provider Monitoring */}
      <div className="rounded-2xl border overflow-hidden mb-6"
        style={{ background: "#0d1424", borderColor: "#1a2238" }}>
        <div className="px-6 py-4 border-b flex items-center justify-between flex-wrap lg:flex-nowrap gap-3"
          style={{ borderColor: "#1a2238" }}>
          <div className="flex items-center gap-2">
            <Server size={15} style={{ color: "#60a5fa" }} />
            <h2 className="text-white font-bold text-sm">Job Providers</h2>
          </div>
          <div className="flex items-center gap-3">
            {stats.providerDownCount > 0 && (
              <span className="text-xs px-2 py-0.5 rounded-full font-semibold"
                style={{ background: "rgba(239,68,68,0.12)", color: "#f87171" }}>
                {stats.providerDownCount} down
              </span>
            )}
            <Link href="/roodber8/providers/new"
              className="text-xs font-semibold px-2.5 py-1 rounded-lg"
              style={{ background: "rgba(212,160,23,0.1)", color: "#C9982A", border: "1px solid rgba(212,160,23,0.2)" }}>
              + Add Provider
            </Link>
            <Link href="/roodber8/providers"
              className="text-xs font-semibold flex items-center gap-1"
              style={{ color: "#8a98b3" }}>
              View all <ArrowRight size={11} />
            </Link>
          </div>
        </div>
        <div className="grid grid-cols-3 divide-x" style={{ borderColor: "#1a2238" }}>
          <div className="px-6 py-5">
            <p className="text-3xl font-black text-white mb-1">{stats.providerActiveCount}</p>
            <p className="text-xs font-bold uppercase tracking-wider" style={{ color: "#34d399" }}>Active Providers</p>
            <p className="text-xs mt-0.5" style={{ color: "#7c8aa5" }}>{stats.providerTotalCount} total configured</p>
          </div>
          <div className="px-6 py-5">
            <p className="text-3xl font-black text-white mb-1">{stats.providerJobsToday.toLocaleString()}</p>
            <p className="text-xs font-bold uppercase tracking-wider" style={{ color: "#60a5fa" }}>Jobs Ingested Today</p>
            <p className="text-xs mt-0.5" style={{ color: "#7c8aa5" }}>across all providers</p>
          </div>
          <div className="px-6 py-5">
            <p className="text-3xl font-black mb-1" style={{ color: stats.providerDownCount > 0 ? "#f87171" : "#ffffff" }}>
              {stats.providerDownCount}
            </p>
            <p className="text-xs font-bold uppercase tracking-wider" style={{ color: "#f87171" }}>Providers Down</p>
            <p className="text-xs mt-0.5" style={{ color: "#7c8aa5" }}>needs attention</p>
          </div>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="rounded-2xl border overflow-hidden"
        style={{ background: "#0d1424", borderColor: "#1a2238" }}>
        <div className="px-6 py-4 border-b flex items-center gap-2" style={{ borderColor: "#1a2238" }}>
          <TrendingUp size={14} style={{ color: "#60a5fa" }} />
          <h2 className="text-white font-bold text-sm">Quick Actions</h2>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-x" style={{ borderColor: "#1a2238" }}>
          {QUICK_ACTIONS.map(action => (
            <Link key={action.label} href={action.href}
              target={action.external ? "_blank" : undefined}
              rel={action.external ? "noopener noreferrer" : undefined}
              className="px-6 py-5 flex flex-col gap-3 transition-all group hover:bg-white/[0.02]">
              <div className="w-9 h-9 rounded-xl flex items-center justify-center"
                style={{ background: `${action.color}15` }}>
                <action.icon size={17} style={{ color: action.color }} />
              </div>
              <div>
                <p className="text-white text-sm font-semibold mb-0.5">{action.label}</p>
                <p className="text-xs" style={{ color: "#7c8aa5" }}>{action.sub}</p>
              </div>
              <div className="flex items-center gap-1 text-xs font-semibold mt-auto"
                style={{ color: action.color }}>
                Open <ArrowRight size={11} />
              </div>
            </Link>
          ))}
        </div>
      </div>

    </div>
  )
}
