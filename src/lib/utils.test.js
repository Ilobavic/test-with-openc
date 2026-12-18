import { describe, it, expect } from 'vitest'
import { cn, pct, fmtBytes, startOfWeek, addDays } from '../lib/utils'

describe('utils', () => {
  it('cn joins truthy classes', () => {
    expect(cn('a', false && 'b', undefined, 'c')).toBe('a c')
  })

  it('pct computes percentage safely', () => {
    expect(pct(1, 4)).toBe(25)
    expect(pct(0, 0)).toBe(0)
  })

  it('fmtBytes formats sizes', () => {
    expect(fmtBytes(0)).toBe('0 B')
    expect(fmtBytes(1024)).toBe('1.0 KB')
  })

  it('startOfWeek returns Monday', () => {
    const d = new Date('2026-12-18T12:00:00Z') // Friday
    const s = startOfWeek(d)
    expect(s.getDay()).toBe(1)
    expect(addDays(s, 6).getDay()).toBe(0)
  })
})
