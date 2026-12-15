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

describe('okres względem dzisiejszej daty', () => {
  it('przesunięcie i zakres dla każdego rodzaju okresu', async () => {
    const { periodOffset, rangeAt, rangeFor } = await import('../../src/lib/dates')
    const today = '2026-12-15' // wtorek
    expect(rangeAt('week', today, 0)).toEqual({ from: '2026-12-14', to: '2026-12-20' })
    expect(rangeAt('week', today, -1)).toEqual({ from: '2026-12-07', to: '2026-12-13' })
    expect(periodOffset('week', { from: '2026-12-07', to: '2026-12-13' }, today)).toBe(-1)
    expect(periodOffset('month', rangeFor('month', '2026-01-20'), today)).toBe(-11)
    expect(rangeAt('month', today, -11)).toEqual({ from: '2026-01-01', to: '2026-01-31' })
    expect(periodOffset('year', rangeFor('year', '2028-03-01'), today)).toBe(2)
    expect(periodOffset('day', { from: '2026-12-16', to: '2026-12-16' }, today)).toBe(1)
  })

  it('zapamiętany „ten tydzień” przechodzi na kolejny tydzień', async () => {
    const { parseStoredPeriod, resolvePeriod, toStoredPeriod } = await import('../../src/state/prefs')
    // Zapis z niedzieli 13 grudnia (bieżący tydzień: 7–13 grudnia)
    const saved = toStoredPeriod({ kind: 'week', range: { from: '2026-12-07', to: '2026-12-13' } }, '2026-12-13')
    expect(saved).toEqual({ kind: 'week', offset: 0 })
    const p = parseStoredPeriod(JSON.stringify(saved))!
    // Wtorek 15 grudnia: pokazujemy nowy tydzień
    expect(resolvePeriod(p, '2026-12-15').range).toEqual({ from: '2026-12-14', to: '2026-12-20' })
    // Stary format z konkretnymi datami traktujemy jako bieżący okres
    const old = parseStoredPeriod(JSON.stringify({ kind: 'week', range: { from: '2026-12-07', to: '2026-12-13' } }))!
    expect(resolvePeriod(old, '2026-12-15').range.from).toBe('2026-12-14')
    // Własny zakres pozostaje bez zmian
    const custom = parseStoredPeriod(JSON.stringify({ kind: 'custom', range: { from: '2026-11-01', to: '2026-11-05' } }))!
    expect(resolvePeriod(custom, '2026-12-15').range).toEqual({ from: '2026-11-01', to: '2026-11-05' })
    expect(parseStoredPeriod('{"kind":"custom","range":{"from":"x","to":"y"}}')).toBeNull()
    expect(parseStoredPeriod('nie json')).toBeNull()
  })
})
