'use client'
// The subjects list for the admin article editor and import screens (S-1c):
// read once from the admin Subjects route without note counts. null until it
// arrives, and null for good when it cannot be read, so the screens show
// today's ten categories meanwhile (lib/subject-choices.ts categoryChoices).
import { useEffect, useState } from 'react'
import { adminFetch } from '@/lib/admin-fetch'
import { subjectsFromAnswer } from '@/lib/subject-choices'
import type { Subject } from '@/lib/subjects-rules'

export function useSubjectsList(apiUrl: string): Subject[] | null {
  const [subjects, setSubjects] = useState<Subject[] | null>(null)
  useEffect(() => {
    let live = true
    void (async () => {
      const res = await adminFetch(`${apiUrl}?counts=no`).catch(() => null)
      if (!res || !res.ok) return
      const body = await res.json().catch(() => null)
      if (live) setSubjects(subjectsFromAnswer(body))
    })()
    return () => { live = false }
  }, [apiUrl])
  return subjects
}
