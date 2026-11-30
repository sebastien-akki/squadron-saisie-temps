import { useEffect, useMemo, useState } from 'react'
import type { GoogleStatus, ImportPlan, ProjectRef, TimeEntry } from '@shared/types'
import { addWeeks, dayMonth, mondayOf, weekDates, weekLabel, DAY_LABELS } from '@shared/dates'
import { formatNumber } from '@shared/format'
import { L } from '@shared/i18n'

export default function ImportPage(): JSX.Element {
  const [weekStart, setWeekStart] = useState<string>(() => mondayOf(new Date()))
  const [status, setStatus] = useState<GoogleStatus | null>(null)
  const [projects, setProjects] = useState<ProjectRef[]>([])
  const [plan, setPlan] = useState<ImportPlan | null>(null)
  const [existing, setExisting] = useState<number>(0)
  const [busy, setBusy] = useState<string>('')
  const [msg, setMsg] = useState<string>('')
  const [confirmed, setConfirmed] = useState(false)

  const dates = useMemo(() => weekDates(weekStart), [weekStart])

  useEffect(() => {
    window.api.google.status().then(setStatus)
    window.api.referentiel.get().then((r) => setProjects(r.projects))
  }, [])

  useEffect(() => {
    setPlan(null)
    setConfirmed(false)
    setMsg('')
    window.api.entries.get(weekStart).then((e) => setExisting(e.length))
  }, [weekStart])

  const byCode = useMemo(() => new Map(projects.map((p) => [p.projectCode, p])), [projects])

  const groups = useMemo(() => {
    if (!plan) return []
    const g = new Map<string, { client: string; project: string; rows: TimeEntry[] }>()
    for (const e of plan.entries) {
      const ref = byCode.get(e.projectCode)
      if (!g.has(e.projectCode))
        g.set(e.projectCode, {
          client: ref?.client ?? '?',
          project: ref?.project ?? e.projectCode,
          rows: []
        })
      g.get(e.projectCode)!.rows.push(e)
    }
    return [...g.values()].sort((a, b) => a.client.localeCompare(b.client, 'fr') || a.project.localeCompare(b.project, 'fr'))
  }, [plan, byCode])

  async function preview(): Promise<void> {
    setBusy('preview')
    setMsg('')
    try {
      setPlan(await window.api.timesheet.importPreview(weekStart))
    } catch (e) {
      setMsg(L('Erreur : ', 'Error: ') + (e as Error).message)
    }
    setBusy('')
  }

  async function apply(): Promise<void> {
    if (!plan) return
    setBusy('apply')
    setMsg('')
    try {
      const r = await window.api.timesheet.importApply(weekStart, plan.entries)
      setMsg(L(`✅ Import terminé : ${r.count} saisie(s) importée(s) (semaine remplacée).`, `✅ Import done: ${r.count} line(s) imported (week replaced).`))
      setPlan(null)
      setConfirmed(false)
      setExisting(r.count)
    } catch (e) {
      setMsg(L('Erreur : ', 'Error: ') + (e as Error).message)
    }
    setBusy('')
  }

  const total = (e: TimeEntry): number => e.days.reduce((a, b) => a + b, 0)
  const canApply = plan && plan.entries.length > 0 && confirmed

  return (
    <div className="page">
      <div className="stickyHead">
        <div className="pageHead">
          <h1>{L('Import depuis la timesheet', 'Import from the timesheet')}</h1>
          <div className="weekNav">
            <button className="icon" aria-label={L('Semaine précédente', 'Previous week')} onClick={() => setWeekStart(addWeeks(weekStart, -1))}>‹</button>
            <span className="label">{weekLabel(weekStart)}</span>
            <button className="icon" aria-label={L('Semaine suivante', 'Next week')} onClick={() => setWeekStart(addWeeks(weekStart, 1))}>›</button>
            <button className="ghost" onClick={() => setWeekStart(mondayOf(new Date()))}>{L('Cette semaine', 'This week')}</button>
          </div>
        </div>
        {msg && <div className="notice">{msg}</div>}
      </div>

      <div className="notice">
        {L(<>
        Reconstruit les saisies de la semaine à partir de la timesheet (valeurs + notes). Utile pour
        repartir d’un historique ou d’une autre machine. <b>Remplace</b> les saisies locales de la semaine.
        </>, <>
        Rebuilds the week’s lines from the timesheet (values + notes). Useful to start again from the
        history or from another computer. <b>Replaces</b> the week’s local lines.
        </>)}
      </div>

      {!status?.connected && (
        <div className="notice">{L(<>Connectez-vous à Google dans <b>Paramètres</b> avant d’importer.</>, <>Sign in to Google in <b>Settings</b> before importing.</>)}</div>
      )}

      <div className="toolbar" style={{ marginBottom: 16 }}>
        <button className="primary" disabled={!status?.connected || busy === 'preview'} onClick={preview}>
          {busy === 'preview' ? L('Lecture…', 'Reading…') : L('👁️ Lire la timesheet', '👁️ Read the timesheet')}
        </button>
      </div>

      {plan && (
        <>
          {plan.warnings.map((w, i) => (
            <div key={i} className="notice warn">⚠️ {w}</div>
          ))}

          {existing > 0 && (
            <div className="notice error">
              {L(
                <>⚠️ {existing} saisie(s) existent déjà pour cette semaine — elles seront <b>remplacées</b> par l’import.</>,
                <>⚠️ {existing} line(s) already exist for this week — the import <b>replaces</b> them.</>
              )}
            </div>
          )}

          {plan.entries.length === 0 ? (
            <div className="empty">{L('Rien trouvé dans la timesheet pour cette semaine.', 'Nothing found in the timesheet for this week.')}</div>
          ) : (
            <>
              <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>
                {L(<>{plan.entries.length} saisie(s) reconstruite(s) :</>, <>{plan.entries.length} line(s) rebuilt:</>)}
              </p>
              {groups.map((grp) => (
                <div className="projectGroup" key={grp.project}>
                  <div className="gHead">
                    <div>
                      <span className="client">{grp.client}</span>
                      <div className="project">{grp.project}</div>
                    </div>
                  </div>
                  <div className="entryRow head">
                    <div>{L('Sujet', 'Subject')}</div>
                    {DAY_LABELS.map((d, i) => (
                      <div key={d} className="day" style={{ textAlign: 'center' }}>{d} {dayMonth(dates[i])}</div>
                    ))}
                    <div className="rtotal">Total</div>
                    <div></div>
                  </div>
                  {grp.rows.map((e) => (
                    <div className="entryRow" key={e.id}>
                      <div className="subject">{e.subject}</div>
                      {e.days.map((v, i) => (
                        <div key={i} className="day" style={{ textAlign: 'center', color: v ? 'var(--text)' : 'var(--text-muted)' }}>
                          {v ? formatNumber(v) : '·'}
                        </div>
                      ))}
                      <div className="rtotal">{formatNumber(total(e))}</div>
                      <div></div>
                    </div>
                  ))}
                </div>
              ))}

              <label className="confirmRow">
                <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
                {L('Je confirme le remplacement des saisies de cette semaine par ces données.', 'I confirm replacing this week’s lines with this data.')}
              </label>
              <div className="toolbar">
                <button className="primary" disabled={!canApply || busy === 'apply'} onClick={apply}>
                  {busy === 'apply' ? L('Import…', 'Importing…') : L('⬇️ Importer (remplacer la semaine)', '⬇️ Import (replace the week)')}
                </button>
              </div>
            </>
          )}
        </>
      )}
    </div>
  )
}
