import { HashRouter, Route, Routes, Navigate } from 'react-router-dom'
import { DataProvider } from './state/data'
import { ConfirmProvider, ToastProvider } from './components/ui'
import { TxEditorProvider } from './components/TxEditor'
import { Layout } from './components/Layout'
import { UpdatePrompt } from './components/InstallHint'
import Dashboard from './pages/Dashboard'
import Transactions from './pages/Transactions'
import Accounts, { AccountDetail } from './pages/Accounts'
import Categories from './pages/Categories'
import Reports from './pages/Reports'
import RecurringPage from './pages/Recurring'
import Budgets from './pages/Budgets'
import SettingsPage from './pages/Settings'
import SyncPage from './pages/Sync'
import TemplatesPage from './pages/Templates'
import RulesPage from './pages/Rules'
import BankImport from './pages/BankImport'
import Advanced from './pages/Advanced'
import FlowsPage from './pages/Flows'
import GoalsPage from './pages/Goals'
import DebtsPage from './pages/Debts'
import CalendarPage from './pages/Calendar'
import ReportPage from './pages/Report'
import AddLink from './pages/AddLink'
import CustomReportsPage, { ReportBuilderPage } from './pages/CustomReports'
import HistoryPage from './pages/HistoryPage'
import WordsPage from './pages/Words'
import AppearancePage from './pages/Appearance'

/**
 * HashRouter: adresy w postaci /#/konta działają na GitHub Pages także po odświeżeniu strony
 * (serwer zawsze dostaje index.html), bez dodatkowych przekierowań 404.
 */
export default function App() {
  return (
    <ToastProvider>
      <ConfirmProvider>
        <DataProvider>
          <HashRouter>
            <TxEditorProvider>
              <UpdatePrompt />
              <Routes>
                <Route element={<Layout />}>
                  <Route index element={<Dashboard />} />
                  <Route path="transakcje" element={<Transactions />} />
                  <Route path="konta" element={<Accounts />} />
                  <Route path="konta/:id" element={<AccountDetail />} />
                  <Route path="kategorie" element={<Categories />} />
                  <Route path="raporty" element={<Reports />} />
                  <Route path="cykliczne" element={<RecurringPage />} />
                  <Route path="budzety" element={<Budgets />} />
                  <Route path="szablony" element={<TemplatesPage />} />
                  <Route path="reguly" element={<RulesPage />} />
                  <Route path="import" element={<BankImport />} />
                  <Route path="zaawansowane" element={<Advanced />} />
                  <Route path="przeplywy" element={<FlowsPage />} />
                  <Route path="cele" element={<GoalsPage />} />
                  <Route path="dlugi" element={<DebtsPage />} />
                  <Route path="kalendarz" element={<CalendarPage />} />
                  <Route path="raport" element={<ReportPage />} />
                  <Route path="dodaj" element={<AddLink />} />
                  <Route path="moje-raporty" element={<CustomReportsPage />} />
                  <Route path="moje-raporty/:id" element={<ReportBuilderPage />} />
                  <Route path="historia" element={<HistoryPage />} />
                  <Route path="slownik" element={<WordsPage />} />
                  <Route path="wyglad" element={<AppearancePage />} />
                  <Route path="ustawienia" element={<SettingsPage />} />
                  <Route path="synchronizacja" element={<SyncPage />} />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Route>
              </Routes>
            </TxEditorProvider>
          </HashRouter>
        </DataProvider>
      </ConfirmProvider>
    </ToastProvider>
  )
}
