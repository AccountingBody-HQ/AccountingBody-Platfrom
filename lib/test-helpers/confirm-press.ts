// Test helper (A1-3): pressing the ONE button of the confirm page. The link's own address is given; the
// request is the POST the page's form sends, with the link's token (and door) as its fields.
import { NextRequest } from 'next/server'

export function pressConfirm(link: string): NextRequest {
  const url = new URL(link)
  return new NextRequest(url.origin + url.pathname + url.search, {
    method: 'POST',
    body: new URLSearchParams(url.searchParams).toString(),
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
  })
}
