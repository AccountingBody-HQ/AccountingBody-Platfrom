// lib/site-settings.ts — the settings the site reads, as the team's Settings page shows them (PA3): the name and what goes
// wrong without it, never a value. A setting that the code reads and this list does not name fails lib/pa3-library-settings.test.ts.

export interface Setting { name: string; needed: boolean; what: string }
export const SETTING_GROUPS: readonly { title: string; settings: readonly Setting[] }[] = [
  { title: 'The site itself', settings: [
    { name: 'NEXT_PUBLIC_SUPABASE_URL', needed: true, what: 'The address of the database. Without it nothing is shown.' },
    { name: 'SUPABASE_SECRET_KEY', needed: true, what: 'The server’s key to the database. Without it nothing is shown.' },
    { name: 'NEXT_PUBLIC_SITE_URL', needed: true, what: 'The site’s own address, for links in e-mails.' },
    { name: 'CRON_SECRET', needed: true, what: 'Lets only our own timetable start the daily jobs.' },
    { name: 'JWT_SECRET', needed: true, what: 'Signs the links in newsletter e-mails.' },
  ] },
  { title: 'Signing in to this area', settings: [
    { name: 'ADMIN_SECRET', needed: true, what: 'The password.' }, { name: 'ADMIN_SESSION_SECRET', needed: true, what: 'Signs who is signed in.' },
    { name: 'ADMIN_TOTP_SECRET', needed: true, what: 'The six figures from the phone.' }, { name: 'ADMIN_PATH', needed: false, what: 'Another address for this area.' },
  ] },
  { title: 'Services', settings: [
    { name: 'RESEND_API_KEY', needed: true, what: 'Sends every e-mail.' },
    { name: 'MAIL_FROM_NEWSLETTER', needed: false, what: 'A sender’s address of its own for the newsletter; without it the newsletter leaves from the address of all our e-mails.' }, { name: 'MAIL_FROM_MARKETING', needed: false, what: 'The same for campaigns; nothing sends one yet.' },
    { name: 'ADMIN_EMAIL', needed: false, what: 'Where notices to the team go; without it to info@accountingbody.com.' },
    { name: 'TURNSTILE_SECRET_KEY_AB', needed: true, what: 'Keeps robots out of the forms of Accounting Body.' }, { name: 'NEXT_PUBLIC_TURNSTILE_SITE_KEY_AB', needed: true, what: 'The part of it that stands on the page.' },
    { name: 'TURNSTILE_SECRET_KEY', needed: true, what: 'Keeps robots out of the forms of EthioTax.' }, { name: 'NEXT_PUBLIC_TURNSTILE_SITE_KEY', needed: true, what: 'The part of it that stands on the page.' },
    { name: 'ANTHROPIC_API_KEY', needed: false, what: 'The paid way in the Content Studio. The copy-and-paste way works without it.' },
    { name: 'NEXT_PUBLIC_SENTRY_DSN', needed: true, what: 'Tells us when something breaks.' }, { name: 'SENTRY_AUTH_TOKEN', needed: false, what: 'Makes those messages readable.' },
  ] },
  { title: 'Video and podcast', settings: [
    { name: 'AB_VIDEO_KEY', needed: true, what: 'The way to the video maker.' }, { name: 'AB_R2_ACCOUNT', needed: true, what: 'Our own store of sounds and second copies: whose it is.' },
    { name: 'AB_R2_KEY_ID', needed: true, what: 'The name of its key.' }, { name: 'AB_R2_SECRET', needed: true, what: 'Its key.' },
  ] },
  { title: 'Jobs', settings: [
    { name: 'ADZUNA_APP_ID', needed: true, what: 'The import of listings from Adzuna.' }, { name: 'ADZUNA_APP_KEY', needed: true, what: 'Its key.' },
    { name: 'GOOGLE_INDEXING_SA_JSON', needed: false, what: 'Tells Google at once of new and closed listings.' },
  ] },
  { title: 'Reach and income', settings: [
    { name: 'NEXT_PUBLIC_GTM_ID', needed: false, what: 'Visitor statistics, after a visitor’s yes.' }, { name: 'NEXT_PUBLIC_ADSENSE_ID', needed: false, what: 'Advertisements.' }, { name: 'NEXT_PUBLIC_ADSENSE_VERIFICATION', needed: false, what: 'Shows Google that the site is ours.' },
    { name: 'LEMONSQUEEZY_API_KEY', needed: false, what: 'Paid listings: not switched on yet.' }, { name: 'LEMONSQUEEZY_STORE_ID', needed: false, what: 'Paid listings.' }, { name: 'LEMONSQUEEZY_WEBHOOK_SECRET', needed: false, what: 'Paid listings.' }, { name: 'LEMONSQUEEZY_VARIANT_ID_GBP', needed: false, what: 'Paid listings.' }, { name: 'LEMONSQUEEZY_VARIANT_ID_USD', needed: false, what: 'Paid listings.' },
    { name: 'FB_PAGE_ID', needed: false, what: 'Posts to the Facebook page.' }, { name: 'FB_PAGE_ACCESS_TOKEN', needed: false, what: 'Its key.' },
  ] },
]
/** Read by the code and no matter for this page: set by the host itself, or a switch with a default that the control documents keep. */
export const NOT_SHOWN: readonly string[] = ['NEXT_RUNTIME', 'CI', 'VERCEL_ENV', 'VERCEL_GIT_COMMIT_SHA', 'VERCEL_DEPLOYMENT_ID', 'SIMILAR_JOBS_ENABLED', 'RETENTION_DELETE', 'JOB_RETENTION_DAYS', 'JOB_RETENTION', 'JOB_DUPLICATE_MARKING', 'JOB_DUPLICATES_HIDDEN', 'JOB_EXPIRY_MAX_PER_RUN', 'JOBS_TOTAL_SOURCE', 'IMPORT_LOG_RETENTION', 'GOOGLE_INDEXING_DAILY_MAX']

/** Keys of the site that end on a day. After a key was made new, its day is changed here. */
// FR2: the three keys of the release line stand here too: when they end, no release and no backup starts by itself.
export const KEY_ENDS: readonly { name: string; what: string; ends: string }[] = [
  { name: 'AB_POST_TOKEN', what: 'the key that hands a release over', ends: '2027-03-27' },
  { name: 'AB_BACKUP_KEY', what: 'the key that starts a backup of the database', ends: '2027-03-27' },
  { name: 'AB_CODESPACE_KEY', what: 'the key that starts the release machine', ends: '2027-03-28' },
  { name: 'AB_VIDEO_KEY', what: 'the key to the video maker', ends: '2027-03-29' },
]
export const WARN_DAYS = 30
export const daysLeft = (ends: string, now = Date.now()): number => Math.floor((Date.parse(`${ends}T23:59:59Z`) - now) / 86_400_000)
export const keysEnding = (now = Date.now()): number => KEY_ENDS.filter(k => daysLeft(k.ends, now) <= WARN_DAYS).length
