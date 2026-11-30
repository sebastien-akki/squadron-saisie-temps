import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { AppConfig, ProjectRef, TimeEntry, TimerState, WeekDays } from '@shared/types'
import { addWeeks, dayMonth, mondayOf, toISODate, weekDates, weekLabel, DAY_LABELS } from '@shared/dates'
import { formatNumber, sortSubjects } from '@shared/format'
import { L } from '@shared/i18n'
import { formatElapsed, parseDayInput } from '@shared/timer'
import { Modal } from '../components/Modal'
import { Suggestions, uid } from '../components/Suggestions'

const STEP = 0.0125
const emptyDays = (): WeekDays => [0, 0, 0, 0, 0]

function rowTotal(days: WeekDays): number {
  return days.reduce((a, b) => a + b, 0)
}

function reorderForDisplay(list: TimeEntry[]): TimeEntry[] {
  const groups = new Map<string, TimeEntry[]>()
  const order: string[] = []
  for (const e of list) {
    const key = e.projectCode || '__empty__'
    if (!groups.has(key)) {
      groups.set(key, [])
      order.push(key)
    }
    groups.get(key)!.push(e)
  }
  return order.flatMap((k) => (k === '__empty__' ? groups.get(k)! : sortSubjects(groups.get(k)!)))
}


interface RenderGroup {
  code: string
  client: string
  project: string
  rows: TimeEntry[]
  dayTotals: number[]
  subtotal: number
}

