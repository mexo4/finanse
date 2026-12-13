import { expect, test, type Page } from '@playwright/test'

const norm = (s: string | null) => (s ?? '').replace(/[\s  ]/g, '')

// Każdy test dostaje nowy, izolowany kontekst przeglądarki (pusta IndexedDB i localStorage).
async function fresh(page: Page) {
  if (process.env.E2E_DEBUG) page.on('console', (m) => console.log('CONSOLE', m.type(), m.text()))
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Pulpit' })).toBeVisible()
}

async function openAdd(page: Page) {
  const isMobile = (page.viewportSize()?.width ?? 1000) < 1024
  await page.getByTestId(isMobile ? 'add-tx' : 'add-tx-desktop').click()
  await expect(page.getByRole('dialog')).toBeVisible()
}

async function addTx(page: Page, o: { type?: 'Wydatek' | 'Przychód' | 'Przelew'; amount: string; account?: string; to?: string; title?: string; category?: string }) {
  await openAdd(page)
  const dlg = page.getByRole('dialog')
  if (o.type) await dlg.getByRole('tab', { name: o.type }).click()
  await dlg.getByTestId('tx-amount').fill(o.amount)
  if (o.account) await dlg.getByTestId('tx-account').selectOption({ label: o.account })
  if (o.to) await dlg.getByTestId('tx-to-account').selectOption({ label: o.to })
  if (o.category) await dlg.getByRole('radio', { name: o.category }).click()
  if (o.title) await dlg.getByTestId('tx-title').fill(o.title)
  await dlg.getByTestId('tx-save').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

async function goto(page: Page, path: string) {
  await page.goto(`/#${path}`)
}

async function accountBalance(page: Page, name: string): Promise<string> {
  await goto(page, '/konta')
  const row = page.getByTestId('account-row').filter({ hasText: name })
  return norm(await row.locator('.bal').textContent())
}

test('konto, przychód, wydatek, przelew, edycja, usunięcie i trwałość po odświeżeniu', async ({ page }) => {
  await fresh(page)

  // 1. Konto z saldem początkowym
  await goto(page, '/konta')
  await page.getByTestId('add-account').click()
  await page.getByTestId('account-name').fill('Bank testowy')
  await page.getByTestId('account-opening').fill('1000')
  await page.getByTestId('account-save').click()
  expect(await accountBalance(page, 'Bank testowy')).toBe('1000,00zł')

  // 2. Przychód zwiększa saldo
  await addTx(page, { type: 'Przychód', amount: '250,50', account: 'Bank testowy (PLN)', category: 'Kieszonkowe' })
  expect(await accountBalance(page, 'Bank testowy')).toBe('1250,50zł')

  // 3. Wydatek zmniejsza saldo
  await addTx(page, { type: 'Wydatek', amount: '100', account: 'Bank testowy (PLN)', category: 'Transport', title: 'Bilet miesięczny' })
  expect(await accountBalance(page, 'Bank testowy')).toBe('1150,50zł')

  // 4. Przelew między kontami – bez wpływu na przychody i wydatki
  await addTx(page, { type: 'Przelew', amount: '200', account: 'Bank testowy (PLN)', to: 'Główne (PLN)' })
  expect(await accountBalance(page, 'Bank testowy')).toBe('950,50zł')
  expect(await accountBalance(page, 'Główne')).toBe('200,00zł')
  expect(norm(await page.getByTestId('accounts-total').textContent())).toBe('1150,50zł')
  await goto(page, '/')
  expect(norm(await page.getByTestId('stat-income').locator('.v').textContent())).toBe('250,50zł')
  expect(norm(await page.getByTestId('stat-expense').locator('.v').textContent())).toBe('100,00zł')
  expect(norm(await page.getByTestId('stat-net').locator('.v').textContent())).toBe('+150,50zł')

  // 5. Edycja i usunięcie transakcji przelicza saldo
  await goto(page, '/transakcje')
  await page.getByTestId('tx-row').filter({ hasText: 'Bilet miesięczny' }).click()
  await page.getByTestId('tx-edit').click()
  await page.getByTestId('tx-amount').fill('150')
  await page.getByTestId('tx-save').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await accountBalance(page, 'Bank testowy')).toBe('900,50zł')

  await goto(page, '/transakcje')
  await page.getByTestId('tx-row').filter({ hasText: 'Bilet miesięczny' }).click()
  await page.getByTestId('tx-delete').click()
  await page.getByTestId('confirm-ok').click()
  expect(await accountBalance(page, 'Bank testowy')).toBe('1050,50zł')

  // 8. Odświeżenie bez utraty danych
  await page.reload()
  expect(await accountBalance(page, 'Bank testowy')).toBe('1050,50zł')
  await goto(page, '/transakcje')
  await expect(page.getByTestId('tx-row')).toHaveCount(2)
})

test('odporność na nieprawidłowe dane w formularzu', async ({ page }) => {
  await fresh(page)
  await openAdd(page)
  const dlg = page.getByRole('dialog')
  await dlg.getByTestId('tx-amount').fill('0')
  await dlg.getByTestId('tx-save').click()
  await expect(dlg.getByRole('alert')).toContainText('kwotę')
  await dlg.getByTestId('tx-amount').fill('12,345')
  await dlg.getByTestId('tx-save').click()
  await expect(dlg.getByRole('alert')).toBeVisible()
  await dlg.getByTestId('tx-amount').fill('12,34')
  await dlg.getByTestId('tx-date').fill('')
  await dlg.getByTestId('tx-save').click()
  await expect(dlg.getByRole('alert')).toContainText('datę')
})

