import NewsDesk from '@/components/news-desk/NewsDesk'
import { requireAdmin } from '@/lib/admin-auth'

// The News desk (release D1c): write a news item from official sources, have its facts checked, sign it and publish it.
export default async function NewsDeskPage() {
  await requireAdmin()
  return <NewsDesk apiBase="/api/roodber8/news" toolsBase="/roodber8" />
}
