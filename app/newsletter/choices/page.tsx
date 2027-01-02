// app/newsletter/choices/page.tsx
// MK1: a reader chooses what the newsletter sends. The link of an e-mail opens it; opening it reads the choice as it stands and
// changes nothing. Without a link there is nothing to show about anybody: the page says where the link comes from.
import type { Metadata } from 'next'
import Link from '@/components/QuietLink'
import { getRequestBrand } from '@/lib/brand-server'
import { readChoices } from '@/lib/newsletter-choices'
import { getServerSupabase } from '@/lib/supabase-server'
import ChoicesForm from './ChoicesForm'

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'

export const metadata: Metadata = {
  title: 'Choose what we send you',
  robots: { index: false, follow: false },
}

export default async function NewsletterChoicesPage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const { token } = await searchParams
  const raw = typeof token === 'string' ? token : ''
  const [{ name: brandName }, state] = await Promise.all([getRequestBrand(), raw ? readChoices(() => getServerSupabase('publicRead'), raw) : null])

  return (
    <>
      <section className="relative overflow-hidden bg-navy-950 py-20 md:py-28">
        <div className="container-site relative z-10">
          <div className="max-w-2xl">
            <h1 className="font-display text-white mb-5 leading-tight">Choose what we send you</h1>
          </div>
        </div>
      </section>
      <section className="section bg-slate-50">
        <div className="container-site">
          <div className="max-w-xl bg-white rounded-xl border border-slate-200 p-8">
            {state?.kind === 'read' ? (
              <ChoicesForm token={raw} kept={state.topics} site={brandName} />
            ) : (
              <p className="text-sm text-slate-600 leading-relaxed">
                {state === null
                  ? <>Every newsletter e-mail of {brandName} carries a link to this page at its foot, and the link knows your subscription. You can also <Link href="/unsubscribe" className="text-navy-950 font-semibold underline">ask for your link</Link>: the e-mail you get leads here too.</>
                  : state.kind === 'left'
                    ? <>This subscription is no longer on our list, so there is nothing to choose and we do not send it newsletter e-mails. You can subscribe again at the foot of any page.</>
                    : state.kind === 'invalid'
                      ? <>This link is not valid. Use the newest newsletter e-mail, or <Link href="/unsubscribe" className="text-navy-950 font-semibold underline">ask for a new link</Link>.</>
                      : <>Your choice could not be read just now, and nothing was changed. Please try again in a minute.</>}
              </p>
            )}
          </div>
        </div>
      </section>
    </>
  )
}
