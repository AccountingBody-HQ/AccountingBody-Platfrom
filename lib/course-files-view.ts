// The files of a course as both sides know them (PG2): the kinds, the limits and the words beside a link. Pure.
export const FILE_KINDS = ['xlsx', 'csv', 'pdf', 'docx'] as const
export type FileKind = (typeof FILE_KINDS)[number]
/** One request to our server holds at most 4.5 MB. */
export const FILE_MOST_BYTES = 4_200_000, FILES_MOST = 20
export interface CourseFile { id: string; title: string; about: string; address: string; kind: FileKind; bytes: number; /** The lesson it is used in, or null for the whole course. */ lesson: string | null }
export function kindOfName(name: string): FileKind | null {
  const end = (/\.([a-z]{3,4})$/i.exec(name.trim()) ?? [])[1]?.toLowerCase()
  return (FILE_KINDS as readonly string[]).includes(end ?? '') ? end as FileKind : null
}
/** The address of a file on the site itself (CL1): the EthioTax Worker changes every other address of ours that stands in a page. */
export const FILE_PATH = '/free-courses/files/'
export const FILE_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*-[0-9a-f]{8}\.(?:xlsx|csv|pdf|docx)$/
export const fileAddress = (key: string): string | null => { const name = key.startsWith('course/') ? key.slice(7) : ''; return FILE_NAME.test(name) ? FILE_PATH + name : null }
const NAMES: Readonly<Record<FileKind, string>> = { xlsx: 'Excel workbook', csv: 'CSV table', pdf: 'PDF', docx: 'Word document' }
/** "Excel workbook, 0.3 MB", "CSV table, 12 KB" */
export const fileFacts = (f: Pick<CourseFile, 'kind' | 'bytes'>): string => `${NAMES[f.kind]}, ${f.bytes < 100_000 ? `${Math.max(1, Math.round(f.bytes / 1000))} KB` : `${(f.bytes / 1_000_000).toFixed(1)} MB`}`
