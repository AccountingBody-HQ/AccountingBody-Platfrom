import { describe, expect, it } from 'vitest'
import { contentIdAfter } from './article-content-id'

describe('the next study note ID', () => {
  it('is one more than the last, five digits at least', () => {
    expect(contentIdAfter('AB-ART-02017')).toBe('AB-ART-02018')
    expect(contentIdAfter('AB-ART-00009')).toBe('AB-ART-00010')
    expect(contentIdAfter('AB-ART-99999')).toBe('AB-ART-100000')
  })

  it('starts at AB-ART-00001 when there is no usable last ID', () => {
    for (const last of [null, undefined, '', 'AB-ART-', 'XX-1', 42]) expect(contentIdAfter(last)).toBe('AB-ART-00001')
  })
})
