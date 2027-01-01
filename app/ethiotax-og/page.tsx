import { notFound } from 'next/navigation'

// This folder only holds EthioTax's sharing picture (opengraph-image.tsx). Its own address is not a page: it answers "not found".
export default function EthioTaxOGPage() {
  notFound()
}
