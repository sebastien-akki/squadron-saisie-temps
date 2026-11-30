import { useEffect, useMemo, useState } from 'react'
import type { ProjectRef, TimeEntry } from '@shared/types'
import { DAY_LABELS, addWeeks, monthName, mondayOf, parseISODate, toISODate, weekDates } from '@shared/dates'
import { formatNumber } from '@shared/format'
import { L } from '@shared/i18n'

function dayClass(t: number): string {
  if (t <= 0) return 'tot-zero'
  if (Math.abs(t - 1) < 1e-6) return 'tot-green'
  return t < 1 ? 'tot-amber' : 'tot-red'
}

export default function Month({ onOpenWeek }: { onOpenWeek: (weekStart: string) => void }): JSX.Element {
  const [first, setFirst] = useState(() => {
    const d = new Date()
    return new Date(d.getFullYear(), d.getMonth(), 1)
  })
  const [entries, setEntries] = useState<TimeEntry[]>([])
  const [projects, setProjects] = useState<ProjectRef[]>([])

  const weeks = useMemo(() => {
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0)
    const list: string[] = []
    for (let w = mondayOf(first); w <= mondayOf(last); w = addWeeks(w, 1)) list.push(w)
    return list.filter((w) => weekDates(w).some((iso) => parseISODate(iso).getMonth() === first.getMonth()))
  }, [first])

  useEffect(() => {
    window.api.referentiel.get().then((r) => setProjects(r.projects))
  }, [])
  useEffect(() => {
    window.api.entries.range(weeks[0], weeks[weeks.length - 1]).then(setEntries)
  }, [weeks])

  const inMonth = (iso: string): boolean => parseISODate(iso).getMonth() === first.getMonth()

  const { byDate, byProject, total } = useMemo(() => {
    const byDate = new Map<string, number>()
    const byProject = new Map<string, { total: number; subjects: Map<string, number> }>()
    let total = 0
    for (const e of entries) {
      weekDates(e.weekStart).forEach((iso, i) => {
        const v = e.days[i]
        if (!v || !inMonth(iso)) return
        byDate.set(iso, (byDate.get(iso) ?? 0) + v)
        const p = byProject.get(e.projectCode) ?? { total: 0, subjects: new Map() }
        p.total += v
        const subject = e.subject || L('(sans sujet)', '(no subject)')
        p.subjects.set(subject, (p.subjects.get(subject) ?? 0) + v)
        byProject.set(e.projectCode, p)
        total += v
      })
    }
    return { byDate, byProject, total }
  }, [entries, first])

  const label = (code: string): [string, string] => {
    const p = projects.find((x) => x.projectCode === code)
    return p ? [p.client, p.project] : ['', code || L('Sans projet', 'No project')]
  }
  const workdays = weeks.flatMap(weekDates).filter(inMonth)
  const today = toISODate(new Date())
  const notFull = workdays.filter((d) => d <= today && Math.abs((byDate.get(d) ?? 0) - 1) > 1e-6).length
  const shift = (n: number): void => setFirst(new Date(first.getFullYear(), first.getMonth() + n, 1))

  return (
    <div className="page">
      <div className="pageHead">
        <h1>{L('Mois', 'Month')}</h1>
        <div className="weekNav">
          <button className="icon" aria-label={L('Mois précédent', 'Previous month')} onClick={() => shift(-1)}>‹</button>
          <span className="label">
            {monthName(first)} {first.getFullYear()}
          </span>
          <button className="icon" aria-label={L('Mois suivant', 'Next month')} onClick={() => shift(1)}>›</button>
          <button
            className="ghost"
            onClick={() => {
              const d = new Date()
              setFirst(new Date(d.getFullYear(), d.getMonth(), 1))
            }}
          >
            {L('Ce mois-ci', 'This month')}
          </button>
        </div>
      </div>

      <section className="card">
        <div className="monthGrid">
          {DAY_LABELS.map((d) => (
            <div key={d} className="monthHead">{d}</div>
          ))}
          {weeks.flatMap((w) =>
            weekDates(w).map((iso) => {
              const t = byDate.get(iso) ?? 0
              return inMonth(iso) ? (
                <button
                  key={iso}
                  className={`monthDay ${iso === today ? 'today' : ''}`}
                  title={L('Ouvrir la semaine', 'Open the week')}
                  onClick={() => onOpenWeek(w)}
                >
                  <span className="num">{parseISODate(iso).getDate()}</span>
                  <span className={`tot ${dayClass(t)}`}>{t ? formatNumber(t) : '·'}</span>
                </button>
              ) : (
                <div key={iso} className="monthDay out" />
              )
            })
          )}
        </div>
        <p className="hint">
          {L(
            <>{formatNumber(total)} j saisis sur {workdays.length} jours ouvrés · {notFull} jour(s) passé(s) pas à 1.</>,
            <>{formatNumber(total)} d entered over {workdays.length} working days · {notFull} past day(s) not at 1.</>
          )}
        </p>
      </section>

      <section className="card">
        <h3>{L('Synthèse du mois', 'Month summary')}</h3>
        {byProject.size === 0 && <p className="hint">{L('Aucune saisie ce mois-ci.', 'No entry this month.')}</p>}
        {[...byProject.entries()]
          .sort((a, b) => b[1].total - a[1].total)
          .map(([code, p]) => {
            const [client, project] = label(code)
            return (
              <details key={code} className="sumProject">
                <summary>
                  <span className="sumLabel">
                    <span className="client">{client}</span> {project}
                  </span>
                  <span className="sumTotal">{formatNumber(p.total)} {L('j', 'd')}</span>
                </summary>
                {[...p.subjects.entries()]
                  .sort((a, b) => b[1] - a[1])
                  .map(([s, v]) => (
                    <div key={s} className="sumSubject">
                      <span>{s}</span>
                      <span>{formatNumber(v)}</span>
                    </div>
                  ))}
              </details>
            )
          })}
      </section>
    </div>
  )
}
