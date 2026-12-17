import { readFileSync } from 'node:fs'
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
  const rows = page.getByTestId('tx-row').filter({ hasText: 'Abonament testowy' })
  await expect.poll(() => rows.count()).toBeGreaterThanOrEqual(3)
  const count = await rows.count()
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
  for (const p of [
    '/', '/transakcje', '/konta', '/raporty', '/kategorie', '/cykliczne', '/budzety', '/szablony', '/reguly', '/import',
    '/zaawansowane', '/przeplywy', '/ustawienia', '/synchronizacja', '/cele', '/dlugi', '/kalendarz', '/raport',
    '/moje-raporty', '/moje-raporty/nowy', '/historia', '/slownik', '/wyglad',
  ]) {
    await goto(page, p)
    await page.waitForLoadState('networkidle')
    await page.waitForTimeout(600)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow, `poziome przewijanie na ${p}`).toBeLessThanOrEqual(0)
  }
})

test('szablon: zapis z formularza, dodawanie jednym dotknięciem i ze zmianą kwoty', async ({ page }) => {
  await fresh(page)
  await openAdd(page)
  let dlg = page.getByRole('dialog')
  await dlg.getByTestId('tx-amount').fill('8')
  await dlg.getByRole('radio', { name: 'Transport' }).click()
  await dlg.getByTestId('tx-title').fill('Bus Legnica–Lubin')
  await dlg.getByTestId('save-as-template').check()
  await dlg.getByTestId('tx-save').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  // Pulpit: kafelek szablonu – jedno dotknięcie dodaje operację
  await goto(page, '/')
  const tile = page.getByTestId('tpl-tile').filter({ hasText: 'Bus Legnica–Lubin' })
  await expect(tile).toBeVisible()
  await tile.click()
  await expect(page.getByText('Dodano: Bus Legnica–Lubin')).toBeVisible()

  // Ołówek: formularz z wypełnionymi danymi, zmiana kwoty
  await page.getByRole('button', { name: 'Zmień kwotę i dodaj: Bus Legnica–Lubin' }).click()
  dlg = page.getByRole('dialog')
  await expect(dlg.getByTestId('tx-amount')).toHaveValue('8,00')
  await expect(dlg.getByTestId('tx-title')).toHaveValue('Bus Legnica–Lubin')
  await expect(dlg.getByRole('radio', { name: 'Transport' })).toHaveAttribute('aria-checked', 'true')
  await dlg.getByTestId('tx-amount').fill('10')
  await dlg.getByTestId('tx-save').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  // Szablon dostępny także na górze formularza
  await openAdd(page)
  await page.getByRole('dialog').getByTestId('tpl-chip').first().click()
  await expect(page.getByRole('dialog').getByTestId('tx-amount')).toHaveValue('8,00')
  await page.getByRole('dialog').getByRole('button', { name: 'Zamknij' }).click()

  await goto(page, '/transakcje')
  await expect(page.getByTestId('tx-row').filter({ hasText: 'Bus Legnica–Lubin' })).toHaveCount(3)
  expect(await accountBalance(page, 'Główne')).toContain('26,00')
  await goto(page, '/szablony')
  await expect(page.getByTestId('tpl-row')).toHaveCount(1)
})

test('plusik w siatce kategorii dodaje kategorię i podkategorię', async ({ page }) => {
  await fresh(page)
  await openAdd(page)
  await page.getByTestId('cat-add').click()
  await expect(page.getByRole('dialog')).toHaveCount(2)
  await page.getByRole('dialog').last().getByTestId('category-name').fill('Bus miejski')
  await page.getByRole('dialog').last().getByTestId('category-save').click()
  await expect(page.getByRole('dialog')).toHaveCount(1)
  const dlg = page.getByRole('dialog')
  await expect(dlg.getByRole('radio', { name: 'Bus miejski' })).toHaveAttribute('aria-checked', 'true')
  // Podkategoria
  await dlg.getByTestId('subcat-add').click()
  await page.getByRole('dialog').last().getByTestId('category-name').fill('Bilet miesięczny')
  await page.getByRole('dialog').last().getByTestId('category-save').click()
  await expect(page.getByRole('dialog')).toHaveCount(1)
  await expect(dlg.getByRole('button', { name: 'Bilet miesięczny' })).toHaveClass(/on/)
  // Escape w oknie kategorii zamyka tylko je, nie formularz operacji
  await dlg.getByTestId('cat-add').click()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(1)
  await dlg.getByTestId('tx-amount').fill('99')
  await dlg.getByTestId('tx-save').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await goto(page, '/transakcje')
  await expect(page.getByTestId('tx-row').filter({ hasText: 'Bilet miesięczny' })).toHaveCount(1)
})

