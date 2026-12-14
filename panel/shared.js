window.ST = (() => {
  const me = Math.random().toString(36).slice(2)
  const waiting = new Map()
  const listeners = new Set()
  let seq = 0
  window.squadron.on((m) => {
    if (!m || (m.to !== me && m.to !== '*')) return
    if (m.type === 'result') {
      const w = waiting.get(m.id)
      waiting.delete(m.id)
      if (w) m.ok ? w.resolve(m.value) : w.reject(new Error(m.error))
    } else if (m.type === 'event') listeners.forEach((l) => l(m.action))
  })
  // The WebAssembly has no time zone: each call gives the page's.
  const call = (method, ...args) => new Promise((resolve, reject) => {
    const id = ++seq
    waiting.set(id, { resolve, reject })
    window.squadron.send({ type: 'call', to: me, id, method, args, tz: -new Date().getTimezoneOffset() })
  })
  const onEvent = (cb) => listeners.add(cb)

  // squadron.lang is null until Squadron's first message: the system's language stands in until then.
  const known = (l) => (l === 'fr' || l === 'en' ? l : '')
  let lang = known(window.squadron.lang) || [...(navigator.languages || []), navigator.language, 'en'].map((l) => (l || '').slice(0, 2).toLowerCase()).find(known)
  const fr = () => lang === 'fr'
  const t = (en, frText) => (fr() ? frText : en)
  const DAYS = [], DAYS_LONG = [], WEEK7 = [], MONTHS = [], MONTHS_LONG = []
  const fill = (list, en, frList) => list.splice(0, list.length, ...(fr() ? frList : en))
  function speak() {
    fill(DAYS, ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'], ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven'])
    fill(DAYS_LONG, ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'], ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi'])
    fill(WEEK7, ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], ['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'])
    fill(MONTHS, ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'])
    fill(MONTHS_LONG, ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'])
    document.documentElement.lang = lang
  }
  speak()
  const langListeners = new Set()
  const onLang = (cb) => langListeners.add(cb)
  window.squadron.language?.((l) => {
    if (!known(l) || l === lang) return
    lang = l
    speak()
    langListeners.forEach((cb) => cb())
  })

  const pad = (n) => String(n).padStart(2, '0')
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
  const mondayOf = (d) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return iso(x) }
  const weekDates = (w) => [0, 1, 2, 3, 4].map((i) => { const d = parse(w); d.setDate(d.getDate() + i); return iso(d) })
  const addWeeks = (w, n) => { const d = parse(w); d.setDate(d.getDate() + n * 7); return iso(d) }
  const dayMonth = (s) => { const d = parse(s); return `${d.getDate()} ${MONTHS[d.getMonth()]}` }
  const weekLabel = (w) => { const [a, , , , b] = weekDates(w).map(parse); return a.getMonth() === b.getMonth() ? `${a.getDate()} – ${b.getDate()} ${MONTHS[b.getMonth()]} ${b.getFullYear()}` : `${a.getDate()} ${MONTHS[a.getMonth()]} – ${b.getDate()} ${MONTHS[b.getMonth()]} ${b.getFullYear()}` }
  const weekNumber = (w) => { const d = parse(w); d.setDate(d.getDate() + 3); const jan4 = new Date(d.getFullYear(), 0, 4); return 1 + Math.round(((d - jan4) / 864e5 - 3 + ((jan4.getDay() + 6) % 7)) / 7) }
  const today = () => iso(new Date())
  const thisWeek = () => mondayOf(new Date())
  const time = (s) => { const d = new Date(s); return `${pad(d.getHours())}:${pad(d.getMinutes())}` }
  const when = (s) => { const d = new Date(s); return `${WEEK7[(d.getDay() + 6) % 7]} ${d.getDate()} ${MONTHS[d.getMonth()]}, ${time(s)}` }

  const STEP = 0.0125
  const roundStep = (v, step = STEP) => Math.round(Math.round(v / step) * step * 10000) / 10000
  const num = (v) => { const s = (Math.round(v * 10000) / 10000).toFixed(4).replace(/0+$/, '').replace(/\.$/, ''); const n = s === '-0' || s === '' ? '0' : s; return fr() ? n.replace('.', ',') : n }
  const hm = (days, hpd = 8) => { const m = Math.round(days * hpd * 60); const h = Math.floor(m / 60), r = m % 60; return h ? (r ? `${h}h${pad(r)}` : `${h}h`) : `${r}min` }
  const elapsed = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}` }
  const toDay = (minutes, hpd, step) => (minutes > 0 ? Math.max(step, roundStep(minutes / 60 / hpd, step)) : 0)
  function parseDay(raw, hpd = 8, step = STEP) {
    const s = String(raw).trim().toLowerCase().replace(/\s+/g, '')
    if (!s) return 0
    const range = s.match(/^(\d{1,2})(?:[h:](\d{2})?)?-(\d{1,2})(?:[h:](\d{2})?)?$/)
    if (range) return toDay(Number(range[3]) * 60 + Number(range[4] ?? 0) - Number(range[1]) * 60 - Number(range[2] ?? 0), hpd, step)
    const dur = s.match(/^(?:(\d+)h(\d{1,2})?)?(?:(\d+)(?:m|min))?$/)
    if (dur && (dur[1] || dur[3])) return toDay(Number(dur[1] ?? 0) * 60 + Number(dur[2] ?? 0) + Number(dur[3] ?? 0), hpd, step)
    const v = parseFloat(s.replace(',', '.'))
    return isFinite(v) && v > 0 ? roundStep(v, step) : 0
  }
  const sum = (a) => a.reduce((x, y) => x + y, 0)
  const isJira = (s) => /^[A-Za-z]+-\d+$/.test((s || '').trim())
  const isPerson = (r) => /^[UW][A-Z0-9]{6,}$/.test(r)
  const dayState = (total, date) => (total > 1 + 1e-9 ? 'over' : Math.abs(total - 1) < 1e-9 ? 'full' : total > 1e-9 || date < today() ? 'under' : date === today() ? 'today' : 'future')
  const dayTint = (total) => { const gap = Math.abs(total - 1); return `--p:${gap < 1e-9 ? 30 : Math.round(14 + 34 * Math.min(1, total > 1 ? gap * 2 : gap))}%` }
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

  const P = {
    'chev-l': '<path d="M15 6l-6 6 6 6"/>', 'chev-r': '<path d="M9 6l6 6-6 6"/>',
    play: '<path d="M8 5v14l11-7z"/>', stop: '<rect x="6" y="6" width="12" height="12" rx="1"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    calendar: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
    persona: '<rect x="5" y="8" width="14" height="11" rx="3"/><path d="M12 4v4M9 13h.01M15 13h.01"/>', check: '<path d="M5 12l5 5 9-10"/>',
    alert: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17h.01"/>', sheet: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 10h16M4 15h16M10 4v16"/>',
    chat: '<path d="M5 5h14v10H10l-5 4z"/>', ticket: '<path d="M4 7h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4z"/>', send: '<path d="M4 12l16-8-6 16-2-7z"/>',
    options: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
    download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>', jump: '<path d="M7 17L17 7M9 7h8v8"/>',
    list: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>', keyboard: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h.01M11 10h.01M15 10h.01M7 14h10"/>',
    book: '<path d="M5 4h10a4 4 0 0 1 4 4v12H9a4 4 0 0 1-4-4z"/><path d="M5 16a4 4 0 0 1 4-4h10"/>', update: '<path d="M20 12a8 8 0 1 1-3-6.2M20 4v5h-5"/>'
  }
  const icon = (n, s = 14) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n] || ''}</svg>`

  const grouped = (projects, skip) => { const g = new Map(); projects.filter((p) => p.projectCode !== skip).forEach((p) => (g.get(p.client) || g.set(p.client, []).get(p.client)).push(p)); return [...g.entries()].sort((a, b) => a[0].localeCompare(b[0], 'fr')) }
  const projectOptions = (projects, value, empty = t('Project…', 'Projet…'), skip) => `<option value="">${esc(empty)}</option>` + grouped(projects, skip).map(([c, l]) => `<optgroup label="${esc(c)}">${l.map((p) => `<option value="${esc(p.projectCode)}"${p.projectCode === value ? ' selected' : ''}>${esc(p.project)}</option>`).join('')}</optgroup>`).join('')
  const sortSubjects = (items) => [...items.filter((i) => !isJira(i.subject)).sort((a, b) => a.subject.localeCompare(b.subject, 'fr')), ...items.filter((i) => isJira(i.subject)).sort((a, b) => a.subject.localeCompare(b.subject, 'fr', { numeric: true }))]

  return { call, onEvent, t, fr, onLang, iso, parse, mondayOf, weekDates, addWeeks, DAYS, DAYS_LONG, MONTHS, MONTHS_LONG, dayMonth, weekLabel, weekNumber, today, thisWeek, time, when, STEP, roundStep, num, hm, elapsed, parseDay, sum, isJira, isPerson, dayState, dayTint, esc, icon, grouped, projectOptions, sortSubjects }
})()
