// components/StructuredData.tsx
// Renders hidden labels (JSON-LD) built by lib/structured-data.ts:
//
//   import StructuredData  from '@/components/StructuredData'
//   import { articleSchema } from '@/lib/structured-data'
//
//   <StructuredData data={articleSchema({ title, url, isEthioTax })} />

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
}: {
  data: JSONLDObject | JSONLDObject[]
}) {
  const labels = Array.isArray(data) ? data : [data]
  return (
    <>
      {labels.map((label, i) => (
        <script
          key={i}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: structuredDataJson(label) }}
        />
      ))}
    </>
  )
}
