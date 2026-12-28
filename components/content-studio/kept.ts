// What the AI made here and was paid for, but that has not been checked yet, by the choices it was made from. It lives on
// this page only (React state): nothing is stored on the device, and leaving the page asks first while it holds anything.
import { useState } from 'react'

export type Kept<T> = Readonly<Record<string, T>>
export const withKept = <T,>(all: Kept<T>, key: string, value: T): Kept<T> => ({ ...all, [key]: value })
export const withoutKept = <T,>(all: Kept<T>, key: string): Kept<T> => (key in all ? Object.fromEntries(Object.entries(all).filter(([k]) => k !== key)) : all)

export function useKept<T>() {
  const [all, setAll] = useState<Kept<T>>({})
  return {
    of: (key: string): T | undefined => (Object.hasOwn(all, key) ? all[key] : undefined),
    put: (key: string, value: T) => setAll(a => withKept(a, key, value)),
    drop: (key: string) => setAll(a => withoutKept(a, key)),
    any: Object.keys(all).length > 0,
  }
}
