export interface ProjectRef {
  status: string
  client: string
  clientCode: string
  project: string
  projectCode: string
}

export interface Referentiel {
  fetchedAt: string | null
  projects: ProjectRef[]
}

export type WeekDays = [number, number, number, number, number]

export interface TimeEntry {
  id: string
  weekStart: string
  projectCode: string
  subject: string
  chiffrageForProjectCode?: string
  days: WeekDays
}

export interface GoogleStatus {
  hasSecret: boolean
  connected: boolean
  email: string | null
}

export interface ExportCell {
  projectCode: string
  clientLabel: string
  projectLabel: string
  dayIndex: number
  date: string
  a1: string
  value: number
  note: string
  clearing?: boolean
}

export interface TimesheetPlan {
  weekStart: string
  cells: ExportCell[]
  missingCodes: string[]
  missingDates: string[]
  warnings: string[]
}

export interface TimesheetWriteResult {
  written: number
  cleared: number
}

export interface SlackMessage {
  channelId: string
  recipients: string[]
  intro: string
  blocks: unknown[]
  text: string
}

export interface SlackPlan {
  messages: SlackMessage[]
  unrouted: string[]
  warnings: string[]
}

export interface JiraItem {
  slot: string
  key: string
  date: string
  seconds: number
  status: 'new' | 'changed' | 'sent' | 'removed'
}

export interface JiraPlan {
  items: JiraItem[]
  accounts: number
  hoursPerDay: number
}

export interface JiraSendResult {
  posted: number
  updated: number
  deleted: number
  errors: string[]
}

export interface SlackPostResult {
  posted: number
  updated: number
  channels: string[]
  errors: string[]
}

export interface SlackPostRef {
  channel: string
  ts: string
}

export interface ImportPlan {
  weekStart: string
  entries: TimeEntry[]
  warnings: string[]
}

export interface SlackChannelDest {
  id: string
  recipients: string[]
  intro: string
}

export interface ProjectChannelMap {
  projectCode: string
  channelId: string
  clientLabel?: string
  projectLabel?: string
}

export interface ColumnMap {
  status: number
  client: number
  clientCode: number
  project: number
  projectCode: number
}

export interface AppConfig {
  timesheetUrl: string
  detailSheetName: string
  columns: ColumnMap
  headerDateRow: number
  gridStartCol: number
  activeStatus: string
  chiffrageProjectCode: string
  hoursPerDay: number
  minStep: number
  timerPromptAfterHours: number
  timerNotifyAfterHours: number
  timerCapDays: number
  absenceClientLabel: string
  absenceProjectCodes: string[]
  absenceChannelId: string

  slack: {
    defaultMention: string
  }
  channels: SlackChannelDest[]
  projectChannels: ProjectChannelMap[]
  squadronProjects: { project: string; projectCode: string }[]
  squadronWaitingMinutes: number
  autoExport: boolean
  autoExportHour: number
}

export const DEFAULT_CONFIG: AppConfig = {
  timesheetUrl: '',
  detailSheetName: 'detail',
  columns: { status: 3, client: 4, clientCode: 5, project: 6, projectCode: 7 },
  headerDateRow: 2,
  gridStartCol: 61,
  activeStatus: 'en cours',
  chiffrageProjectCode: 'AKK.CHI.23',
  hoursPerDay: 8,
  minStep: 0.0125,
  timerPromptAfterHours: 6,
  timerNotifyAfterHours: 4,
  timerCapDays: 1,
  absenceClientLabel: 'Divers / Absences',
  absenceProjectCodes: ['AKK.RTT.22', 'AKK.VAC.20', 'AKK.ARR.23', 'AKK.DIV.20'],
  absenceChannelId: '',
  slack: { defaultMention: '' },
  channels: [],
  projectChannels: [],
  squadronProjects: [],
  squadronWaitingMinutes: 5,
  autoExport: false,
  autoExportHour: 17
}

export const HOURS_PER_DAY_OPTIONS = [7, 7.5, 8, 8.5, 9, 9.5, 10]

export interface TimerState {
  projectCode: string
  subject: string
  startedAt: number
}

export interface TimerStopResult {
  value: number
  dayIndex: number
  weekStart: string
  weekend: boolean
  projectCode: string
  subject: string
  merged: boolean
  capped: boolean
}
