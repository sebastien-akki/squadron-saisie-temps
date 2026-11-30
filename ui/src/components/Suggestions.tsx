import { useEffect, useState } from 'react'
import type { AppConfig, ProjectRef, TimeEntry, WeekDays } from '@shared/types'
import { DAY_LABELS, toISODate, weekDates } from '@shared/dates'
import { formatNumber } from '@shared/format'
import { L, lang } from '@shared/i18n'
import { elapsedToValue, roundToStep } from '@shared/timer'
import type { CalendarEvent, SquadronWeek } from '../bridge'

export function uid(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
}

export async function addToWeek(weekStart: string, entries: TimeEntry[], projectCode: string, subject: string, days: number[], step: number): Promise<void> {
  const line = entries.find((e) => e.weekStart === weekStart && e.projectCode === projectCode && e.subject === subject)
  const next: TimeEntry = line
    ? { ...line, days: line.days.map((v, i) => (days[i] > 0 ? roundToStep(v + days[i], step) : v)) as WeekDays }
    : { id: uid(), weekStart, projectCode, subject, days: [...days] as WeekDays }
  await window.api.entries.upsert(next)
}

function dayCells(days: number[]): JSX.Element[] {
  return days.map((v, i) => (
    <span key={i} className="sugDay" title={DAY_LABELS[i]}>
      {v ? formatNumber(v) : '·'}
    </span>
  ))
}

export function Suggestions({
  weekStart,
  entries,
  projects,
  config,
  refreshSignal,
  onChanged
}: {
  weekStart: string
  entries: TimeEntry[]
  projects: ProjectRef[]
  config: AppConfig | null
  refreshSignal: number
  onChanged: () => void
}): JSX.Element | null {
  const [agents, setAgents] = useState<SquadronWeek | null>(null)
  const [events, setEvents] = useState<CalendarEvent[] | null>(null)
  const [eventProject, setEventProject] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [open, setOpen] = useState(true)
  const step = config?.minStep ?? 0.0125
  const name = (code: string): string => {
    const p = projects.find((x) => x.projectCode === code)
    return p ? `${p.client} · ${p.project}` : code
  }

  useEffect(() => {
    setEvents(null)
    window.api.squadron.week(weekStart).then(setAgents).catch((e) => setError(e.message))
  }, [weekStart, refreshSignal, entries.length])

  async function loadEvents(): Promise<void> {
    setError('')
    try {
      setEvents(await window.api.calendar.week(weekStart))
    } catch (e) {
      const m = (e as Error).message
      setError(/insufficient|scope|403/i.test(m) ? L('Reconnectez Google (Paramètres) pour autoriser la lecture de l’agenda.', 'Reconnect Google (Settings) to allow reading the calendar.') : m)
    }
  }

  const dates = weekDates(weekStart)
  const meetings = (events ?? [])
    .filter((e) => e.start?.dateTime && e.end?.dateTime)
    .filter((e) => !e.attendees?.some((a) => a.self && a.responseStatus === 'declined'))
    .map((e) => {
      const start = new Date(e.start!.dateTime!)
      const minutes = (new Date(e.end!.dateTime!).getTime() - start.getTime()) / 60000
      const day = dates.indexOf(toISODate(start))
      return { id: e.id, title: e.summary || '(sans titre)', start, minutes, day }
    })
    .filter((m) => m.day >= 0 && m.minutes > 0)

  const suggestions = agents?.suggestions ?? []
  if (!config) return null

  return (
    <section className="card suggestions">
      <div className="cardHead">
        <h3>
          <button className="ghost icon" onClick={() => setOpen(!open)} title={open ? L('Replier', 'Collapse') : L('Déplier', 'Expand')} aria-label={open ? L('Replier', 'Collapse') : L('Déplier', 'Expand')}>
            {open ? '▾' : '▸'}
          </button>{' '}
          {L('À imputer cette semaine', 'To charge this week')}
        </h3>
        {events === null && open && (
          <button className="ghost" onClick={loadEvents}>
            {L('Charger mes réunions', 'Load my meetings')}
          </button>
        )}
      </div>
      {open && (
        <>
          {error && <p className="hint error">{error}</p>}
          <h4>{L('Temps de vos agents Squadron', 'Your Squadron agents’ time')}</h4>
          {suggestions.length === 0 && <p className="hint">{L('Rien à proposer pour cette semaine.', 'Nothing to suggest for this week.')}</p>}
          {suggestions.map((s) => (
            <div className="sugRow" key={`${s.projectCode}|${s.subject}`}>
              <span className="sugLabel">
                <span className="client">{name(s.projectCode)}</span>
                {s.subject} <span className="hint">· {Math.round(s.minutes)} {L('min d’agents', 'min of agent time')}</span>
              </span>
              {dayCells(s.days)}
              <button
                onClick={async () => {
                  await window.api.squadron.apply(weekStart, s.projectCode, s.subject, s.days)
                  onChanged()
                }}
              >
                {L('Ajouter', 'Add')}
              </button>
            </div>
          ))}
          {(agents?.unmapped ?? []).map((u) => (
            <p className="hint" key={u.project}>
              {L(
                <>{u.minutes} min d’agents sur « {u.name || 'projet inconnu'} », sans projet de timesheet : associez-le dans Paramètres.</>,
                <>{u.minutes} min of agent time on “{u.name || 'unknown project'}”, with no timesheet project: map it in Settings.</>
              )}
            </p>
          ))}

          {events !== null && (
            <>
              <h4>{L('Réunions (Google Agenda)', 'Meetings (Google Calendar)')}</h4>
              {meetings.length === 0 && <p className="hint">{L('Aucune réunion cette semaine.', 'No meeting this week.')}</p>}
              {meetings.map((m) => {
                const days = [0, 0, 0, 0, 0]
                days[m.day] = elapsedToValue(m.minutes * 60000, config.hoursPerDay, step)
                const code = eventProject[m.id] ?? ''
                return (
                  <div className="sugRow" key={m.id}>
                    <span className="sugLabel">
                      <span className="client">
                        {DAY_LABELS[m.day]} {m.start.toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' })} · {Math.round(m.minutes)} min
                      </span>
                      {m.title}
                    </span>
                    <select value={code} onChange={(e) => setEventProject({ ...eventProject, [m.id]: e.target.value })}>
                      <option value="">{L('— Projet —', '— Project —')}</option>
                      {projects.map((p) => (
                        <option key={p.projectCode} value={p.projectCode}>
                          {p.client} · {p.project}
                        </option>
                      ))}
                    </select>
                    {dayCells(days)}
                    <button
                      disabled={!code}
                      onClick={async () => {
                        await addToWeek(weekStart, entries, code, m.title, days, step)
                        onChanged()
                      }}
                    >
                      {L('Ajouter', 'Add')}
                    </button>
                  </div>
                )
              })}
            </>
          )}
        </>
      )}
    </section>
  )
}
