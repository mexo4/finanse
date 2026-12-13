import { describe, expect, it } from 'vitest'
import {
  addMonths, endOfWeek, isValidISODate, previousRange, rangeFor, rangeLength, shiftRange, startOfWeek, todayISO, nowTime,
} from '../../src/lib/dates'

describe('daty w strefie Europe/Warsaw', () => {
  it('dzisiejsza data zależy od czasu w Warszawie, nie UTC', () => {
    // 23:30 UTC 31.12 = 00:30 1.01 w Warszawie (zima, UTC+1)
    expect(todayISO(new Date('2026-12-31T23:30:00Z'))).toBe('2027-01-01')
    // 22:30 UTC w lipcu = 00:30 następnego dnia (lato, UTC+2)
    expect(todayISO(new Date('2026-07-14T22:30:00Z'))).toBe('2026-07-15')
    expect(nowTime(new Date('2026-07-14T22:30:00Z'))).toBe('00:30')
  })
  it('tydzień zaczyna się w poniedziałek', () => {
    expect(startOfWeek('2026-12-13')).toBe('2026-12-07') // niedziela → poniedziałek
    expect(endOfWeek('2026-12-07')).toBe('2026-12-13')
  })
  it('zmiana czasu nie psuje długości tygodnia', () => {
    const r = rangeFor('week', '2026-03-29') // tydzień ze zmianą czasu
    expect(rangeLength(r)).toBe(7)
  })
  it('dodawanie miesięcy przycina do końca miesiąca', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28')
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29')
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-15')
    expect(addMonths('2026-03-31', -1)).toBe('2026-02-28')
  })
  it('zakresy okresów i przesuwanie', () => {
    expect(rangeFor('month', '2026-02-10')).toEqual({ from: '2026-02-01', to: '2026-02-28' })
    expect(rangeFor('year', '2026-06-01')).toEqual({ from: '2026-01-01', to: '2026-12-31' })
    expect(shiftRange('month', { from: '2026-01-01', to: '2026-01-31' }, 1)).toEqual({ from: '2026-02-01', to: '2026-02-28' })
    expect(previousRange('custom', { from: '2026-01-11', to: '2026-01-20' })).toEqual({ from: '2026-01-01', to: '2026-01-10' })
  })
  it('walidacja dat', () => {
    expect(isValidISODate('2026-02-29')).toBe(false)
    expect(isValidISODate('2028-02-29')).toBe(true)
    expect(isValidISODate('2026-13-01')).toBe(false)
    expect(isValidISODate('2026-1-01')).toBe(false)
  })
})
