import { afterEach, describe, expect, it } from 'vitest'
import { setSessionFlag, takeSessionFlag } from './session-flag'

const realDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage')

function useStore(store: unknown) {
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, get: () => store })
}

function useBlockedStore() {
  // What a browser that blocks site storage does: touching the property throws.
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    get: () => { throw new DOMException('Access is denied for this document.', 'SecurityError') },
  })
}

afterEach(() => {
  if (realDescriptor) Object.defineProperty(globalThis, 'sessionStorage', realDescriptor)
  else delete (globalThis as { sessionStorage?: unknown }).sessionStorage
})

function memoryStore() {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => { data.set(k, v) },
    removeItem: (k: string) => { data.delete(k) },
  }
}

describe('session flags', () => {
  it('sets a flag, then reads it once and clears it', () => {
    const store = memoryStore()
    useStore(store)
    expect(takeSessionFlag('et-lang-reload')).toBe(false)
    setSessionFlag('et-lang-reload')
    expect(store.data.get('et-lang-reload')).toBe('1')
    expect(takeSessionFlag('et-lang-reload')).toBe(true)
    expect(store.data.has('et-lang-reload')).toBe(false)
    expect(takeSessionFlag('et-lang-reload')).toBe(false)
  })

  it('never throws when the browser blocks storage: no flag', () => {
    useBlockedStore()
    expect(() => setSessionFlag('et-lang-reload')).not.toThrow()
    expect(takeSessionFlag('et-lang-reload')).toBe(false)
  })

  it('never throws when a storage call itself fails', () => {
    useStore({
      getItem: () => { throw new DOMException('denied', 'SecurityError') },
      setItem: () => { throw new DOMException('full', 'QuotaExceededError') },
      removeItem: () => { throw new DOMException('denied', 'SecurityError') },
    })
    expect(() => setSessionFlag('et-lang-reload')).not.toThrow()
    expect(takeSessionFlag('et-lang-reload')).toBe(false)
  })

  it('does nothing where there is no storage at all (server rendering)', () => {
    useStore(undefined)
    expect(() => setSessionFlag('x')).not.toThrow()
    expect(takeSessionFlag('x')).toBe(false)
  })
})
