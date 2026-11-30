import { useEffect, useState } from 'react'
import Saisie from './pages/Saisie'
import ExportPage from './pages/Export'
import ImportPage from './pages/Import'
import Settings from './pages/Settings'
import Month from './pages/Month'
import QuickTimer from './pages/QuickTimer'
import { Modal } from './components/Modal'
import type { TrayAction } from './bridge'
import { L } from '@shared/i18n'

type Page = 'saisie' | 'month' | 'export' | 'import' | 'settings'

export default function App(): JSX.Element {
  const [page, setPage] = useState<Page>('saisie')
  const [openWeek, setOpenWeek] = useState<string>('')
  const [refreshSignal, setRefreshSignal] = useState(0)
  const [quickTimer, setQuickTimer] = useState(false)
  const [version, setVersion] = useState('')

  useEffect(() => {
    const act = (action: TrayAction | null): void => {
      if (action?.type === 'quick-timer') setQuickTimer(true)
      else if (action?.type === 'refresh') setRefreshSignal((n) => n + 1)
    }
    window.api.app.version().then(setVersion).catch(() => {})
    // The Squadron menu may have asked for the quick timer before the page loaded.
    window.api.app.pending().then(act).catch(() => {})
    return window.api.onTrayAction(act)
  }, [])

  const nav = (id: Page, ic: string, label: string): JSX.Element => (
    <button className={`navItem ${page === id ? 'active' : ''}`} onClick={() => setPage(id)}>
      <span className="ic">{ic}</span>
      {label}
    </button>
  )

  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="brand">
          <span className="dot" />
          {L('Saisie de temps', 'Time sheet')}
        </div>
        {nav('saisie', '🗓️', L('Saisie', 'Entries'))}
        {nav('month', '📅', L('Mois', 'Month'))}
        {nav('export', '🚀', L('Export hebdo', 'Weekly export'))}
        {nav('import', '⬇️', L('Import timesheet', 'Timesheet import'))}
        {nav('settings', '⚙️', L('Paramètres', 'Settings'))}
        <div className="spacer" />
        <div className="foot">{version ? `v${version}` : ''} — Akki</div>
      </aside>

      <main className="main">
        {page === 'saisie' && <Saisie refreshSignal={refreshSignal} openWeek={openWeek} />}
        {page === 'month' && (
          <Month
            onOpenWeek={(w) => {
              setOpenWeek(w)
              setPage('saisie')
            }}
          />
        )}
        {page === 'export' && <ExportPage />}
        {page === 'import' && <ImportPage />}
        {page === 'settings' && <Settings />}
      </main>

      {quickTimer && (
        <Modal title={L('Démarrer un chrono', 'Start a timer')} onClose={() => setQuickTimer(false)}>
          <QuickTimer
            onClose={() => {
              setQuickTimer(false)
              setRefreshSignal((n) => n + 1)
            }}
          />
        </Modal>
      )}
    </div>
  )
}
