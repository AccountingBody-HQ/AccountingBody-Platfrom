// components/StructuredData.tsx
// Renders hidden labels (JSON-LD) built by lib/structured-data.ts:
//
//   import StructuredData  from '@/components/StructuredData'
//   import { articleSchema } from '@/lib/structured-data'
//
//   <StructuredData isEthioTax={isEthioTax} data={articleSchema({ title, url, isEthioTax })} />

import { siteTexts } from '@/lib/et-wording'

type JSONLDObject = Record<string, unknown>

// Escaping '<' stops a literal `</script>` inside page text from closing this
// tag early; JSON readers see the identical string either way (the same rule
// as app/jobs/[slug]/structured-data.tsx).
export function structuredDataJson(data: JSONLDObject | JSONLDObject[]): string {
  return JSON.stringify(data).replace(/</g, '\\u003c')
}

// A list of labels is written as one script per label: search engines read
// either form, but some browser add-ons read each script as a single object
// and fail on a list.
export default function StructuredData({
  data,
  isEthioTax,
}: {
  data: JSONLDObject | JSONLDObject[]
  isEthioTax: boolean
}) {
  const labels = Array.isArray(data) ? data : [data]
  // A long label carries its length, so on EthioTax it leaves with the Worker's own words (lib/et-wording.ts);
  // the Worker still gives them to a short one.
  const text = (label: JSONLDObject) => siteTexts(structuredDataJson(label), isEthioTax && structuredDataJson(label).length > 900)
  return (
    <>
      {labels.map((label, i) => (
        <script
          key={i}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: text(label) }}
        />
      ))}
    </>
  )
}
