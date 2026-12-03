import type {
  AppConfig,
  GoogleStatus,
  ImportPlan,
  JiraPlan,
  JiraSendResult,
  Referentiel,
  SlackPlan,
  SlackPostResult,
  TimeEntry,
  TimerState,
  TimerStopResult,
  TimesheetPlan,
  TimesheetWriteResult
} from '@shared/types'
import { lang } from '@shared/i18n'

declare global {
  interface Window {
    squadron: { send: (message: unknown) => void; on: (listener: (message: any) => void) => void }
    api: Api
  }
}

export type TrayAction = { type: 'refresh' } | { type: 'quick-timer' }

export interface SquadronSuggestion {
  projectCode: string
  subject: string
  days: [number, number, number, number, number]
  minutes: number
  projects: string[]
}

export interface SquadronWeek {
  suggestions: SquadronSuggestion[]
  unmapped: { project: string; name: string; minutes: number }[]
}

export interface CalendarEvent {
  id: string
  summary?: string
  start?: { dateTime?: string; date?: string }
  end?: { dateTime?: string; date?: string }
  attendees?: { self?: boolean; responseStatus?: string }[]
}

const me = Math.random().toString(36).slice(2)
const waiting = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>()
const listeners = new Set<(action: TrayAction) => void>()
let seq = 0

window.squadron.on((msg) => {
  if (!msg || (msg.to !== me && msg.to !== '*')) return
  if (msg.type === 'result') {
    const w = waiting.get(msg.id)
    waiting.delete(msg.id)
    if (!w) return
    if (msg.ok) w.resolve(msg.value)
    else w.reject(new Error(msg.error))
  } else if (msg.type === 'event') {
    listeners.forEach((l) => l(msg.action))
  }
})

function call<T>(method: string, ...args: unknown[]): Promise<T> {
  return new Promise((resolve, reject) => {
    const id = ++seq
    waiting.set(id, { resolve, reject })
    // The WebAssembly has no time zone: each call gives the panel's.
    window.squadron.send({ type: 'call', to: me, id, method, args, tz: -new Date().getTimezoneOffset(), lang })
  })
}

const api = {
  config: {
    get: () => call<AppConfig>('config.get'),
    set: (cfg: AppConfig) => call<AppConfig>('config.set', cfg)
  },
  referentiel: {
    get: () => call<Referentiel>('referentiel.get'),
    refresh: () => call<Referentiel>('referentiel.refresh')
  },
  google: {
    status: () => call<GoogleStatus>('google.status'),
    authUrl: () => call<string>('google.authUrl'),
    connect: (pasted: string) => call<GoogleStatus>('google.connect', pasted),
    disconnect: () => call<GoogleStatus>('google.disconnect')
  },
  entries: {
    get: (weekStart?: string) => call<TimeEntry[]>('entries.get', ...(weekStart ? [weekStart] : [])),
    range: (fromWeek: string, toWeek: string) => call<TimeEntry[]>('entries.range', fromWeek, toWeek),
    upsert: (entry: TimeEntry, base?: TimeEntry) => call<TimeEntry>('entries.upsert', entry, base ?? null),
    add: (weekStart: string, projectCode: string, subject: string, days: number[]) =>
      call<void>('entries.add', weekStart, projectCode, subject, days),
    delete: (id: string) => call<void>('entries.delete', id)
  },
  timesheet: {
    prepare: (weekStart: string) => call<TimesheetPlan>('timesheet.prepare', weekStart),
    write: (weekStart: string) => call<TimesheetWriteResult>('timesheet.write', weekStart),
    importPreview: (weekStart: string) => call<ImportPlan>('timesheet.importPreview', weekStart),
    importApply: (weekStart: string, entries: TimeEntry[]) => call<{ count: number }>('timesheet.importApply', weekStart, entries)
  },
  jira: {
    prepare: (weekStart: string) => call<JiraPlan>('jira.prepare', weekStart),
    send: (weekStart: string) => call<JiraSendResult>('jira.send', weekStart)
  },
  slack: {
    prepare: (weekStart: string) => call<SlackPlan>('slack.prepare', weekStart),
    post: (weekStart: string, only?: Record<string, string[]>) => call<SlackPostResult>('slack.post', weekStart, only ?? null),
    posted: (weekStart: string) => call<Record<string, string[]>>('slack.posted', weekStart),
    testToken: () => call<{ ok: boolean; user?: string; team?: string }>('slack.testToken'),
    testRecipient: (recipient: string) => call<{ ok: boolean; dm: boolean }>('slack.testRecipient', recipient)
  },
  app: {
    version: () => call<string>('app.version'),
    pending: () => call<TrayAction | null>('app.pending'),
    storage: () => call<{ used: number; max: number }>('app.storage'),
    migrate: (data: { meta: unknown; entries: unknown[] }) =>
      call<{ entries: number; slackToken: boolean; google: boolean }>('app.migrate', data)
  },
  timer: {
    get: () => call<TimerState | null>('timer.get'),
    start: (projectCode: string, subject: string) => call<TimerState>('timer.start', projectCode, subject),
    stop: () => call<TimerStopResult | null>('timer.stop'),
    cancel: () => call<void>('timer.cancel')
  },
  squadron: {
    week: (weekStart: string) => call<SquadronWeek>('squadron.week', weekStart),
    projects: () => call<{ id: string; name: string }[]>('squadron.projects'),
    apply: (weekStart: string, projectCode: string, subject: string, days: number[]) =>
      call<void>('squadron.apply', weekStart, projectCode, subject, days)
  },
  calendar: {
    week: (weekStart: string) => call<CalendarEvent[]>('calendar.week', weekStart)
  },
  onTrayAction: (cb: (action: TrayAction) => void): (() => void) => {
    listeners.add(cb)
    return () => listeners.delete(cb)
  }
}

export type Api = typeof api

window.api = api
