'use client'
// The subjects list for the admin article editor and import screens (S-1c):
// read once from the admin Subjects route without note counts. null until it
// arrives, and null for good when it cannot be read, so the screens show
// today's ten categories meanwhile (lib/subject-choices.ts categoryChoices).
// TP-1 (D607): the same answer carries the topic list for the editors' topic
// pickers (useSubjectsAndTopics); topics stay null when they cannot be read,
// and the editors then offer no picker (a note's stored topics are kept).
import { useEffect, useState } from 'react'
import { adminFetch } from '@/lib/admin-fetch'
import { subjectsFromAnswer } from '@/lib/subject-choices'
import type { Subject } from '@/lib/subjects-rules'
import { topicsFromAnswer, type SuggestTopic } from '@/lib/topic-suggest'

export function useSubjectsAndTopics(apiUrl: string): { subjects: Subject[] | null; topics: SuggestTopic[] | null } {
  const [answer, setAnswer] = useState<{ subjects: Subject[] | null; topics: SuggestTopic[] | null }>({ subjects: null, topics: null })
  useEffect(() => {
    let live = true
    void (async () => {
      const res = await adminFetch(`${apiUrl}?counts=no`).catch(() => null)
      if (!res || !res.ok) return
      const body = await res.json().catch(() => null)
      if (live) setAnswer({ subjects: subjectsFromAnswer(body), topics: topicsFromAnswer(body) })
    })()
    return () => { live = false }
  }, [apiUrl])
  return answer
}

export function useSubjectsList(apiUrl: string): Subject[] | null {
  return useSubjectsAndTopics(apiUrl).subjects
}