export default function Saisie({
  refreshSignal = 0,
  openWeek = ''
}: {
  refreshSignal?: number
  openWeek?: string
}): JSX.Element {
  const [weekStart, setWeekStart] = useState<string>(() => mondayOf(new Date()))
  const [projects, setProjects] = useState<ProjectRef[]>([])
  const [config, setConfig] = useState<AppConfig | null>(null)
  const [entries, setEntries] = useState<TimeEntry[]>([])
  const [activeId, setActiveId] = useState<string>('')
  const activeRowRef = useRef<HTMLDivElement | null>(null)
  const shouldScrollRef = useRef<boolean>(false)

  const [timer, setTimer] = useState<TimerState | null>(null)
  const [nowMs, setNowMs] = useState<number>(Date.now())
  const [tProject, setTProject] = useState<string>('')
  const [tSubject, setTSubject] = useState<string>('')
  const [timerMsg, setTimerMsg] = useState<string>('')
  const [askStale, setAskStale] = useState<boolean>(false)
  const staleAskedRef = useRef<number>(0)

  const dates = useMemo(() => weekDates(weekStart), [weekStart])

  async function reload(week: string): Promise<void> {
    const list = await window.api.entries.get(week)
    setEntries(reorderForDisplay(list))
  }

  useEffect(() => {
    window.api.referentiel.get().then((r) => setProjects(r.projects))
    window.api.config.get().then(setConfig)
    window.api.timer.get().then(setTimer)
  }, [])

  useEffect(() => {
    reload(weekStart)
  }, [weekStart])

  const prevActiveRef = useRef<string>('')
  const restoreScrollRef = useRef<number | null>(null)
  // Re-sort only the row the user leaves, never the one being edited, and keep the scroll where it was.
  useEffect(() => {
    const left = prevActiveRef.current
    prevActiveRef.current = activeId
    if (left && left !== activeId) {
      if (!shouldScrollRef.current) {
        const main = document.querySelector('.main')
        restoreScrollRef.current = main ? main.scrollTop : null
      }
      setEntries((prev) => reorderForDisplay(prev))
    }
  }, [activeId])

  useLayoutEffect(() => {
    if (restoreScrollRef.current == null) return
    const main = document.querySelector('.main')
    if (main) main.scrollTop = restoreScrollRef.current
    restoreScrollRef.current = null
  }, [entries])

  useEffect(() => {
    if (!timer) return
    const id = setInterval(() => setNowMs(Date.now()), 1000)
    return () => clearInterval(id)
  }, [timer])

  useEffect(() => {
    if (!timer || !config) return
    const h = config.timerPromptAfterHours
    if (
      h > 0 &&
      staleAskedRef.current !== timer.startedAt &&
      Date.now() - timer.startedAt >= h * 3_600_000
    ) {
      staleAskedRef.current = timer.startedAt
      setAskStale(true)
    }
  }, [timer, config])

  useEffect(() => {
    if (openWeek) setWeekStart(openWeek)
  }, [openWeek])

  useEffect(() => {
    if (refreshSignal > 0) {
      window.api.timer.get().then(setTimer)
      reload(weekStart)
    }
  }, [refreshSignal])

  async function startChrono(): Promise<void> {
    if (!tProject) return
    const t = await window.api.timer.start(tProject, tSubject.trim())
    setTimer(t)
    setNowMs(Date.now())
    setTimerMsg('')
  }
  async function stopChrono(): Promise<void> {
    const r = await window.api.timer.stop()
    setTimer(null)
    if (r) {
      setWeekStart(r.weekStart)
      await reload(r.weekStart)
      const jour = DAY_LABELS[r.dayIndex]
      setTimerMsg(
        L(
          `⏱ +${formatNumber(r.value)} ajouté (${jour}${r.weekend ? ', week-end → vendredi' : ''}) à « ${r.subject || 'sans sujet'} »` +
            (r.merged ? ' (cumulé)' : '') +
            (r.capped ? ' — ⚠️ valeur plafonnée (chrono probablement oublié)' : ''),
          `⏱ +${formatNumber(r.value)} added (${jour}${r.weekend ? ', weekend → Friday' : ''}) to “${r.subject || 'no subject'}”` +
            (r.merged ? ' (added up)' : '') +
            (r.capped ? ' — ⚠️ value capped (timer probably forgotten)' : '')
        )
      )
      setTSubject('')
    }
  }
  async function cancelChrono(): Promise<void> {
    await window.api.timer.cancel()
    setTimer(null)
    setTimerMsg('')
  }

  const chiffrageCode = config?.chiffrageProjectCode ?? ''
  const minStep = config?.minStep ?? STEP

  const byCode = useMemo(() => {
    const m = new Map<string, ProjectRef>()
    for (const p of projects) m.set(p.projectCode, p)
    return m
  }, [projects])

  const { groups, empties } = useMemo(() => {
    const withProj = entries.filter((e) => e.projectCode && byCode.get(e.projectCode))
    const empties = entries.filter((e) => !(e.projectCode && byCode.get(e.projectCode)))

    const map = new Map<string, TimeEntry[]>()
    for (const e of withProj) {
      if (!map.has(e.projectCode)) map.set(e.projectCode, [])
      map.get(e.projectCode)!.push(e)
    }
    const orderedCodes = [...map.keys()].sort((a, b) => {
      const pa = byCode.get(a)!
      const pb = byCode.get(b)!
      return pa.client.localeCompare(pb.client, 'fr') || pa.project.localeCompare(pb.project, 'fr')
    })
    const groups: RenderGroup[] = orderedCodes.map((code) => {
      const rows = map.get(code)!
      const ref = byCode.get(code)!
      const dayTotals = [0, 0, 0, 0, 0]
      rows.forEach((r) => r.days.forEach((v, i) => (dayTotals[i] += v)))
      return {
        code,
        client: ref.client,
        project: ref.project,
        rows,
        dayTotals,
        subtotal: dayTotals.reduce((a, b) => a + b, 0)
      }
    })
    return { groups, empties }
  }, [entries, byCode])

  const grouped = useMemo(() => {
    const g = new Map<string, ProjectRef[]>()
    for (const p of projects) {
      if (!g.has(p.client)) g.set(p.client, [])
      g.get(p.client)!.push(p)
    }
    return [...g.entries()].sort((a, b) => a[0].localeCompare(b[0], 'fr'))
  }, [projects])

  function persist(next: TimeEntry): void {
    window.api.entries.upsert(next)
  }

  function patch(id: string, fn: (e: TimeEntry) => TimeEntry): void {
    setActiveId(id)
    setEntries((prev) => {
      const next = prev.map((e) => (e.id === id ? fn(e) : e))
      const changed = next.find((e) => e.id === id)
      if (changed) persist(changed)
      return next
    })
  }

  function addRow(): void {
    const e: TimeEntry = {
      id: uid(),
      weekStart,
      projectCode: '',
      subject: '',
      days: emptyDays()
    }
    setEntries((prev) => [...prev, e])
    shouldScrollRef.current = true
    setActiveId(e.id)
  }

  function remove(id: string): void {
    setEntries((prev) => prev.filter((e) => e.id !== id))
    window.api.entries.delete(id)
  }

  function duplicate(src: TimeEntry, keepDays = true): void {
    const e: TimeEntry = {
      ...src,
      id: uid(),
      days: keepDays ? ([...src.days] as WeekDays) : emptyDays()
    }
    setEntries((prev) => [...prev, e])
    window.api.entries.upsert(e)
    shouldScrollRef.current = true
    setActiveId(e.id)
  }

  const weekSum = entries.reduce((a, e) => a + rowTotal(e.days), 0)
  const dayTotals = dates.map((_, i) => entries.reduce((a, e) => a + e.days[i], 0))

  const dayClass = (t: number): string => {
    if (t <= 0) return 'tot-zero'
    if (Math.abs(t - 1) < 1e-6) return 'tot-green'
    if (t < 1) return 'tot-amber'
    return 'tot-red'
  }

  useEffect(() => {
    if (!shouldScrollRef.current) return
    shouldScrollRef.current = false
    activeRowRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [activeId, groups, empties])

  const renderRow = (e: TimeEntry): JSX.Element => {
    const isChiffrage = e.projectCode === chiffrageCode && chiffrageCode !== ''
    const isActive = e.id === activeId
    return (
      <div
        className={`entryRow${isActive ? ' active' : ''}`}
        key={e.id}
        ref={isActive ? activeRowRef : undefined}
        onFocusCapture={() => setActiveId(e.id)}
      >
        <div className="subject" style={{ display: 'flex', gap: 8 }}>
          <select
            value={e.projectCode}
            onChange={(ev) => {
              shouldScrollRef.current = true
              patch(e.id, (x) => ({ ...x, projectCode: ev.target.value }))
            }}
            style={{ maxWidth: 230 }}
          >
            <option value="">{L('— Projet —', '— Project —')}</option>
            {grouped.map(([client, list]) => (
              <optgroup key={client} label={client}>
                {list.map((p) => (
                  <option key={p.projectCode} value={p.projectCode}>
                    {p.project}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <input
            placeholder={L('Sujet (RM-2169, …)', 'Subject (RM-2169, …)')}
            defaultValue={e.subject}
            onBlur={(ev) => patch(e.id, (x) => ({ ...x, subject: ev.target.value }))}
            style={{ flex: 1 }}
          />
        </div>

        {e.days.map((v, i) => (
          <div className="day" key={i}>
            <DayInput
              value={v}
              hoursPerDay={config?.hoursPerDay ?? 8}
              step={minStep}
              onCommit={(nv) =>
                patch(e.id, (x) => {
                  const days = [...x.days] as WeekDays
                  days[i] = nv > 0 && nv < minStep ? minStep : nv
                  return { ...x, days }
                })
              }
            />
          </div>
        ))}

        <div className="rtotal">{formatNumber(rowTotal(e.days))}</div>
        <div className="rowActions">
          <button
            className="icon ghost"
            title={L('Dupliquer avec les temps', 'Duplicate with the times')}
            aria-label={L('Dupliquer avec les temps', 'Duplicate with the times')}
            onClick={() => duplicate(e, true)}
          >
            ⧉
          </button>
          <button
            className="icon ghost"
            title={L('Même projet/sujet, jours vides', 'Same project/subject, empty days')}
            aria-label={L('Même projet/sujet, jours vides', 'Same project/subject, empty days')}
            onClick={() => duplicate(e, false)}
          >
            ＋
          </button>
          <button className="icon ghost" title={L('Supprimer', 'Delete')} aria-label={L('Supprimer', 'Delete')} onClick={() => remove(e.id)}>✕</button>
        </div>

        {isChiffrage && (
          <div className="chiffrage">
            <span>{L(<>↳ Chiffrage pour&nbsp;:</>, <>↳ Estimate for:</>)}</span>
            <select
              value={e.chiffrageForProjectCode ?? ''}
              onChange={(ev) =>
                patch(e.id, (x) => ({ ...x, chiffrageForProjectCode: ev.target.value || undefined }))
              }
            >
              <option value="">{L('— Projet concerné —', '— Project it is for —')}</option>
              {grouped.map(([client, list]) => (
                <optgroup key={client} label={client}>
                  {list
                    .filter((p) => p.projectCode !== chiffrageCode)
                    .map((p) => (
                      <option key={p.projectCode} value={p.projectCode}>
                        {p.project}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="page">
      <div className="pageHead">
        <h1>{L('Saisie', 'Entries')}</h1>
        <div className="weekNav">
          <button className="icon" aria-label={L('Semaine précédente', 'Previous week')} onClick={() => setWeekStart(addWeeks(weekStart, -1))}>‹</button>
          <span className="label">{weekLabel(weekStart)}</span>
          <button className="icon" aria-label={L('Semaine suivante', 'Next week')} onClick={() => setWeekStart(addWeeks(weekStart, 1))}>›</button>
          <button className="ghost" onClick={() => setWeekStart(mondayOf(new Date()))}>{L('Aujourd’hui', 'Today')}</button>
        </div>
      </div>

      {projects.length === 0 && (
        <div className="notice">
          {L(<>
          Aucun projet dans le référentiel. Renseignez l’URL de la timesheet dans Paramètres puis
          rafraîchissez (le référentiel d’amorçage sera utilisé en attendant).
          </>, <>
          No project in the project list. Fill in the timesheet URL in Settings, then refresh (the
          built-in project list is used meanwhile).
          </>)}
        </div>
      )}

      <div className="timerBar">
        {timer ? (
          <>
            <span className="trun">
              ⏱ {byCode.get(timer.projectCode)?.project ?? timer.projectCode} · {timer.subject || L('sans sujet', 'no subject')}
            </span>
            <span className="tclock">{formatElapsed(nowMs - timer.startedAt)}</span>
            <button className="primary" onClick={stopChrono}>■ {L('Arrêter', 'Stop')}</button>
            <button className="ghost" onClick={cancelChrono}>✕ {L('Annuler', 'Cancel')}</button>
          </>
        ) : (
          <>
            <span className="tlabel">⏱ {L('Chrono', 'Timer')}</span>
            <select value={tProject} onChange={(e) => setTProject(e.target.value)} style={{ maxWidth: 220 }}>
              <option value="">{L('— Projet —', '— Project —')}</option>
              {grouped.map(([client, list]) => (
                <optgroup key={client} label={client}>
                  {list.map((p) => (
                    <option key={p.projectCode} value={p.projectCode}>{p.project}</option>
                  ))}
                </optgroup>
              ))}
            </select>
            <input
              placeholder={L('Sujet (RM-2169, …)', 'Subject (RM-2169, …)')}
              value={tSubject}
              onChange={(e) => setTSubject(e.target.value)}
              style={{ flex: 1, minWidth: 0 }}
            />
            <button className="primary" disabled={!tProject} onClick={startChrono}>▶ {L('Démarrer', 'Start')}</button>
          </>
        )}
      </div>
      {timerMsg && <div className="notice">{timerMsg}</div>}

      <Suggestions
        weekStart={weekStart}
        entries={entries}
        projects={projects}
        config={config}
        refreshSignal={refreshSignal}
        onChanged={() => reload(weekStart)}
      />

      {askStale && timer && (
        <Modal title={L('Chrono toujours en cours', 'Timer still running')} onClose={() => setAskStale(false)}>
          <p>
            {L(<>
            Un chrono sur «&#8239;
            {byCode.get(timer.projectCode)?.project ?? timer.projectCode} ·{' '}
            {timer.subject || 'sans sujet'}&#8239;» tourne depuis{' '}
            <strong>{formatElapsed(nowMs - timer.startedAt)}</strong>.
            </>, <>
            A timer on “{byCode.get(timer.projectCode)?.project ?? timer.projectCode} · {timer.subject || 'no subject'}” has
            been running for <strong>{formatElapsed(nowMs - timer.startedAt)}</strong>.
            </>)}
          </p>
          <p className="hint">{L(<>Vous l’avez peut-être oublié. Que voulez-vous faire&nbsp;?</>, <>You may have forgotten it. What do you want to do?</>)}</p>
          <div className="toolbar">
            <button className="primary" onClick={() => setAskStale(false)}>
              {L('Garder (il continue)', 'Keep (it goes on)')}
            </button>
            <button
              className="ghost"
              onClick={async () => {
                setAskStale(false)
                await cancelChrono()
              }}
            >
              {L('Ignorer (annuler ce chrono)', 'Dismiss (cancel this timer)')}
            </button>
          </div>
        </Modal>
      )}

      <div className="addBar" style={{ marginTop: 0 }}>
        <button className="primary" onClick={addRow}>+ {L('Ajouter une ligne', 'Add a line')}</button>
        <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>
          {L(
            <>Pas minimum {formatNumber(minStep)}. Vous pouvez taper « 0,05 », « 1h30 », « 45min » ou « 9h-10h30 ».</>,
            <>Minimum step {formatNumber(minStep)}. You can type “0.05”, “1h30”, “45min” or “9:00-10:30”.</>
          )}
        </span>
      </div>

      <div className="projectGroup">
        <div className="entryRow head">
          <div>{L('Projet · Sujet', 'Project · Subject')}</div>
          {DAY_LABELS.map((d, i) => (
            <div key={d} className="day" style={{ textAlign: 'center' }}>
              {d} {dayMonth(dates[i])}
            </div>
          ))}
          <div className="rtotal">Total</div>
          <div></div>
        </div>

        {entries.length === 0 && (
          <div className="entryRow">
            <div style={{ gridColumn: '1 / -1', color: 'var(--text-muted)', padding: '14px 0' }}>
              {L(<>Aucune ligne pour cette semaine. Cliquez sur « Ajouter une ligne ».</>, <>No line for this week. Click “Add a line”.</>)}
            </div>
          </div>
        )}

        {groups.map((g) => (
          <Fragment key={g.code}>
            <div className="entryRow groupHeader">
              <div className="ghLabel">
                <span className="client">{g.client}</span>
                <span className="project">{g.project}</span>
              </div>
              {g.dayTotals.map((t, i) => (
                <div key={i} className="day gsub">{t ? formatNumber(t) : ''}</div>
              ))}
              <div className="rtotal gsub">{formatNumber(g.subtotal)}</div>
              <div></div>
            </div>
            {g.rows.map(renderRow)}
          </Fragment>
        ))}

        {empties.length > 0 && (
          <div className="entryRow groupHeader">
            <div className="ghLabel">
              <span className="project" style={{ color: 'var(--text-muted)' }}>{L('Sans projet', 'No project')}</span>
            </div>
            <div></div><div></div><div></div><div></div><div></div><div></div><div></div>
          </div>
        )}
        {empties.map(renderRow)}

        <div className="entryRow totalRow">
          <div>{L('Total par jour', 'Total per day')}</div>
          {dayTotals.map((t, i) => (
            <div key={i} className={`day tot ${dayClass(t)}`}>
              {formatNumber(t)}
            </div>
          ))}
          <div className="rtotal weekSum">{formatNumber(weekSum)}</div>
          <div></div>
        </div>
      </div>

      <div className="addBar">
        <button className="primary" onClick={addRow}>+ {L('Ajouter une ligne', 'Add a line')}</button>
        <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>
          {L(
            <>Pas minimum {formatNumber(minStep)}. Vous pouvez taper « 0,05 », « 1h30 », « 45min » ou « 9h-10h30 ».</>,
            <>Minimum step {formatNumber(minStep)}. You can type “0.05”, “1h30”, “45min” or “9:00-10:30”.</>
          )}
        </span>
      </div>
    </div>
  )
}

function DayInput({
  value,
  hoursPerDay,
  step,
  onCommit
}: {
  value: number
  hoursPerDay: number
  step: number
  onCommit: (v: number) => void
}): JSX.Element {
  const [text, setText] = useState<string>(value ? formatNumber(value) : '')
  useEffect(() => {
    setText(value ? formatNumber(value) : '')
  }, [value])
  return (
    <input
      className={value ? '' : 'zero'}
      value={text}
      placeholder="·"
      onChange={(e) => setText(e.target.value)}
      onBlur={() => onCommit(parseDayInput(text, hoursPerDay, step))}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
      }}
    />
  )
}
