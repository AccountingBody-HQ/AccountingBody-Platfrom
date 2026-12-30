import { afterEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { afterPageAnswers, isPageAnswer, WAKE_AFTER_MS } from '@/components/NavigationWatch'

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })
describe('a page that has arrived is shown', () => {
  it('a small change follows every page answer, and nothing else', () => {
    vi.useFakeTimers()
    let tell: (names: string[]) => void = () => {}, off = 0
    vi.stubGlobal('PerformanceObserver', class {
      constructor(cb: (l: { getEntries: () => { name: string }[] }) => void) { tell = names => cb({ getEntries: () => names.map(name => ({ name })) }) }
      observe(o: unknown) { expect(o).toEqual({ type: 'resource' }) }
      disconnect() { off++ }
    })
    const wake = vi.fn(), stop = afterPageAnswers(wake), all = WAKE_AFTER_MS.length
    tell(['https://accountingbody.com/logo.png']); vi.advanceTimersByTime(5000); expect(wake).toHaveBeenCalledTimes(0)
    tell(['https://accountingbody.com/logo.png', 'https://accountingbody.com/articles?_rsc=1']); vi.advanceTimersByTime(29); expect(wake).toHaveBeenCalledTimes(0)
    vi.advanceTimersByTime(1); expect(wake).toHaveBeenCalledTimes(1); vi.advanceTimersByTime(2000); expect(wake).toHaveBeenCalledTimes(all)
    // Two answers close together: the later one counts, once.
    tell(['/a?letter=A&_rsc=1']); tell(['/b?_rsc=2']); vi.advanceTimersByTime(5000); expect(wake).toHaveBeenCalledTimes(2 * all)
    tell(['/b?_rsc=3']); stop?.(); expect(off).toBe(1); vi.advanceTimersByTime(5000); expect(wake).toHaveBeenCalledTimes(2 * all)
  })
  it('a browser without the means is left alone', () => { vi.stubGlobal('PerformanceObserver', undefined); expect(afterPageAnswers(() => {})).toBeUndefined() })
  it('knows a page answer by its address, and stands on every page', () => {
    expect(['/a?_rsc=x', '/a?b=1&_rsc=x', '/a?b_rsc=x', '/a'].map(isPageAnswer)).toEqual([true, true, false, false])
    expect(readFileSync('app/layout.tsx', 'utf8')).toContain('<NavigationWatch />'); expect(readFileSync('components/NavigationWatch.tsx', 'utf8')).toContain('useEffect(() => afterPageAnswers(wake), [])')
    // The bar at the top starts for a link that only takes a filter away as well.
    expect(readFileSync('components/RouteProgressBar.tsx', 'utf8').split('if (href === window.location.pathname + window.location.search) return')).toHaveLength(3)
  })
})