test('reguła i historia automatycznie dobierają kategorię', async ({ page }) => {
  await fresh(page)
  await goto(page, '/reguly')
  await page.getByTestId('rule-new').click()
  const r = page.getByRole('dialog')
  await r.getByTestId('rule-pattern').fill('bus')
  await r.getByRole('radio', { name: 'Transport' }).click()
  await r.getByTestId('rule-save').click()
  await expect(page.getByTestId('rule-row')).toHaveCount(1)

  await openAdd(page)
  const dlg = page.getByRole('dialog')
  await dlg.getByTestId('tx-amount').fill('8')
  await dlg.getByTestId('tx-title').fill('BUS nocny')
  await expect(dlg.getByTestId('auto-category')).toBeVisible()
  await expect(dlg.getByRole('radio', { name: 'Transport' })).toHaveAttribute('aria-checked', 'true')
  await dlg.getByTestId('tx-save').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  // Historia: ten sam tytuł bez reguły → ta sama kategoria; podpowiedź tytułu uzupełnia kwotę
  await addTx(page, { amount: '15', category: 'Edukacja', title: 'Kurs angielskiego' })
  await openAdd(page)
  await dlg.getByTestId('tx-title').fill('kurs')
  await dlg.getByRole('option', { name: /Kurs angielskiego/ }).click()
  await expect(dlg.getByTestId('tx-amount')).toHaveValue('15,00')
  await expect(dlg.getByRole('radio', { name: 'Edukacja' })).toHaveAttribute('aria-checked', 'true')
})

