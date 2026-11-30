import { L, lang } from './i18n'

const PAD = (n: number): string => String(n).padStart(2, '0')

// Local date on purpose: toISOString is UTC and shifts the day.
export function toISODate(d: Date): string {
  return `${d.getFullYear()}-${PAD(d.getMonth() + 1)}-${PAD(d.getDate())}`
}

export function parseISODate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function mondayOf(d: Date): string {
  const date = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  const dow = (date.getDay() + 6) % 7
  date.setDate(date.getDate() - dow)
  return toISODate(date)
}

export function weekDates(mondayISO: string): string[] {
  const mon = parseISODate(mondayISO)
  return Array.from({ length: 5 }, (_, i) => {
    const d = new Date(mon)
    d.setDate(mon.getDate() + i)
    return toISODate(d)
  })
}

export function addWeeks(mondayISO: string, n: number): string {
  const mon = parseISODate(mondayISO)
  mon.setDate(mon.getDate() + n * 7)
  return toISODate(mon)
}

export const DAY_LABELS = L(['lun', 'mar', 'mer', 'jeu', 'ven'], ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'])

export function dayMonth(iso: string): string {
  return parseISODate(iso).toLocaleDateString(lang, { day: '2-digit', month: '2-digit' })
}

export function monthName(d: Date): string {
  return d.toLocaleDateString(lang, { month: 'long' })
}

export function weekLabel(mondayISO: string): string {
  const dates = weekDates(mondayISO).map(parseISODate)
  const first = dates[0]
  const last = dates[4]
  const m1 = monthName(first)
  const m2 = monthName(last)
  if (first.getMonth() === last.getMonth()) {
    return `${first.getDate()} → ${last.getDate()} ${m1} ${last.getFullYear()}`
  }
  return `${first.getDate()} ${m1} → ${last.getDate()} ${m2} ${last.getFullYear()}`
}
