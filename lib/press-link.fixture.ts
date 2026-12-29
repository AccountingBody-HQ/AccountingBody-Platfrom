// For tests: the button of the page that an e-mail's link opens (lib/link-press-page.ts), pressed. The values the link
// carries in its address are sent as the page's form sends them.
import { NextRequest } from 'next/server'

export const pressed = <R>(post: (req: NextRequest) => Promise<R>) => (link: NextRequest): Promise<R> => {
  const body = new FormData()
  link.nextUrl.searchParams.forEach((value, name) => body.append(name, value))
  return post(new NextRequest(link.url, { method: 'POST', body }))
}