test('import wyciągu z banku (CSV) bez duplikatów przy ponownym imporcie', async ({ page }) => {
  await fresh(page)
  const csv = 'Data operacji;Opis;Kwota\n10.12.2026;Biedronka;-25,99\n11.12.2026;Przelew przychodzący;100,00\n'
  const file = { name: 'wyciag.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) }
  await goto(page, '/import')
  await page.getByTestId('bank-file').setInputFiles(file)
  await expect(page.getByTestId('bank-count')).toHaveText('2')
  await page.getByTestId('bank-import').click()
  await page.getByTestId('confirm-ok').click()
  await expect(page.getByText('Zaimportowano 2 operacji')).toBeVisible()
  await page.getByTestId('bank-file').setInputFiles(file)
  await expect(page.getByTestId('bank-count')).toHaveText('0')
  await goto(page, '/transakcje')
  await expect(page.getByTestId('tx-row')).toHaveCount(2)
  expect(await accountBalance(page, 'Główne')).toContain('74,01')
})

test('ekran Zaawansowane: prognoza, wykrywanie i zbiorcza zmiana kategorii', async ({ page }) => {
  await fresh(page)
  await addTx(page, { amount: '10', category: 'Transport', title: 'A' })
  await addTx(page, { amount: '20', category: 'Transport', title: 'B' })
  await goto(page, '/zaawansowane')
  await expect(page.getByTestId('forecast')).toBeVisible()
  await expect(page.getByTestId('recurring-detector')).toBeVisible()
  await expect(page.getByTestId('duplicates')).toBeVisible()
  await page.getByTestId('bulk-from').selectOption({ label: 'Transport' })
  await page.getByTestId('bulk-to').selectOption({ label: 'Edukacja' })
  await expect(page.getByTestId('bulk-run')).toHaveText('Przenieś 2 operacji')
  await page.getByTestId('bulk-run').click()
  await page.getByTestId('confirm-ok').click()
  await expect(page.getByText('Przeniesiono 2 operacji')).toBeVisible()
  await goto(page, '/transakcje')
  await expect(page.getByTestId('tx-row').filter({ hasText: 'Edukacja' })).toHaveCount(2)
})

test('pulpit: wybór „Suma” lub jednego konta, ukrycie salda i bieżący okres', async ({ page }) => {
  await fresh(page)
  await goto(page, '/konta')
  await page.getByTestId('add-account').click()
  await page.getByTestId('account-name').fill('Alior')
  await page.getByTestId('account-opening').fill('0')
  await page.getByTestId('account-save').click()
  await addTx(page, { type: 'Przychód', amount: '50', account: 'Alior (PLN)', category: 'Kieszonkowe' })
  await addTx(page, { type: 'Wydatek', amount: '20', account: 'Główne (PLN)', category: 'Transport', title: 'Bus' })

  await goto(page, '/')
  const hero = page.getByTestId('hero-amount')
  await expect(page.getByTestId('balance-scope')).toContainText('Suma')
  expect(norm(await hero.textContent())).toBe('30,00zł')
  expect(norm(await page.getByTestId('stat-expense').locator('.v').textContent())).toBe('20,00zł')

  // Wybór pojedynczego konta: saldo, statystyki i lista dotyczą tylko jego
  await page.getByTestId('balance-scope').click()
  const dlg = page.getByRole('dialog', { name: 'Wybierz konto' })
  await expect(dlg).toBeVisible()
  await dlg.getByTestId('scope-account').filter({ hasText: 'Alior' }).click()
  await expect(dlg).toHaveCount(0)
  await expect(page.getByTestId('balance-scope')).toContainText('Alior')
  expect(norm(await hero.textContent())).toBe('50,00zł')
  expect(norm(await page.getByTestId('stat-income').locator('.v').textContent())).toBe('50,00zł')
  expect(norm(await page.getByTestId('stat-expense').locator('.v').textContent())).toBe('0,00zł')
  await expect(page.getByTestId('tx-row').filter({ hasText: 'Bus' })).toHaveCount(0)
  // Linia „Wszystkie konta” zostaje
  expect(norm(await page.getByTestId('all-accounts').textContent())).toContain('30,00zł')

  // Wybór jest zapamiętany po ponownym otwarciu
  await page.reload()
  await expect(page.getByTestId('balance-scope')).toContainText('Alior')

  // Ukrycie salda
  await page.getByTestId('toggle-balance').click()
  await expect(hero).toContainText('••••••')
  await expect(hero).not.toContainText('50,00')
  await page.getByTestId('toggle-balance').click()
  expect(norm(await hero.textContent())).toBe('50,00zł')

  // Powrót do sumy
  await page.getByTestId('balance-scope').click()
  await page.getByTestId('scope-sum').click()
  expect(norm(await hero.textContent())).toBe('30,00zł')

  // Zakres zapamiętany w starym formacie (konkretne daty sprzed tygodnia) nie „przykleja się” –
  // pulpit pokazuje bieżący tydzień.
  await page.evaluate(() =>
    sessionStorage.setItem('finanse.period.dashboard', JSON.stringify({ kind: 'week', range: { from: '2020-01-06', to: '2020-01-12' } })),
  )
  await page.reload()
  await expect(page.getByTestId('period-label')).toHaveText('Ten tydzień')
  expect(norm(await page.getByTestId('stat-expense').locator('.v').textContent())).toBe('20,00zł')
  // Poprzedni tydzień jest zapamiętywany jako przesunięcie, nie jako daty
  await page.getByRole('button', { name: 'Poprzedni okres' }).click()
  await expect(page.getByTestId('period-label')).toHaveText('Poprzedni tydzień')
  expect(await page.evaluate(() => sessionStorage.getItem('finanse.period.dashboard'))).toBe('{"kind":"week","offset":-1}')
})

test('przepływy konta: wpłaty netto przelewami w okresie i zestawienie kont', async ({ page }) => {
  await fresh(page)
  await goto(page, '/konta')
  await page.getByTestId('add-account').click()
  await page.getByTestId('account-name').fill('Maklerskie')
  await page.getByTestId('account-opening').fill('6000')
  await page.getByTestId('account-save').click()
  await addTx(page, { type: 'Przelew', amount: '1500', account: 'Główne (PLN)', to: 'Maklerskie (PLN)' })
  await addTx(page, { type: 'Przelew', amount: '700', account: 'Główne (PLN)', to: 'Maklerskie (PLN)' })
  await addTx(page, { type: 'Przelew', amount: '200', account: 'Maklerskie (PLN)', to: 'Główne (PLN)' })

  await goto(page, '/konta')
  await page.getByTestId('account-row').filter({ hasText: 'Maklerskie' }).click()
  const flows = page.getByTestId('account-flows')
  const year = await page.evaluate(() => String(new Date().getFullYear()))
  await expect(flows.getByTestId('period-label')).toHaveText(year)
  expect(norm(await flows.getByTestId('flows-net').textContent())).toBe('+2000,00zł')
  expect(norm(await flows.getByTestId('flows-opening').textContent())).toBe('6000,00zł')
  expect(norm(await flows.getByTestId('flows-closing').textContent())).toBe('8000,00zł')
  expect(norm(await flows.getByTestId('flows-in').textContent())).toBe('2200,00zł')
  expect(norm(await flows.getByTestId('flows-out').textContent())).toBe('200,00zł')
  await expect(flows.getByTestId('flows-part')).toHaveCount(1)
  // Poprzedni rok: brak przelewów
  await flows.getByRole('button', { name: 'Poprzedni okres' }).click()
  expect(norm(await flows.getByTestId('flows-net').textContent())).toBe('0,00zł')

  // Zestawienie wszystkich kont
  await goto(page, '/konta')
  await page.getByTestId('open-flows').click()
  await expect(page.getByRole('heading', { name: 'Przepływy kont' })).toBeVisible()
  const row = page.getByTestId('flows-row').filter({ hasText: 'Maklerskie' })
  expect(norm(await row.textContent())).toContain('+2000,00zł')
  expect(norm(await page.getByTestId('flows-row').filter({ hasText: 'Główne' }).textContent())).toMatch(/[-−]2000,00zł/)
})

test('więcej ikon i kolorów: wyszukiwarka, emoji, własny kolor', async ({ page }) => {
  await fresh(page)
  await goto(page, '/kategorie')
  await page.getByTestId('add-category').click()
  const dlg = page.getByRole('dialog')
  await dlg.getByTestId('category-name').fill('Kawiarnie')
  await dlg.getByTestId('icon-search').fill('kawa')
  await expect(dlg.getByRole('radio', { name: 'coffee' })).toBeVisible()
  await expect(dlg.getByRole('radio', { name: 'dog' })).toHaveCount(0)
  await dlg.getByRole('radio', { name: 'coffee' }).click()
  await expect(dlg.getByRole('radio', { name: 'coffee' })).toHaveAttribute('aria-checked', 'true')
  await dlg.getByTestId('icon-search').fill('')
  expect(await dlg.getByRole('radiogroup', { name: 'Ikona' }).getByRole('radio').count()).toBeGreaterThan(200)
  // Własne emoji zamiast ikony
  await dlg.getByTestId('icon-emoji').fill('☕')
  await expect(dlg.getByRole('radio', { name: 'coffee' })).toHaveAttribute('aria-checked', 'false')
  // Więcej kolorów + dowolny kolor z próbnika
  expect(await dlg.getByRole('radiogroup', { name: 'Kolor' }).getByRole('radio').count()).toBeGreaterThanOrEqual(60)
  await dlg.getByTestId('color-custom').evaluate((el: HTMLInputElement) => {
    // Ustawienie wartości przez natywny setter – tak jak zrobiłby to próbnik koloru przeglądarki.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, '#123456')
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await dlg.getByTestId('category-save').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const icon = page.locator('.cat-icon.emoji', { hasText: '☕' }).first()
  await expect(icon).toBeVisible()
  await expect(icon).toHaveCSS('background-color', 'rgb(18, 52, 86)')
})

test('personalizacja: kolor akcentu, układ pulpitu i domyślny okres', async ({ page }) => {
  await fresh(page)
  await goto(page, '/ustawienia')
  await page.getByTestId('accent-green').click()
  const accent = await page.evaluate(() => document.documentElement.style.getPropertyValue('--accent'))
  expect(accent).toMatch(/^#/)
  expect(accent).not.toBe('')
  const settings = page.getByTestId('dashboard-settings')
  // Ukrycie „Wydatki w czasie” i przesunięcie „Ostatnie operacje” na górę
  await settings.getByRole('switch', { name: 'Pokaż: Wydatki w czasie' }).click({ force: true })
  for (let i = 0; i < 5; i++) await settings.getByRole('button', { name: 'Przesuń wyżej: Ostatnie operacje' }).click()
  await settings.getByTestId('dashboard-default-period').selectOption('month')

  await goto(page, '/')
  await expect(page.getByRole('heading', { name: 'Wydatki w czasie' })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Wydatki według kategorii' })).toBeVisible()
  // Okres miesięczny: etykieta „<miesiąc> <rok>”
  const label = (await page.getByTestId('period-label').textContent()) ?? ''
  expect(label).toMatch(/^\p{L}+ \d{4}$/u)
  await expect(page.getByRole('tab', { name: 'Miesiąc' })).toHaveAttribute('aria-selected', 'true')
  const order = await page.locator('.dash-grid h2').allTextContents()
  expect(order[0]).toContain('Ostatnie operacje')

  // Ustawienia przetrwają ponowne uruchomienie; przywrócenie domyślnych
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Wydatki w czasie' })).toHaveCount(0)
  await goto(page, '/ustawienia')
  await page.getByTestId('dashboard-reset').click()
  await page.getByTestId('accent-blue').click()
  await goto(page, '/')
  await expect(page.getByRole('heading', { name: 'Wydatki w czasie' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.style.getPropertyValue('--accent'))).toBe('')
})

test('szybki wpis tekstem na pulpicie i w wyszukiwarce Ctrl+K', async ({ page }) => {
  await fresh(page)
  const input = page.getByTestId('quick-entry-input')
  await input.fill('biedronka 45,20 jedzenie')
  const preview = page.getByTestId('qe-preview')
  await expect(preview).toContainText('Wydatek')
  await expect(preview).toContainText('Jedzenie')
  expect(norm(await preview.textContent())).toContain('45,20zł')
  await input.press('Enter')
  await expect(input).toHaveValue('')
  await goto(page, '/transakcje')
  await expect(page.getByTestId('tx-row').filter({ hasText: /biedronka/i })).toHaveCount(1)

  // Ctrl+K: wyszukiwanie operacji i szybki wpis
  await page.keyboard.press('Control+k')
  const pal = page.getByTestId('palette')
  await expect(pal).toBeVisible()
  await page.getByTestId('palette-input').fill('biedr')
  await expect(pal.getByTestId('palette-item').filter({ hasText: /biedronka/i })).toHaveCount(1)
  await page.getByTestId('palette-input').fill('bus 8')
  await expect(pal.getByTestId('qe-preview')).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(pal).toHaveCount(0)
  await goto(page, '/transakcje')
  await expect(page.getByTestId('tx-row').filter({ hasText: /bus/i })).toHaveCount(1)
  // Ekrany i kategorie w wynikach
  await page.keyboard.press('Control+k')
  await page.getByTestId('palette-input').fill('kalendarz')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Kalendarz' })).toBeVisible()
})

test('cel oszczędnościowy: postęp, sugerowana kwota miesięczna i historia wpłat', async ({ page }) => {
  await fresh(page)
  await goto(page, '/cele')
  await page.getByTestId('add-goal').click()
  await page.getByTestId('goal-name').fill('Wakacje')
  await page.getByTestId('goal-target').fill('3000')
  await page.getByTestId('goal-deadline').fill('2027-06-30')
  await page.getByTestId('goal-save').click()
  const card = page.getByTestId('goal-card').filter({ hasText: 'Wakacje' })
  await expect(card).toBeVisible()
  await expect(card.getByTestId('goal-per-month')).toContainText('/ mies.')
  await card.getByTestId('goal-deposit').click()
  await page.getByTestId('goal-entry-amount').fill('500')
  await page.getByTestId('goal-entry-save').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(norm(await card.textContent())).toContain('500,00złz3000,00zł')
  await expect(card.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '17')
  // Pulpit pokazuje cel
  await goto(page, '/')
  await expect(page.getByTestId('dash-goal').filter({ hasText: 'Wakacje' })).toBeVisible()
})

test('dług: spłaty częściowe, pozostała kwota i rozliczenie', async ({ page }) => {
  await fresh(page)
  await goto(page, '/dlugi')
  await page.getByTestId('add-debt').click()
  await page.getByTestId('debt-person').fill('Ania')
  await page.getByTestId('debt-amount').fill('200')
  await page.getByTestId('debt-save').click()
  const card = page.getByTestId('debt-card').filter({ hasText: 'Ania' })
  await expect(card).toBeVisible()
  expect(norm(await page.getByTestId('debt-owed-to-me').textContent())).toBe('200,00zł')
  await card.getByTestId('debt-pay').click()
  await page.getByTestId('debt-pay-amount').fill('50')
  await page.getByTestId('debt-pay-save').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(norm(await card.textContent())).toContain('Pozostało150,00zł')
  expect(norm(await page.getByTestId('debt-owed-to-me').textContent())).toBe('150,00zł')
  await card.getByRole('button', { name: 'Rozlicz' }).click()
  await expect(page.getByTestId('debt-card')).toHaveCount(0) // filtr „Otwarte”
  await page.getByRole('button', { name: 'Rozliczone' }).click()
  await expect(page.getByTestId('debt-card').filter({ hasText: 'Ania' })).toBeVisible()
})

test('budżet tygodniowy z przenoszeniem niewydanej kwoty', async ({ page }) => {
  await fresh(page)
  await addTx(page, { amount: '30', category: 'Transport', title: 'Paliwo' })
  await goto(page, '/budzety')
  await page.getByRole('tab', { name: 'Tygodniowe' }).click()
  await expect(page.getByTestId('budget-period-label')).toHaveText('Ten tydzień')
  await page.getByTestId('add-budget').click()
  await page.getByTestId('budget-category').selectOption({ label: 'Transport' })
  await page.getByTestId('budget-amount').fill('100')
  await page.getByTestId('budget-rollover').selectOption('surplus')
  await page.getByTestId('budget-save').click()
  const card = page.getByTestId('budget-card')
  await expect(card).toHaveCount(1)
  expect(norm(await card.textContent())).toContain('30,00złz100,00zł')
  await expect(card).toContainText('Co tydzień')
  // Widok miesięczny nie pokazuje limitu tygodniowego
  await page.getByRole('tab', { name: 'Miesięczne' }).click()
  await expect(page.getByTestId('budget-card')).toHaveCount(0)
})

test('kalendarz: wydatki dnia i dodawanie operacji z wybraną datą', async ({ page }) => {
  await fresh(page)
  await addTx(page, { amount: '12,50', category: 'Transport', title: 'Tramwaj' })
  await goto(page, '/kalendarz')
  const today = await page.evaluate(() => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw' }).format(new Date()))
  const cell = page.locator(`.cal-day[data-date="${today}"]`)
  await expect(cell.locator('.cal-exp')).toHaveText('−13') // zaokrąglone pełne złote w komórce
  await cell.click()
  await expect(page.getByTestId('calendar-day').getByTestId('tx-row').filter({ hasText: 'Tramwaj' })).toHaveCount(1)
  await page.locator('.cal-day:not(.out)').first().click()
  await page.getByTestId('calendar-add').click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(page.getByRole('dialog').locator('input[type="date"]')).toHaveValue(/-01$/)
})

test('raport miesięczny i roczny z porównaniem do poprzedniego roku', async ({ page }) => {
  await fresh(page)
  await addTx(page, { amount: '100', category: 'Transport', title: 'Pociąg' })
  await goto(page, '/raport')
  await expect(page.getByTestId('report')).toContainText('Raport finansowy')
  await page.getByRole('tab', { name: 'Roczny' }).click()
  const year = await page.evaluate(() => new Date().getFullYear())
  await expect(page.getByTestId('report-label')).toHaveText(String(year))
  await expect(page.getByTestId('report')).toContainText('Miesiąc po miesiącu')
  await expect(page.getByTestId('report')).toContainText('Transport')
  await expect(page.getByTestId('report').locator('section').filter({ hasText: 'Miesiąc po miesiącu' }).locator('tbody tr')).toHaveCount(12)
  await expect(page.getByTestId('report-print')).toBeVisible()
})

test('skróty: głęboki link dodawania i przytrzymanie „+”', async ({ page }) => {
  await fresh(page)
  await goto(page, '/dodaj?typ=przychod')
  const dlg = page.getByRole('dialog')
  await expect(dlg).toBeVisible()
  await expect(dlg.getByRole('tab', { name: 'Przychód' })).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Escape')
  const isMobile = (page.viewportSize()?.width ?? 1000) < 1024
  if (isMobile) {
    await page.getByTestId('add-tx').click({ button: 'right' })
    await expect(page.getByTestId('fab-menu')).toBeVisible()
    await page.getByTestId('fab-menu-item').filter({ hasText: 'Przelew' }).click()
    await expect(page.getByRole('dialog').getByRole('tab', { name: 'Przelew' })).toHaveAttribute('aria-selected', 'true')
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

test('własne raporty: kreator, porównanie okresów, przypięcie na pulpicie, eksport Excel i CSV', async ({ page }) => {
  await fresh(page)
  await addTx(page, { amount: '40', category: 'Transport', title: 'Pociąg' })
  await addTx(page, { amount: '60', category: 'Jedzenie', title: 'Biedronka' })
  await goto(page, '/moje-raporty')
  await page.getByTestId('new-report').click()
  await page.getByTestId('rb-name').fill('Moje wydatki')
  await page.getByTestId('rb-compare').selectOption('previous')
  await page.getByTestId('rb-chart-hbar').click()
  const view = page.getByTestId('report-view')
  expect(norm(await view.getByTestId('report-total').textContent())).toBe('100,00zł')
  await expect(view.getByTestId('report-table')).toContainText('Transport')
  await expect(view.getByTestId('report-table')).toContainText('Okres B')
  // Filtr kategorii zmienia wynik na żywo
  await page.getByTestId('rb-text').fill('pociąg')
  expect(norm(await view.getByTestId('report-total').textContent())).toBe('40,00zł')
  await page.getByTestId('rb-text').fill('')

  const [xlsx] = await Promise.all([page.waitForEvent('download'), page.getByTestId('rb-xlsx').click()])
  expect(xlsx.suggestedFilename()).toMatch(/\.xlsx$/)
  const bytes = readFileSync(await xlsx.path())
  expect(bytes.subarray(0, 2).toString('latin1')).toBe('PK')
  const [csv] = await Promise.all([page.waitForEvent('download'), page.getByTestId('rb-csv').click()])
  expect(csv.suggestedFilename()).toMatch(/\.csv$/)
  const text = readFileSync(await csv.path(), 'utf8')
  expect(text).toContain('Transport;40,00')
  expect(text).toContain('Pociąg')

  await page.getByText('Pokaż na pulpicie').click()
  await page.getByTestId('rb-save').click()
  await expect(page).toHaveURL(/moje-raporty\/rep_/)
  await goto(page, '/moje-raporty')
  await expect(page.getByTestId('report-card').filter({ hasText: 'Moje wydatki' })).toHaveCount(1)
  await goto(page, '/')
  await expect(page.getByTestId('dash-reports')).toContainText('Moje wydatki')

  // Gotowy wzór otwiera kreator z ustawieniami
  await goto(page, '/moje-raporty')
  await page.getByTestId('report-presets').getByRole('link', { name: 'Wydatki według dnia tygodnia' }).click()
  await expect(page.getByTestId('rb-name')).toHaveValue('Wydatki według dnia tygodnia')
  await expect(page.getByTestId('rb-group')).toHaveValue('weekday')
})

test('raport do druku: eksport do Excela i CSV', async ({ page }) => {
  await fresh(page)
  await addTx(page, { amount: '100', category: 'Transport', title: 'Pociąg' })
  await goto(page, '/raport')
  await page.getByRole('tab', { name: 'Roczny' }).click() // miesięczny domyślnie pokazuje poprzedni miesiąc
  const [xlsx] = await Promise.all([page.waitForEvent('download'), page.getByTestId('report-xlsx').click()])
  expect(xlsx.suggestedFilename()).toMatch(/^raport-.*\.xlsx$/)
  const [csv] = await Promise.all([page.waitForEvent('download'), page.getByTestId('report-csv').click()])
  const text = readFileSync(await csv.path(), 'utf8')
  expect(text).toContain('Podsumowanie')
  expect(text).toContain('# Miesiące')
  expect(text).toContain('Pociąg')
})

test('historia zmian: cofnięcie edycji i przywrócenie usuniętej operacji', async ({ page }) => {
  await fresh(page)
  await addTx(page, { amount: '10', category: 'Transport', title: 'Autobus' })
  await goto(page, '/transakcje')
  await page.getByTestId('tx-row').filter({ hasText: 'Autobus' }).click()
  await page.getByTestId('tx-edit').click()
  await page.getByTestId('tx-amount').fill('25')
  await page.getByTestId('tx-save').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByTestId('tx-row').filter({ hasText: 'Autobus' }).click()
  await expect(page.getByTestId('tx-history')).toContainText('Historia zmian (2)')
  await page.keyboard.press('Escape')

  await goto(page, '/historia')
  await expect(page.getByTestId('history-item')).toHaveCount(2)
  const upd = page.getByTestId('history-item').filter({ hasText: 'Zmieniono' }).first()
  expect(norm(await upd.textContent())).toContain('10,00zł')
  await upd.getByTestId('history-revert').click()
  await page.getByTestId('confirm-ok').click()
  await goto(page, '/transakcje')
  expect(norm(await page.getByTestId('tx-row').filter({ hasText: 'Autobus' }).textContent())).toContain('10,00')

  // Usunięcie i przywrócenie z historii
  await page.getByTestId('tx-row').filter({ hasText: 'Autobus' }).click()
  await page.getByTestId('tx-delete').click()
  await page.getByTestId('confirm-ok').click()
  await expect(page.getByTestId('tx-row').filter({ hasText: 'Autobus' })).toHaveCount(0)
  await goto(page, '/historia')
  await page.getByTestId('history-filter-delete').click()
  await page.getByTestId('history-item').first().getByTestId('history-revert').click()
  await page.getByTestId('confirm-ok').click()
  await goto(page, '/transakcje')
  await expect(page.getByTestId('tx-row').filter({ hasText: 'Autobus' })).toHaveCount(1)
})

test('słownik szybkiego wpisu: własny skrót „b” = Biedronka + Jedzenie', async ({ page }) => {
  await fresh(page)
  await goto(page, '/slownik')
  await page.getByTestId('add-word').click()
  await page.getByTestId('word-word').fill('b')
  await page.getByTestId('word-title').fill('Biedronka')
  await page.getByTestId('word-category').selectOption({ label: 'Jedzenie' })
  await page.getByTestId('word-save').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByTestId('word-row')).toHaveCount(1)
  await page.getByTestId('word-test').fill('b 45')
  await expect(page.getByTestId('qe-preview')).toContainText('Jedzenie')
  await expect(page.getByTestId('qe-preview')).toContainText('Biedronka')
  await goto(page, '/')
  await page.getByTestId('quick-entry-input').fill('b 45')
  await page.getByTestId('quick-entry-input').press('Enter')
  await goto(page, '/transakcje')
  const row = page.getByTestId('tx-row').filter({ hasText: 'Biedronka' })
  await expect(row).toHaveCount(1)
  expect(norm(await row.textContent())).toContain('45,00')
})

test('harmonogram spłat kredytu z odsetkami', async ({ page }) => {
  await fresh(page)
  await goto(page, '/dlugi')
  await page.getByTestId('add-debt').click()
  await page.getByTestId('debt-person').fill('Bank')
  await page.getByTestId('debt-amount').fill('12000')
  await page.getByText('Spłata w ratach (harmonogram z odsetkami)').click()
  await expect(page.getByTestId('plan-editor')).toBeVisible()
  await page.getByTestId('plan-rate').fill('12')
  await page.getByTestId('plan-count').fill('12')
  await expect.poll(async () => norm(await page.getByTestId('plan-preview').textContent())).toContain('1066,19')
  await page.getByTestId('debt-save').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const card = page.getByTestId('debt-card').filter({ hasText: 'Bank' })
  await expect(card.getByTestId('debt-loan')).toBeVisible()
  await card.getByTestId('debt-schedule').click()
  await expect(card.getByTestId('schedule-table').locator('tbody tr')).toHaveCount(12)
})

test('kalendarz: prognoza salda z zaplanowanymi płatnościami', async ({ page }) => {
  await fresh(page)
  await addTx(page, { type: 'Przychód', amount: '500', category: 'Kieszonkowe' })
  await goto(page, '/kalendarz')
  await expect(page.getByTestId('forecast-card')).toBeVisible()
  expect(norm(await page.getByTestId('forecast-end').textContent())).toContain('500,00zł')
  const today = await page.evaluate(() => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw' }).format(new Date()))
  await page.locator(`.cal-day[data-date="${today}"]`).click()
  expect(norm(await page.getByTestId('day-balance').textContent())).toContain('500,00zł')
})

test('wygląd: gęstość, zaokrąglenia, motyw, własne nazwy menu i dolny pasek – zapamiętane po odświeżeniu', async ({ page }) => {
  await fresh(page)
  await goto(page, '/wyglad')
  await page.getByRole('tab', { name: 'Zwarta' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-density', 'compact')
  await page.getByTestId('ap-radius').fill('4')
  expect(await page.evaluate(() => document.documentElement.style.getPropertyValue('--radius'))).toBe('4px')
  await page.getByTestId('ap-cards-glass').click()
  await expect(page.locator('html')).toHaveAttribute('data-cards', 'glass')
  await page.getByTestId('bgDark-oled').click()
  await page.getByTestId('ap-font-mono').click()
  // Własna nazwa „Pulpit” → „Start”, także w nagłówku
  await page.getByTestId('ap-name-dashboard').fill('Start')
  await page.getByTestId('ap-bottom-2').selectOption('goals')
  // Gotowy motyw i zapis własnego
  await page.getByTestId('ap-save-name').fill('Mój')
  await page.getByTestId('ap-save').click()
  await expect(page.getByTestId('ap-saved')).toHaveCount(1)
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-density', 'compact')
  await expect(page.locator('html')).toHaveAttribute('data-cards', 'glass')
  await goto(page, '/')
  await expect(page.getByRole('heading', { name: 'Start' })).toBeVisible()
  const isMobile = (page.viewportSize()?.width ?? 1000) < 1024
  if (isMobile) {
    await expect(page.getByTestId('bottom-goals')).toBeVisible()
    await page.getByTestId('nav-more').click()
    await expect(page.getByTestId('more-menu')).not.toContainText('Cele')
    await page.keyboard.press('Escape')
  } else {
    await expect(page.locator('.sidebar').getByRole('link', { name: 'Start' })).toBeVisible()
  }
  // Przywrócenie domyślnych
  await goto(page, '/wyglad')
  await page.getByTestId('ap-reset-all').click()
  await page.getByTestId('confirm-ok').click()
  await expect(page.locator('html')).not.toHaveAttribute('data-density', /.+/)
  await goto(page, '/')
  await expect(page.getByRole('heading', { name: 'Pulpit' })).toBeVisible()
})

test('podział operacji na kilka kategorii', async ({ page }) => {
  await fresh(page)
  await openAdd(page)
  const dlg = page.getByRole('dialog')
  await dlg.getByTestId('tx-amount').fill('100')
  await dlg.getByTestId('tx-title').fill('Biedronka')
  await dlg.getByTestId('split-on').click()
  const cats = dlg.getByTestId('split-cat')
  await cats.nth(0).selectOption({ index: 1 })
  await cats.nth(1).selectOption({ index: 2 })
  await dlg.getByTestId('split-amount').nth(0).fill('70')
  await dlg.getByTestId('split-amount').nth(1).fill('20')
  await expect(dlg.getByTestId('split-remaining')).toContainText('Do rozdzielenia')
  await dlg.getByTestId('tx-save').click()
  await expect(dlg.getByRole('alert')).toContainText('musi równać się')
  await dlg.getByTestId('split-amount').nth(1).fill('30')
  await expect(dlg.getByTestId('split-remaining')).toContainText('zgadza')
  await dlg.getByTestId('tx-save').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await goto(page, '/operacje')
  const row = page.getByTestId('tx-row').filter({ hasText: 'Biedronka' })
  await expect(row).toContainText('+')
  await row.click()
  await expect(page.getByTestId('tx-split-view').locator('li')).toHaveCount(2)
})

test('własny wskaźnik w raporcie: formuła z wynikiem', async ({ page }) => {
  await fresh(page)
  await addTx(page, { type: 'Przychód', amount: '1000' })
  await addTx(page, { amount: '250', category: 'Transport' })
  await goto(page, '/moje-raporty/nowy')
  await page.getByTestId('rb-period').selectOption('thisMonth')
  await page.getByTestId('rb-ind-add').click()
  await page.getByTestId('rb-ind-expr').fill('transport ÷ przychody')
  await expect(page.getByTestId('rb-ind-result')).toHaveText(/25,0\s?%/)
  await expect(page.getByTestId('indicator-value').first()).toHaveText(/25,0\s?%/)
  await page.getByTestId('rb-ind-expr').fill('transport ÷')
  await expect(page.getByTestId('rb-indicator')).toContainText('urywa')
})

test('notatka w kalendarzu i scenariusz „co jeśli” w prognozie', async ({ page }) => {
  await fresh(page)
  await goto(page, '/kalendarz')
  await page.getByTestId('note-add').click()
  await page.getByTestId('note-title').fill('Urodziny mamy — prezent')
  await page.getByTestId('note-amount').fill('200')
  await page.getByTestId('note-save').click()
  await expect(page.getByTestId('day-note').filter({ hasText: 'Urodziny mamy' })).toBeVisible()
  await expect(page.getByTestId('calendar-net')).toBeVisible()
  await page.getByTestId('scen-add').click()
  await page.getByTestId('scen-name').fill('Nowy laptop')
  await page.getByTestId('scen-amount').fill('4000')
  await page.getByTestId('scen-save').click()
  await page.getByTestId('forecast-horizon').selectOption('3')
  await expect(page.getByTestId('scenario-row')).toHaveCount(1)
  await expect(page.getByTestId('scenario-summary')).toContainText('Różnica')
  expect(norm(await page.getByTestId('scenario-summary').textContent())).toMatch(/Różnica[-−]4000,00/)
  await expect(page.getByTestId('legend-scenario')).toBeVisible()
})
