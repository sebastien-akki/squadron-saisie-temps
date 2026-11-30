export const STEP = 0.0125

export function roundToStep(value: number, step = STEP): number {
  return Math.round(Math.round(value / step) * step * 10000) / 10000
}

export function elapsedToValue(elapsedMs: number, hoursPerDay: number, step = STEP): number {
  if (elapsedMs <= 0) return 0
  const s = step > 0 ? step : STEP
  const hours = elapsedMs / 3_600_000
  const fraction = hours / (hoursPerDay > 0 ? hoursPerDay : 8)
  const rounded = roundToStep(fraction, s)
  return rounded > 0 ? rounded : s
}

export function formatElapsed(elapsedMs: number): string {
  const s = Math.max(0, Math.floor(elapsedMs / 1000))
  const hh = Math.floor(s / 3600)
  const mm = Math.floor((s % 3600) / 60)
  const ss = s % 60
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${p(hh)}:${p(mm)}:${p(ss)}`
}

export function parseDayInput(raw: string, hoursPerDay: number, step = STEP): number {
  const s = raw.trim().toLowerCase().replace(/\s+/g, '')
  if (!s) return 0
  const toDay = (minutes: number): number => (minutes > 0 ? elapsedToValue(minutes * 60_000, hoursPerDay, step) : 0)
  const range = s.match(/^(\d{1,2})(?:[h:](\d{2})?)?-(\d{1,2})(?:[h:](\d{2})?)?$/)
  if (range) {
    const from = Number(range[1]) * 60 + Number(range[2] ?? 0)
    const to = Number(range[3]) * 60 + Number(range[4] ?? 0)
    return toDay(to - from)
  }
  const duration = s.match(/^(?:(\d+)h(\d{1,2})?)?(?:(\d+)(?:m|min))?$/)
  if (duration && (duration[1] || duration[3])) {
    return toDay(Number(duration[1] ?? 0) * 60 + Number(duration[2] ?? 0) + Number(duration[3] ?? 0))
  }
  const v = parseFloat(s.replace(',', '.'))
  return isFinite(v) && v > 0 ? v : 0
}
