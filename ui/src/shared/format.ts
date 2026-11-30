import { fr } from './i18n'

export function formatNumber(value: number): string {
  if (!isFinite(value)) return '0'
  const rounded = Math.round(value * 10000) / 10000
  let s = rounded.toFixed(4)
  s = s.replace(/0+$/, '').replace(/\.$/, '')
  if (s === '' || s === '-0') s = '0'
  return fr ? s.replace('.', ',') : s
}

const USER_ID = /^[UW][A-Z0-9]{6,}$/

export function normalizeMention(raw: string): string {
  const s = (raw ?? '').trim()
  const isId = (p: string): boolean => USER_ID.test(p.toUpperCase())
  const parts = s.split(/[\s,;]+/).filter(Boolean)
  if (!parts.length || !parts.every((p) => isId(p) || /^<[^>]+>$/.test(p))) return s
  return parts.map((p) => (isId(p) ? `<@${p.toUpperCase()}>` : p)).join(' ')
}

export function normalizeRecipient(raw: string): string {
  const s = (raw ?? '').trim()
  const wrapped = s.match(/^<[@#]([A-Z0-9]+)(?:\|[^>]*)?>$/i)
  if (wrapped) return wrapped[1].toUpperCase()
  const link = /^https?:\/\//i.test(s) ? s.match(/\/([CDGUW][A-Z0-9]{6,})(?=[/?#]|$)/) : null
  return link ? link[1] : s
}

export function isPersonRecipient(id: string): boolean {
  return USER_ID.test(id)
}

export function isJiraTicket(subject: string): boolean {
  return /^[A-Za-z]+-\d+$/.test(subject.trim())
}

function jiraParts(subject: string): { prefix: string; num: number } {
  const m = subject.trim().match(/^([A-Za-z]+)-(\d+)$/)
  return m ? { prefix: m[1].toUpperCase(), num: parseInt(m[2], 10) } : { prefix: '', num: 0 }
}

export function sortSubjects<T extends { subject: string }>(items: T[]): T[] {
  const nonJira = items.filter((i) => !isJiraTicket(i.subject))
  const jira = items.filter((i) => isJiraTicket(i.subject))

  nonJira.sort((a, b) => {
    if (b.subject.length !== a.subject.length) return b.subject.length - a.subject.length
    return a.subject.localeCompare(b.subject, 'fr')
  })

  jira.sort((a, b) => {
    const pa = jiraParts(a.subject)
    const pb = jiraParts(b.subject)
    if (pa.num !== pb.num) return pa.num - pb.num
    return pa.prefix.localeCompare(pb.prefix)
  })

  return [...nonJira, ...jira]
}
