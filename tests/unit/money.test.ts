import { describe, expect, it } from 'vitest'
import { convertMinor, divideMinor, formatMoney, minorToInput, parseAmount, RATE_SCALE, sumMinor } from '../../src/lib/money'

describe('parseAmount', () => {
  it('parsuje polski i angielski format', () => {
    expect(parseAmount('12,50')).toBe(1250)
    expect(parseAmount('12.5')).toBe(1250)
    expect(parseAmount('1 234,56')).toBe(123456)
    expect(parseAmount('0,01')).toBe(1)
    expect(parseAmount('7')).toBe(700)
    expect(parseAmount('7,')).toBe(700)
    expect(parseAmount('12 zł')).toBe(1200)
  })
  it('odrzuca nieprawidłowe dane', () => {
    expect(parseAmount('')).toBeNull()
    expect(parseAmount('abc')).toBeNull()
    expect(parseAmount('1,234')).toBeNull() // trzy miejsca po przecinku
    expect(parseAmount('1.2.3')).toBeNull()
    expect(parseAmount('-5')).toBeNull()
    expect(parseAmount('1e5')).toBeNull()
    expect(parseAmount('99999999999999999999')).toBeNull()
  })
  it('obsługuje wartości ujemne tylko na żądanie', () => {
    expect(parseAmount('-5,25', 2, true)).toBe(-525)
  })
  it('obsługuje waluty bez części dziesiętnej', () => {
    expect(parseAmount('150', 0)).toBe(150)
    expect(parseAmount('1.5', 0)).toBeNull()
  })
})

describe('arytmetyka bez błędów zaokrągleń', () => {
  it('0,10 + 0,20 = 0,30 dokładnie', () => {
    const sum = sumMinor([parseAmount('0,10')!, parseAmount('0,20')!])
    expect(sum).toBe(30)
    expect(minorToInput(sum)).toBe('0,30')
  })
  it('suma wielu groszy', () => {
    const values = Array.from({ length: 1000 }, () => parseAmount('0,01')!)
    expect(sumMinor(values)).toBe(1000)
  })
  it('dzielenie z zaokrągleniem połówek od zera', () => {
    expect(divideMinor(1000, 3)).toBe(333)
    expect(divideMinor(1001, 2)).toBe(501)
    expect(divideMinor(-1001, 2)).toBe(-501)
  })
})

describe('formatMoney', () => {
  it('formatuje w polskim stylu', () => {
    const s = formatMoney(123456, 'PLN').replace(/\s/g, ' ')
    expect(s).toBe('1 234,56 zł')
    expect(formatMoney(-500, 'PLN').replace(/\s/g, ' ')).toBe('-5,00 zł')
    expect(formatMoney(500, 'PLN', { sign: 'always' }).replace(/\s/g, ' ')).toBe('+5,00 zł')
  })
  it('nie traci precyzji dla dużych kwot', () => {
    expect(formatMoney(900719925474099, 'PLN').replace(/\s/g, '')).toBe('9007199254740,99zł')
  })
})

describe('convertMinor', () => {
  const rates = { EUR: 4.25 * RATE_SCALE, JPY: Math.round(0.0271 * RATE_SCALE) }
  it('przelicza na walutę bazową', () => {
    expect(convertMinor(1000, 'EUR', 'PLN', rates, 'PLN')).toBe(4250) // 10 EUR = 42,50 PLN
  })
  it('przelicza z bazowej na obcą z zaokrągleniem', () => {
    expect(convertMinor(1000, 'PLN', 'EUR', rates, 'PLN')).toBe(235) // 10 / 4.25 = 2.3529
  })
  it('uwzględnia różną liczbę miejsc dziesiętnych', () => {
    expect(convertMinor(1000, 'JPY', 'PLN', rates, 'PLN')).toBe(2710) // 1000 JPY = 27,10 PLN
  })
  it('zwraca null przy braku kursu', () => {
    expect(convertMinor(100, 'USD', 'PLN', rates, 'PLN')).toBeNull()
  })
  it('ta sama waluta bez zmian', () => {
    expect(convertMinor(12345, 'PLN', 'PLN', {}, 'PLN')).toBe(12345)
  })
})