test('raporty reagują na zmianę zakresu dat', async ({ page }) => {
  await fresh(page)
  await addTx(page, { amount: '40', category: 'Transport', title: 'Dziś' })
  await goto(page, '/raporty')
  await expect(page.getByText('Struktura według kategorii')).toBeVisible()
  await expect(page.locator('.slice-row').filter({ hasText: 'Transport' })).toBeVisible()
  // Poprzedni miesiąc – brak danych
  await page.getByRole('button', { name: 'Poprzedni okres' }).click()
  await expect(page.getByText('Brak danych w wybranym okresie.')).toBeVisible()
  // Rok – dane wracają
  await page.getByRole('tab', { name: 'Rok' }).click()
  await expect(page.locator('.slice-row').filter({ hasText: 'Transport' })).toBeVisible()
})

test('płatność cykliczna nie tworzy duplikatów', async ({ page }) => {
  await fresh(page)
  await goto(page, '/cykliczne')
  await page.getByTestId('add-recurring').click()
  const dlg = page.getByRole('dialog')
  await dlg.getByTestId('recurring-title').fill('Abonament testowy')
  await dlg.getByTestId('recurring-amount').fill('29,99')
  await dlg.getByRole('radio', { name: 'Subskrypcje' }).click()
  // Start 3 miesiące temu z uwzględnieniem zaległych terminów
  const start = await page.evaluate(() => {
    const d = new Date()
    d.setMonth(d.getMonth() - 3)
    return d.toISOString().slice(0, 10)
  })
  await dlg.locator('input[type="date"]').first().fill(start)
  await dlg.getByText('Uwzględnij także terminy przeszłe').click()
  await dlg.getByTestId('recurring-save').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await goto(page, '/transakcje')
  const count = await page.getByTestId('tx-row').filter({ hasText: 'Abonament testowy' }).count()
  expect(count).toBeGreaterThanOrEqual(3)
  // Wielokrotne przeładowanie aplikacji nie dubluje operacji
  await page.reload()
  await page.reload()
  await goto(page, '/transakcje')
  await expect(page.getByTestId('tx-row').filter({ hasText: 'Abonament testowy' })).toHaveCount(count)
})

test('eksport i import kopii zapasowej', async ({ page }) => {
  await fresh(page)
  await addTx(page, { amount: '12,34', category: 'Transport', title: 'Do kopii' })
  await goto(page, '/ustawienia')
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-json').click()])
  const path = await download.path()
  // Usunięcie wszystkich danych
  await page.getByTestId('wipe-all').click()
  await page.getByRole('dialog').locator('input').fill('USUŃ')
  await page.getByTestId('confirm-ok').click()
  await goto(page, '/transakcje')
  await expect(page.getByTestId('tx-row')).toHaveCount(0)
  // Import z zastąpieniem
  await goto(page, '/ustawienia')
  await page.getByTestId('import-file').setInputFiles(path!)
  await page.getByTestId('import-replace').click()
  await page.getByRole('dialog').last().locator('input').fill('ZASTĄP')
  await page.getByTestId('confirm-ok').click()
  await goto(page, '/transakcje')
  await expect(page.getByTestId('tx-row').filter({ hasText: 'Do kopii' })).toHaveCount(1)
  // Uszkodzony plik jest odrzucany
  await goto(page, '/ustawienia')
  await page.getByTestId('import-file').setInputFiles({ name: 'zly.json', mimeType: 'application/json', buffer: Buffer.from('{"app":"inna"}') })
  await expect(page.getByText('Nie można zaimportować pliku')).toBeVisible()
})

test('układ bez poziomego przewijania na wszystkich ekranach', async ({ page }) => {
  await fresh(page)
  await addTx(page, { amount: '1234567,89', category: 'Transport', title: 'Bardzo długi tytuł transakcji sprawdzający zawijanie tekstu' })
  await goto(page, '/ustawienia')
  await page.getByRole('button', { name: 'Dodaj demo' }).click()
  await expect(page.getByRole('button', { name: 'Usuń demo' })).toBeVisible()
  for (const p of ['/', '/transakcje', '/konta', '/raporty', '/kategorie', '/cykliczne', '/budzety', '/ustawienia', '/synchronizacja']) {
    await goto(page, p)
    await page.waitForLoadState('networkidle')
    await page.waitForTimeout(600)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow, `poziome przewijanie na ${p}`).toBeLessThanOrEqual(0)
  }
})

test('brak konfiguracji Supabase jest jasno komunikowany', async ({ page }) => {
  await fresh(page)
  await goto(page, '/synchronizacja')
  await expect(page.getByText('Synchronizacja nie jest skonfigurowana')).toBeVisible()
  await expect(page.getByTestId('sync-status')).toHaveText('Tylko lokalnie')
})

test('działanie offline po pierwszym uruchomieniu', async ({ page, context }) => {
  await fresh(page)
  // Czekamy, aż service worker przejmie kontrolę i zapisze zasoby w cache.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await page.reload()
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Pulpit' })).toBeVisible()
  await addTx(page, { amount: '5', category: 'Transport', title: 'Offline' })
  await goto(page, '/transakcje')
  await expect(page.getByTestId('tx-row').filter({ hasText: 'Offline' })).toHaveCount(1)
  await context.setOffline(false)
})
