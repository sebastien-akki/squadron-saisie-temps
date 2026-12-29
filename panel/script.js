const { call, onEvent, t, onLang, esc, icon, num, hm, elapsed, parseDay, sum, isPerson, dayState, dayTint, weekDates, addWeeks, thisWeek, today, DAYS, dayMonth, weekLabel, weekNumber, time, projectOptions, sortSubjects, parse, iso, mondayOf, MONTHS_LONG } = window.ST
const app = document.getElementById('app')
const todayIndex = () => Math.min(4, (new Date().getDay() + 6) % 7)
const st = {
  view: 'week', week: thisWeek(), day: todayIndex(), projects: [], cfg: null, entries: [], timer: null, stale: false, staleAsked: 0, tProject: '', tSubject: '', timerHint: false,
  sel: new Set(), bulkProject: '', menu: null, status: null, undo: null, help: false, pendingFocus: '',
  agents: null, sugEdit: {}, meetings: null, meetingProject: {}, chargeErr: '', chargeBusy: '', quick: { project: '', subject: '', value: '' },
  exp: null, weeks: [], month: (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1) })(), monthEntries: []
}
const settings = window.ST.Settings(() => render())
const imp = window.ST.Import(() => render())
const byCode = (c) => st.projects.find((p) => p.projectCode === c)
const step = () => (st.cfg ? st.cfg.minStep : 0.0125)
const hpd = () => (st.cfg ? st.cfg.hoursPerDay : 8)
const say = (text, tone = '', action = '') => { st.status = { text, tone, action } }
const isEstimate = (code) => !!(st.cfg && st.cfg.chiffrageProjectCode && code === st.cfg.chiffrageProjectCode)
const groups = () => {
  const g = new Map()
  for (const e of st.entries) { const k = byCode(e.projectCode) ? e.projectCode : ''; (g.get(k) || g.set(k, []).get(k)).push(e) }
  const name = (k) => byCode(k).client + byCode(k).project
  return [...g.keys()].sort((a, b) => !!a - !!b || name(a).localeCompare(name(b), 'fr')).map((k) => [k, sortSubjects(g.get(k))])
}
const ordered = () => groups().flatMap(([, l]) => l)
const sugKey = (s) => `${s.projectCode}|${s.subject}`
const sugDays = (s) => st.sugEdit[sugKey(s)] || s.days
const meetDays = (m) => { const d = [0, 0, 0, 0, 0]; d[m.day] = m.value; return d }

async function loadWeek() {
  const week = st.week
  const [entries, agents] = await Promise.all([call('entries.get', week), call('squadron.week', week).catch(() => null)])
  if (week !== st.week) return
  st.entries = entries; st.agents = agents
  st.sel = new Set([...st.sel].filter((id) => st.entries.some((e) => e.id === id)))
  render()
}
async function loadWeeks() {
  const list = [-4, -3, -2, -1, 0].map((n) => addWeeks(thisWeek(), n))
  st.weeks = await Promise.all(list.map(async (w) => {
    const [s, plan] = await Promise.all([call('export.status', w), call('slack.prepare', w)])
    const slackLeft = plan.messages.reduce((n, m) => n + m.recipients.filter((r) => !(s.slack[m.channelId] || []).includes(r)).length, 0)
    return { week: w, ts: s.timesheet, slack: plan.messages.length ? !slackLeft : null, jira: s.jiraTotal ? !s.jiraTodo : null }
  }))
  render()
}

// Patched in place, never rebuilt: a change event renders between mousedown and mouseup, and a replaced button never gets its click
const keyOf = (n) => (n.dataset ? n.id || n.dataset.id || n.dataset.focus || n.dataset.a || n.dataset.s || '' : '')
const same = (a, b) => a.nodeName === b.nodeName && keyOf(a) === keyOf(b)
function patch(from, to) {
  let at = from.firstChild
  const dropUntil = (end) => { while (at !== end) { const gone = at; at = at.nextSibling; gone.remove() } }
  for (const want of [...to.childNodes]) {
    let have = at
    while (have && !same(have, want)) have = have.nextSibling
    if (!have) { from.insertBefore(want, at); continue }
    if (have !== at && want.nextSibling && same(at, want.nextSibling)) from.insertBefore(have, at)
    else { dropUntil(have); at = have.nextSibling }
    if (have.nodeType !== 1) { if (have.data !== want.data) have.data = want.data; continue }
    const typing = have === document.activeElement && 'defaultValue' in have && have.defaultValue === want.defaultValue
    for (const { name } of [...have.attributes]) if (!want.hasAttribute(name)) have.removeAttribute(name)
    for (const { name, value } of want.attributes) if (have.getAttribute(name) !== value) have.setAttribute(name, value)
    patch(have, want)
    if (!/^(INPUT|SELECT|TEXTAREA)$/.test(have.tagName)) continue
    if (have.checked !== want.checked) have.checked = want.checked
    if (!typing && have.value !== want.value) have.value = want.value
  }
  dropUntil(null)
}
function render() {
  const key = st.pendingFocus || (document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.focus : '')
  st.pendingFocus = ''
  const keep = ['.side', '.main', '.pane', '.charge', '.xscroll', '.set-body'].map((q) => [q, (app.querySelector(q) || {}).scrollTop || 0])
  const next = document.createElement('template')
  next.innerHTML = `${toolbar()}${st.help ? help() : ''}<div class="body"><aside class="side" aria-label="${t('Timer and days', 'Chrono et jours')}">${nowCard()}${dayList()}${meetBox()}</aside><div class="main" id="main">${body()}</div></div>${bottom()}${st.menu && st.view === 'week' && st.sel.size ? lineMenu() : ''}`
  patch(app, next.content)
  keep.forEach(([q, y]) => { const el = app.querySelector(q); if (el) el.scrollTop = y })
  const m = app.querySelector('.ctx')
  if (m) { const b = m.getBoundingClientRect(); m.style.left = `${Math.max(4, Math.min(b.left, innerWidth - b.width - 4))}px`; m.style.top = `${Math.max(4, Math.min(b.top, innerHeight - b.height - 4))}px` }
  if (key) { const el = app.querySelector(`[data-focus="${key}"]`); if (el && el !== document.activeElement) el.focus() }
}
function toolbar() {
  const seg = (id, label, badge = '') => `<button type="button" role="tab" aria-selected="${st.view === id}" data-a="view:${id}">${label}${badge}</button>`
  const pending = st.weeks.filter((w) => w.week !== thisWeek() && [w.ts, w.slack, w.jira].includes(false)).length
  const google = settings.S.status && !settings.S.status.connected
  const nav = st.view === 'month'
    ? `<button type="button" class="icon" data-a="month:-1" aria-label="${t('Previous month', 'Mois précédent')}">${icon('chev-l')}</button><button type="button" class="icon" data-a="month:1" aria-label="${t('Next month', 'Mois suivant')}">${icon('chev-r')}</button><b>${MONTHS_LONG[st.month.getMonth()]} ${st.month.getFullYear()}</b><button type="button" class="ghost sm" data-a="month:0">${t('This month', 'Ce mois-ci')}</button>`
    : `<button type="button" class="icon" data-a="week:-1" aria-label="${t('Previous week (Alt ←)', 'Semaine précédente (Alt ←)')}">${icon('chev-l')}</button><button type="button" class="icon" data-a="week:1" aria-label="${t('Next week (Alt →)', 'Semaine suivante (Alt →)')}">${icon('chev-r')}</button><b class="mono">${t('W', 'S')}${weekNumber(st.week)}</b><span class="wl">${weekLabel(st.week)}</span>${st.week === thisWeek() ? '' : `<button type="button" class="ghost sm" data-a="week:0">${t('This week', 'Cette semaine')}</button>`}`
  return `<header class="tb"><div class="wk">${nav}</div><div class="seg" role="tablist" aria-label="${t('Views', 'Vues')}">${seg('week', t('Week', 'Semaine'))}${seg('month', t('Month', 'Mois'))}${seg('export', t('Export', 'Export'), pending ? `<span class="count wait" aria-label="${t(`${pending} weeks wait`, `${pending} semaines attendent`)}">${pending}</span>` : '')}${seg('import', t('Import', 'Import'))}${seg('settings', t('Settings', 'Réglages'), google ? `<span class="count wait" aria-label="${t('Google is not connected', 'Google n’est pas connecté')}">!</span>` : '')}</div><button type="button" class="icon kb" data-a="help" aria-label="${t('Keyboard shortcuts', 'Raccourcis clavier')}" aria-expanded="${st.help}">${icon('keyboard')}</button></header>`
}
function help() {
  const k = (keys, what) => `<div><span>${keys.split(' ').map((x) => `<kbd>${x}</kbd>`).join('')}</span>${what}</div>`
  return `<section class="help" aria-label="${t('Keyboard shortcuts', 'Raccourcis clavier')}">${k('↑ ↓ ← →', t('Move between cells', 'Passer d’une case à l’autre'))}${k('Enter', t('Save the cell, go down', 'Enregistrer la case, descendre'))}${k('Esc', t('Undo the cell', 'Annuler la case'))}${k('Ctrl Enter', t('New line', 'Nouvelle ligne'))}${k('Ctrl D', t('Duplicate with the times', 'Dupliquer avec les temps'))}${k('Ctrl Shift D', t('Same subject, empty days', 'Même sujet, jours vides'))}${k('Ctrl Del', t('Delete the line (undo in the bar)', 'Supprimer la ligne (annuler dans la barre)'))}${k('Alt ← →', t('Previous / next week', 'Semaine précédente / suivante'))}<button type="button" class="icon" data-a="help" aria-label="${t('Close the shortcuts', 'Fermer les raccourcis')}">${icon('x')}</button></section>`
}
function nowCard() {
  const tm = st.timer
  if (tm) {
    const p = byCode(tm.projectCode)
    return `<section class="now${st.stale ? ' stale' : ''}" aria-label="${t('Timer', 'Chrono')}"><div class="now-h"><span class="dot ${st.stale ? 'wait' : 'run'}"></span><span class="up">${st.stale ? t('Still running: forgotten?', 'Toujours en cours : oublié ?') : t('Timer running', 'Chrono en cours')}</span></div>
      <b class="now-s">${esc(tm.subject || t('No subject', 'Sans sujet'))}</b><span class="dim">${esc(p ? p.client + ' › ' + p.project : tm.projectCode)}</span><span class="clock mono" data-clock>${elapsed(Date.now() - tm.startedAt)}</span>
      <div class="row"><button type="button" class="primary sm" data-a="timer-stop">${icon('stop')}${t('Stop and charge', 'Arrêter et imputer')}</button><button type="button" class="icon" data-a="timer-cancel" aria-label="${t('Discard the timer', 'Abandonner le chrono')}" title="${t('Discard: nothing is charged', 'Abandonner : rien n’est imputé')}">${icon('x')}</button>${st.stale ? `<button type="button" class="ghost sm" data-a="stale-keep">${t('Keep it running', 'Le laisser tourner')}</button>` : ''}</div></section>`
  }
  return `<form class="now idle${st.timerHint ? ' hint' : ''}" data-form="timer" aria-label="${t('Start a timer', 'Démarrer un chrono')}"><div class="now-h"><span class="up">${t('Timer', 'Chrono')}</span></div><select data-bind="tProject" data-focus="t-project" aria-label="${t('Timer project', 'Projet du chrono')}">${projectOptions(st.projects, st.tProject)}</select><input data-bind="tSubject" data-focus="t-subject" value="${esc(st.tSubject)}" placeholder="${t('Subject: BLE-421, a label…', 'Sujet : BLE-421, un libellé…')}" aria-label="${t('Timer subject', 'Sujet du chrono')}"/><button type="submit" class="sm"${st.tProject ? '' : ' disabled'}>${icon('play')}${t('Start', 'Démarrer')}</button></form>`
}
function dayList() {
  const d = weekDates(st.week)
  const totals = d.map((_, i) => sum(st.entries.map((e) => e.days[i])))
  return `<section class="wkl" aria-labelledby="wkl-h"><h2 id="wkl-h" class="up">${t('Days', 'Jours')}</h2><ul class="days">${d.map((date, i) => { const s = dayState(totals[i], date); const on = st.day === i; return `<li><button type="button" class="dayb ${s}${on ? ' on' : ''}" data-a="day:${i}" data-i="${i}" aria-pressed="${on}"><span class="dn">${DAYS[i]} <span class="dim">${parse(date).getDate()}</span>${date === today() ? `<span class="pill">${t('Today', 'Aujourd’hui')}</span>` : ''}</span><span class="mono dv tot ${s}" style="${dayTint(totals[i])}">${num(totals[i])}</span>${s === 'under' ? `<span class="sr"> ${t('not a full day', 'journée incomplète')}</span>` : s === 'over' ? `<span class="sr"> ${t('more than a day', 'plus d’une journée')}</span>` : ''}<i class="fill" style="width:${Math.min(1, totals[i]) * 100}%"></i></button></li>` }).join('')}</ul>
    <div class="wtot"><span>${t('Week', 'Semaine')}</span><span class="mono"><b>${num(sum(totals))}</b> / 5 ${t('d', 'j')}</span></div></section>`
}
function meetBox() {
  const m = st.meetings
  const ready = m ? m.filter((x) => st.meetingProject[x.id] && x.value).length : 0
  const add = t('Add', 'Ajouter'), skip = t('Dismiss', 'Ignorer')
  const ti = weekDates(st.week).indexOf(today()), day = m && st.meetDay
  const status = !m ? (ti < 0 ? t('Your Google Calendar meetings of the week, to charge here.', 'Vos réunions Google Calendar de la semaine, à imputer ici.') : t('Your Google Calendar meetings, to charge here.', 'Vos réunions Google Calendar, à imputer ici.')) : m.length ? (day ? t(`${m.length} to charge today`, `${m.length} à imputer aujourd’hui`) : t(`${m.length} to charge`, `${m.length} à imputer`)) : day ? t('No meeting left to charge today.', 'Plus aucune réunion à imputer aujourd’hui.') : t('No meeting left to charge this week.', 'Plus aucune réunion à imputer cette semaine.')
  const load = (x, label, cls = '') => `<button type="button" class="sm wide${cls}" data-a="meet-load${x ? `:${x}` : ''}"${st.chargeBusy ? ' disabled' : ''}>${x !== 'week' ? icon('calendar') : ''}${st.chargeBusy === (x || 'week') ? t('Loading…', 'Chargement…') : label}</button>`
  const rows = (m || []).map((x) => `<li class="mrow" data-id="${esc(x.id)}"><div class="wh"><b>${esc(x.title)}</b></div><p class="dim">${DAYS[x.day]} ${x.start} · ${x.minutes} min</p>
    <select data-meeting="${esc(x.id)}" aria-label="${t('Project of', 'Projet de')} ${esc(x.title)}">${projectOptions(st.projects, st.meetingProject[x.id] || '')}</select>${x.guess && st.meetingProject[x.id] === x.guess.projectCode ? `<p class="dim guess">${{ history: t('Proposed: charged there before', 'Proposé : déjà imputée sur ce projet'), title: t('Proposed from the title', 'Proposé d’après le libellé'), attendees: t('Proposed from the participants', 'Proposé d’après les participants') }[x.guess.why]}</p>` : ''}
    <div class="row"><input class="mono" data-mtime="${esc(x.id)}" data-focus="mt-${esc(x.id)}" value="${x.value ? num(x.value) : ''}" placeholder="·" inputmode="decimal" aria-label="${t('Time of', 'Temps de')} ${esc(x.title)}" title="${t('0.25, 1h30, 45min…', '0,25, 1h30, 45min…')}"/><button type="button" class="sm" data-a="meet-add:${esc(x.id)}"${st.meetingProject[x.id] && x.value ? '' : ' disabled'} aria-label="${add} ${esc(x.title)}">${icon('plus')}${add}</button><span class="grow"></span><button type="button" class="icon" data-a="meet-skip:${esc(x.id)}" aria-label="${skip} ${esc(x.title)}" title="${t('Dismiss: it will not be offered again', 'Ignorer : elle ne sera plus proposée')}">${icon('x')}</button></div></li>`).join('')
  return `<section class="meet" aria-labelledby="meet-h"><div class="row"><h2 id="meet-h" class="up">${t('Meetings', 'Réunions')}</h2><span class="grow"></span>${ready > 1 ? `<button type="button" class="ghost sm" data-a="meet-all">${t(`Add all ${ready}`, `Tout ajouter (${ready})`)}</button>` : ''}</div><p class="dim">${status}</p>${st.chargeErr ? `<p class="err" role="alert">${icon('alert', 12)} ${esc(st.chargeErr)}</p><button type="button" class="ghost sm" data-a="view:settings">${icon('options')}${t('Settings', 'Réglages')}</button>` : ''}${m ? '' : ti < 0 ? load('', t('Load my meetings', 'Charger mes réunions')) : `<div class="two">${load('day', t('Today', 'Aujourd’hui'))}${load('week', t('Week', 'Semaine'))}</div>`}${rows ? `<ul class="mlist">${rows}</ul>` : ''}${day ? load('week', t('Whole week', 'Toute la semaine'), ' ghost') : ''}</section>`
}
function lineMenu() {
  const one = st.sel.size === 1 && st.entries.find((e) => st.sel.has(e.id))
  const item = (a, ic, label, cls = '') => `<button type="button" role="menuitem" class="${cls}" data-a="${a}">${icon(ic)}${label}</button>`
  return `<div class="ctx" role="menu" aria-label="${t('Selected lines', 'Lignes sélectionnées')}" style="left:${st.menu.x}px;top:${st.menu.y}px"><div class="ctx-h">${one ? esc(one.subject || t('Line', 'Ligne')) : t(`${st.sel.size} lines`, `${st.sel.size} lignes`)}</div>
    ${item('bulk-dup:1', 'copy', t('Duplicate with the times', 'Dupliquer avec les temps'))}${item('bulk-dup:0', 'plus', t('Same subject, empty days', 'Même sujet, jours vides'))}
    <label class="ctx-move">${icon('jump')}<select data-ctx-move aria-label="${t('Move to project', 'Déplacer vers le projet')}">${projectOptions(st.projects, '', t('Move to project…', 'Déplacer vers le projet…'))}</select></label>
    <hr/>${item('bulk-del', 'trash', t('Delete', 'Supprimer'), 'danger-text')}</div>`
}
function body() {
  if (st.view === 'week') return weekView()
  if (st.view === 'month') return monthView()
  if (st.view === 'export') return exportView()
  if (st.view === 'import') return importView()
  return settingsView()
}
function bottom() {
  if (st.view === 'export' && st.exp && st.exp.week === st.week && st.exp.google) return exportBar()
  if (st.view === 'week' && st.sel.size) {
    return `<footer class="sb bulk" role="toolbar" aria-label="${t('Selected lines', 'Lignes sélectionnées')}"><b>${t(`${st.sel.size} selected`, `${st.sel.size} sélectionnée${st.sel.size > 1 ? 's' : ''}`)}</b><button type="button" class="ghost sm" data-a="bulk-dup:1">${icon('copy')}${t('Duplicate', 'Dupliquer')}</button><button type="button" class="ghost sm" data-a="bulk-dup:0">${icon('plus')}${t('Empty copies', 'Copies vides')}</button><select data-bulk="project" aria-label="${t('Move the selected lines to', 'Déplacer les lignes sélectionnées vers')}">${projectOptions(st.projects, st.bulkProject, t('Move to project…', 'Déplacer vers le projet…'))}</select><button type="button" class="ghost sm" data-a="bulk-move"${st.bulkProject ? '' : ' disabled'}>${t('Move', 'Déplacer')}</button><button type="button" class="ghost sm danger-text" data-a="bulk-del">${icon('trash')}${t('Delete', 'Supprimer')}</button><span class="grow"></span><button type="button" class="ghost sm" data-a="sel-none">${t('Clear the selection', 'Vider la sélection')}</button></footer>`
  }
  const s = st.status
  return `<footer class="sb" role="status">${s ? `<span class="${s.tone}">${s.tone === 'err' ? icon('alert', 12) : s.tone === 'ok' ? icon('check', 12) : ''}${esc(s.text)}</span>${s.action ? `<button type="button" class="ghost sm" data-a="${s.action}">${s.action === 'undo' ? t('Undo', 'Annuler') : t('Close', 'Fermer')}</button>` : ''}` : `<span class="dim">${st.view === 'week' ? t(`${st.entries.length} lines · a day takes 0.25, 1h30, 45min or 9:00-10:30 · <kbd>?</kbd> shortcuts`, `${st.entries.length} lignes · un jour prend 0,25, 1h30, 45min ou 9:00-10:30 · <kbd>?</kbd> raccourcis`) : ''}</span>`}</footer>`
}

function weekView() {
  const dates = weekDates(st.week)
  const list = groups()
  const all = st.entries.length && st.entries.every((e) => st.sel.has(e.id))
  let r = -1
  const line = (e) => {
    r++
    const pick = !byCode(e.projectCode)
    return `<tr class="ln${st.sel.has(e.id) ? ' sel' : ''}" data-id="${esc(e.id)}">
      <td class="ck"><input type="checkbox" data-sel="${esc(e.id)}"${st.sel.has(e.id) ? ' checked' : ''} aria-label="${t('Select', 'Sélectionner')} ${esc(e.subject || t('line', 'la ligne'))}"/></td>
      <td class="sbj"><div>${pick ? `<select class="cell pick" data-line="${esc(e.id)}" data-field="projectCode" data-r="${r}" data-c="0" data-focus="${esc(e.id)}-0" aria-label="${t('Project', 'Projet')}">${projectOptions(st.projects, e.projectCode)}</select>` : ''}<input class="cell" data-line="${esc(e.id)}" data-field="subject" data-r="${r}" data-c="1" data-focus="${esc(e.id)}-1" value="${esc(e.subject)}" placeholder="${t('Subject', 'Sujet')}" aria-label="${t('Subject', 'Sujet')}"/>${isEstimate(e.projectCode) ? `<select class="est" data-line="${esc(e.id)}" data-field="chiffrageForProjectCode" aria-label="${t('Estimate for', 'Chiffrage pour')}">${projectOptions(st.projects, e.chiffrageForProjectCode || '', t('for…', 'pour…'), st.cfg.chiffrageProjectCode)}</select>` : ''}</div></td>
      ${e.days.map((v, i) => `<td class="d c${i}"><input class="cell mono" data-line="${esc(e.id)}" data-field="day" data-day="${i}" data-r="${r}" data-c="${i + 2}" data-focus="${esc(e.id)}-${i + 2}" value="${v ? num(v) : ''}" placeholder="·" aria-label="${esc(e.subject)} ${DAYS[i]}" inputmode="decimal"/></td>`).join('')}
      <td class="tt mono">${num(sum(e.days))}</td></tr>`
  }
  const rows = list.map(([code, items]) => {
    const p = byCode(code)
    const sub = dates.map((_, i) => sum(items.map((e) => e.days[i])))
    return `<tr class="grp"><td colspan="2"><div class="gh">${p ? `<span class="client">${esc(p.client)}</span><b>${esc(p.project)}</b><span class="mono code">${esc(p.projectCode)}</span>` : `<b>${t('No project yet', 'Pas encore de projet')}</b><span class="client">${t('pick one on the line', 'choisissez-le sur la ligne')}</span>`}</div></td>${sub.map((v, i) => `<td class="d c${i} mono">${v ? num(v) : ''}</td>`).join('')}<td class="tt mono strong">${num(sum(sub))}</td></tr>${items.map(line).join('')}`
  }).join('')
  const grid = st.entries.length ? `<table class="g" data-day="${st.day}"><thead><tr><th class="ck"><input type="checkbox" data-sel="all"${all ? ' checked' : ''} aria-label="${t('Select every line', 'Sélectionner toutes les lignes')}"/></th><th>${t('Project · subject', 'Projet · sujet')}</th>${dates.map((d, i) => `<th class="d c${i}${d === today() ? ' td' : ''}">${DAYS[i]} <span class="mono">${parse(d).getDate()}</span></th>`).join('')}<th class="tt">Σ</th></tr></thead><tbody>${rows}</tbody></table>`
    : `<div class="empty"><b>${t(`No line on ${weekLabel(st.week)}`, `Aucune ligne du ${weekLabel(st.week)}`)}</b><span>${t('Add time above, press <kbd>Ctrl</kbd><kbd>Enter</kbd> for an empty line, or take what waits in To charge.', 'Ajoutez du temps au-dessus, faites <kbd>Ctrl</kbd><kbd>Entrée</kbd> pour une ligne vide, ou reprenez ce qui attend dans À imputer.')}</span><button type="button" data-a="add-line">${icon('plus')}${t('New line', 'Nouvelle ligne')}</button></div>`
  const q = st.quick
  const quick = `<form class="quick" data-form="quick" aria-label="${t('Add time', 'Ajouter du temps')}"><select data-q="project" aria-label="${t('Project', 'Projet')}">${projectOptions(st.projects, q.project)}</select><input data-q="subject" value="${esc(q.subject)}" placeholder="${t('Subject', 'Sujet')}" aria-label="${t('Subject', 'Sujet')}"/><select data-day-pick aria-label="${t('Day', 'Jour')}">${DAYS.map((d, i) => `<option value="${i}"${st.day === i ? ' selected' : ''}>${d} ${parse(dates[i]).getDate()}</option>`).join('')}</select><input class="mono" data-q="value" value="${esc(q.value)}" placeholder="1h30" aria-label="${t('Time', 'Temps')}"/><button type="submit" title="${t('Same project and subject as a line: the time goes to that line', 'Même projet et même sujet qu’une ligne : le temps va sur cette ligne')}"${q.project && q.subject && q.value ? '' : ' disabled'}>${t('Add', 'Ajouter')}</button><span class="grow"></span><button type="button" class="ghost sm" data-a="add-line">${icon('plus')}${t('Line', 'Ligne')}</button></form>`
  return `<div class="split"><section class="pane">${quick}${grid}</section>${charge()}</div>`
}
function charge() {
  const sug = (st.agents && st.agents.suggestions) || []
  const unmapped = (st.agents && st.agents.unmapped) || []
  const n = sug.length, ready = sug.filter((s) => sum(sugDays(s))).length
  const add = t('Add', 'Ajouter'), skip = t('Dismiss', 'Ignorer')
  const cells = (days, i) => `<span class="mini">${days.map((v, d) => `<input class="mono${v ? ' on' : ''}" data-sug="${i}:${d}" data-focus="sug-${i}-${d}" value="${v ? num(v) : ''}" placeholder="·" inputmode="decimal" aria-label="${DAYS[d]}" title="${DAYS[d]}"/>`).join('')}</span>`
  const rows = sug.map((s, i) => {
    const p = byCode(s.projectCode), days = sugDays(s)
    return `<li class="wrow" data-id="${esc(sugKey(s))}"><span class="tile">${icon('persona')}</span><div class="wt"><div class="wh"><b>${esc(s.subject)}</b><span>${Math.round(s.minutes)} min</span><button type="button" class="icon" data-a="sug-skip:${i}" aria-label="${skip} ${esc(s.subject)}" title="${t('Dismiss: it comes back only if your agents spend time on it again', 'Ignorer : elle ne revient que si vos agents y repassent du temps')}">${icon('x')}</button></div><div class="wl"><span class="sub">${esc(p ? p.project : s.projectCode)}</span><span class="mono">${num(sum(days))}</span><button type="button" class="sm" data-a="sug-add:${i}"${sum(days) ? '' : ' disabled'} aria-label="${add} ${esc(s.subject)}">${icon('plus')}${add}</button></div></div>${cells(days, i)}</li>`
  }).join('')
  const un = unmapped.map((u, i) => `<li class="wrow quiet" data-id="${esc(u.project)}"><span class="tile">${icon('alert')}</span><div class="wt"><div class="wh"><b>${esc(u.name)}</b><span>${u.minutes} min</span><button type="button" class="icon" data-a="un-skip:${i}" aria-label="${skip} ${esc(u.name)}" title="${t('Dismiss: it comes back only if your agents spend time on it again', 'Ignorer : elle ne revient que si vos agents y repassent du temps')}">${icon('x')}</button></div><div class="wl"><span class="sub">${t('No timesheet project yet.', 'Pas encore de projet timesheet.')}</span><button type="button" class="ghost sm" data-a="map">${t('Map it', 'L’associer')}</button></div></div></li>`).join('')
  return `<aside class="charge" aria-labelledby="tc"><section class="waitbox${n ? '' : ' idle'}"><header><h2 id="tc" class="up">${t('To charge', 'À imputer')}</h2>${n ? `<span class="count wait">${n}</span>` : ''}<span class="grow"></span>${ready > 1 ? `<button type="button" class="ghost sm" data-a="charge-all">${t(`Add all ${ready}`, `Tout ajouter (${ready})`)}</button>` : ''}</header>
    <p class="dim lead">${t('Your agents’ time. Change the days before adding, or dismiss a line: it comes back only if they spend time on it again.', 'Le temps de vos agents. Modifiez les jours avant d’ajouter, ou ignorez une ligne : elle ne revient que si vos agents y repassent du temps.')}</p>
    ${rows || un ? `<ul class="wlist">${rows}${un}</ul>` : `<p class="dim pad">${t('Nothing to charge this week.', 'Rien à imputer cette semaine.')}</p>`}</section></aside>`
}

function newExport() { return { week: st.week, google: null, ts: null, slack: null, jira: null, posted: {}, sel: {}, filter: 'all', pending: true, focus: '', confirm: '', busy: '', err: {} } }
async function loadExport() {
  if (!st.exp || st.exp.week !== st.week) st.exp = newExport()
  const x = st.exp
  x.google = await call('google.status')
  render()
  const take = (k, p) => p.then((v) => { x[k] = v }).catch((e) => { x.err[k] = e.message })
  await Promise.all([
    x.google.connected ? take('ts', call('timesheet.prepare', x.week)) : null,
    take('slack', call('slack.prepare', x.week).then(async (p) => { x.posted = await call('slack.posted', x.week); x.sel = Object.fromEntries(p.messages.map((m) => [m.channelId, [...m.recipients]])); return p })),
    take('jira', call('jira.prepare', x.week))
  ])
  render()
}
function exportRows(x) {
  const rows = []
  if (x.ts) x.ts.cells.forEach((c, i) => rows.push({ id: 'ts' + i, target: 'ts', item: `${c.a1}`, sub: c.projectLabel, day: c.date, value: c.clearing ? '—' : num(c.value), state: x.ts.missingCodes.includes(c.projectCode) ? 'blocked' : c.clearing ? 'clear' : x.ts.writtenAt ? 'rewrite' : 'write', c }))
  if (x.slack) x.slack.messages.forEach((m) => m.recipients.forEach((r) => { const on = (x.sel[m.channelId] || []).includes(r); const done = (x.posted[m.channelId] || []).includes(r); rows.push({ id: `sl-${m.channelId}-${r}`, target: 'slack', item: r, sub: m.channelId, day: '', value: '', state: !on ? 'skip' : done ? 'update' : isPerson(r) ? 'dm' : 'post', m, r, on }) }))
  if (x.jira) x.jira.items.forEach((j) => rows.push({ id: 'j-' + j.slot, target: 'jira', item: j.key, sub: '', day: j.date, value: j.seconds ? hm(j.seconds / 3600 / x.jira.hoursPerDay, x.jira.hoursPerDay) : '—', state: j.status, j }))
  return rows
}
const LABEL = () => ({ write: ['neutral', t('write', 'écrire')], rewrite: ['neutral', t('rewrite', 'réécrire')], clear: ['neutral', t('clear', 'vider')], blocked: ['err', t('blocked', 'bloqué')], post: ['neutral', t('new', 'nouveau')], dm: ['neutral', t('new DM', 'nouveau MP')], update: ['ok', t('update', 'mise à jour')], skip: ['off', t('skipped', 'ignoré')], new: ['neutral', t('add', 'ajout')], changed: ['neutral', t('update', 'mise à jour')], removed: ['neutral', t('delete', 'suppression')], sent: ['ok', t('in Jira', 'dans Jira')] })
const TGT = () => ({ ts: ['sheet', 'Timesheet'], slack: ['chat', 'Slack'], jira: ['ticket', 'Jira'] })
function exportView() {
  const x = st.exp
  const strip = `<div class="weeks" role="list" aria-label="${t('Recent weeks', 'Semaines récentes')}">${st.weeks.map((w) => { const d = (v, label) => `<i class="${v === null ? 'none' : v ? 'ok' : w.week === thisWeek() ? 'todo' : 'wait'}" title="${label} : ${v === null ? t('nothing to send', 'rien à envoyer') : v ? t('sent', 'envoyé') : t('to send', 'à envoyer')}"></i>`; return `<button type="button" role="listitem" class="wkb${w.week === st.week ? ' on' : ''}" data-a="goweek:${w.week}" aria-label="${weekLabel(w.week)}"><span class="mono">${t('W', 'S')}${weekNumber(w.week)}</span><span class="dots">${d(w.ts, 'Timesheet')}${d(w.slack, 'Slack')}${d(w.jira, 'Jira')}</span></button>` }).join('')}<span class="legend"><i class="ok"></i>${t('sent', 'envoyé')} <i class="wait"></i>${t('waits for you', 'vous attend')} <i class="todo"></i>${t('this week', 'cette semaine')}</span></div>`
  if (!x || !x.google || (!x.slack && !x.err.slack)) return `${strip}<p class="loading"><span class="spin"></span>${t(`Preparing ${weekLabel(st.week)}…`, `Préparation du ${weekLabel(st.week)}…`)}</p>`
  const rows = exportRows(x)
  const pend = (r) => ['write', 'clear', 'blocked', 'post', 'dm', 'new', 'changed', 'removed'].includes(r.state)
  const count = (tg) => rows.filter((r) => r.target === tg && pend(r)).length
  const shown = rows.filter((r) => (x.filter === 'all' || r.target === x.filter) && (!x.pending || pend(r) || r.state === 'skip'))
  const f = (id, label, n) => `<button type="button" role="tab" aria-selected="${x.filter === id}" data-a="xf:${id}">${label} <span class="mono dim">${n}</span></button>`
  const focus = rows.find((r) => r.id === x.focus) || shown.find((r) => r.target === 'slack') || shown[0]
  const errs = Object.entries(x.err).map(([k, e]) => `<p class="err xerr" role="alert">${icon('alert', 12)} ${esc(TGT()[k][1])} : ${esc(e)}</p>`).join('')
  const head = `<div class="xhead"><div class="seg" role="tablist" aria-label="${t('Target', 'Cible')}">${f('all', t('All', 'Tout'), count('ts') + count('slack') + count('jira'))}${f('ts', 'Timesheet', count('ts'))}${f('slack', 'Slack', count('slack'))}${f('jira', 'Jira', count('jira'))}</div><button type="button" class="toggle" aria-pressed="${x.pending}" data-a="xpending">${icon(x.pending ? 'check' : 'list', 12)}${t('Pending only', 'À envoyer seulement')}</button>${st.week === thisWeek() ? `<span class="dim" title="${t('This week is not over: a send now is replaced by the next one, an empty day clears its cell.', 'La semaine n’est pas finie : un envoi maintenant est remplacé par le suivant, un jour vide vide sa case.')}">${t('Week not over: a send now is replaced by the next one.', 'Semaine en cours : un envoi maintenant est remplacé par le suivant.')}${st.cfg.autoExport ? t(` Timesheet auto-written at ${st.cfg.autoExportHour}:00.`, ` Timesheet écrite automatiquement à ${st.cfg.autoExportHour} h.`) : ''}</span>` : ''}</div>`
  const google = x.google.connected ? '' : `<tr class="row-err"><td>${icon('sheet', 12)} Timesheet</td><td colspan="4">${t('Google is not connected: the timesheet cannot be read or written.', 'Google n’est pas connecté : la timesheet ne peut être ni lue ni écrite.')}</td><td><button type="button" class="ghost sm" data-a="view:settings">${t('Settings', 'Réglages')}</button></td></tr>`
  const blocked = x.ts && x.ts.missingCodes.length ? `<tr class="row-err"><td>${icon('alert', 12)} Timesheet</td><td colspan="4">${t(`${esc(x.ts.missingCodes.join(', '))} is no longer in the timesheet: refresh the project list or move its lines. Writing is blocked.`, `${esc(x.ts.missingCodes.join(', '))} n’est plus dans la timesheet : actualisez la liste des projets ou déplacez ses lignes. L’écriture est bloquée.`)}</td><td><button type="button" class="ghost sm" data-a="view:week">${t('Lines', 'Lignes')}</button></td></tr>` : ''
  const L = LABEL(), T = TGT()
  const table = `<table class="xt"><thead><tr><th>${t('Target', 'Cible')}</th><th>${t('Item', 'Élément')}</th><th>${t('Day', 'Jour')}</th><th class="r">${t('Value', 'Valeur')}</th><th>${t('State', 'État')}</th><th><span class="sr">${t('Include', 'Inclure')}</span></th></tr></thead><tbody>${google}${blocked}${shown.map((r) => `<tr class="${r === focus ? 'focus' : ''}${r.state === 'sent' || r.state === 'skip' ? ' quiet' : ''}" data-a="xfocus:${esc(r.id)}"><td>${icon(T[r.target][0], 12)} ${T[r.target][1]}</td><td class="it"><button type="button" class="link-row" data-a="xfocus:${esc(r.id)}" aria-label="${t('Preview', 'Aperçu de')} ${esc(r.item)}"><span class="${r.target === 'slack' ? '' : 'mono'}">${esc(r.item)}</span></button>${r.sub ? `<span class="dim"> ${esc(r.sub)}</span>` : ''}</td><td>${r.day ? `${DAYS[(parse(r.day).getDay() + 6) % 7]} ${parse(r.day).getDate()}` : ''}</td><td class="r mono">${r.value}</td><td><span class="chip ${L[r.state][0]}">${L[r.state][1]}</span></td><td>${r.target === 'slack' ? `<input type="checkbox" data-rcpt="${esc(r.m.channelId)}|${esc(r.r)}"${r.on ? ' checked' : ''} aria-label="${t('Send to', 'Envoyer à')} ${esc(r.item)}"/>` : ''}</td></tr>`).join('') || `<tr><td colspan="6" class="dim">${t('Nothing pending for this target.', 'Rien à envoyer pour cette cible.')} <button type="button" class="ghost sm" data-a="xpending">${t('Show everything', 'Tout afficher')}</button></td></tr>`}</tbody></table>`
  return `${strip}${head}${errs}<div class="xsplit"><div class="xscroll">${table}</div>${preview(focus)}</div>`
}
function preview(r) {
  if (!r) return `<aside class="pv"><p class="dim">${t('Pick a row to see what is sent.', 'Choisissez une ligne pour voir ce qui part.')}</p></aside>`
  if (r.target === 'slack') return `<aside class="pv" aria-label="${t('Message preview', 'Aperçu du message')}"><h3>${esc(r.m.channelId)} → ${esc(r.item)}</h3><p class="dim">${r.on ? (r.state === 'update' ? t('Already posted: the message is edited in place.', 'Déjà publié : le message est modifié sur place.') : t('A new message.', 'Un nouveau message.')) : t('Not sent this time.', 'Pas envoyé cette fois.')} ${t('Bold and italics are applied in Slack.', 'Le gras et l’italique s’appliquent dans Slack.')}</p><pre class="msg">${esc(r.m.text)}</pre></aside>`
  if (r.target === 'ts') return `<aside class="pv" aria-label="${t('Cell preview', 'Aperçu de la case')}"><h3><span class="mono">${esc(r.item)}</span> · ${esc(r.c.clientLabel)} › ${esc(r.c.projectLabel)}</h3><p class="dim">${DAYS[r.c.dayIndex]} ${dayMonth(r.c.date)} · ${t('tab', 'onglet')} « ${esc(st.cfg.detailSheetName)} »</p><dl><dt>${t('Value', 'Valeur')}</dt><dd class="mono">${r.value}</dd><dt>${t('Note', 'Note')}</dt><dd><pre class="msg">${esc(r.c.note || t('(cleared)', '(vidée)'))}</pre></dd></dl></aside>`
  const what = { new: t('A new worklog.', 'Un nouveau worklog.'), changed: t('The worklog made last time is updated.', 'Le worklog fait la dernière fois est mis à jour.'), removed: t('The day was emptied: the worklog is deleted.', 'Le jour a été vidé : le worklog est supprimé.'), sent: t('Already in Jira, unchanged.', 'Déjà dans Jira, inchangé.') }[r.state]
  return `<aside class="pv" aria-label="${t('Worklog preview', 'Aperçu du worklog')}"><h3 class="mono">${esc(r.item)}</h3><p class="dim">${dayMonth(r.j.date)} ${t('at', 'à')} 9:00 · ${r.value} · 1 ${t('d', 'j')} = ${st.exp.jira.hoursPerDay} h</p><p>${what}</p></aside>`
}
function exportBar() {
  const x = st.exp
  const rows = exportRows(x)
  const ts = x.ts && !x.ts.missingCodes.length ? x.ts.cells.length : 0
  const sl = rows.filter((r) => r.target === 'slack' && r.on).length
  const ji = rows.filter((r) => r.target === 'jira' && r.state !== 'sent').length
  const s = st.status
  const msg = s ? `<span class="${s.tone}">${s.tone === 'err' ? icon('alert', 12) : icon('check', 12)}${esc(s.text)}</span>` : ''
  if (x.confirm) {
    const parts = { ts: t(`write ${ts} timesheet cells`, `écrire ${ts} cases de la timesheet`), slack: t(`post ${sl} Slack messages`, `publier ${sl} messages Slack`), jira: t(`send ${ji} Jira worklogs`, `envoyer ${ji} worklogs Jira`) }
    const what = x.confirm === 'all' ? [ts && parts.ts, sl && parts.slack, ji && parts.jira].filter(Boolean).join(', ') : parts[x.confirm]
    return `<footer class="sb confirm" role="group" aria-label="${t('Confirm', 'Confirmer')}"><span>${icon('alert', 12)} ${t(`For ${weekLabel(x.week)}: ${what}?`, `Pour le ${weekLabel(x.week)} : ${what} ?`)}</span><span class="grow"></span><button type="button" class="ghost sm" data-a="xno">${t('Cancel', 'Annuler')}</button><button type="button" class="primary sm" data-a="xgo" data-focus="xgo"${x.busy ? ' disabled' : ''}>${x.busy ? t('Sending…', 'Envoi…') : t('Confirm', 'Confirmer')}</button></footer>`
  }
  return `<footer class="sb act">${msg}<span class="grow"></span><button type="button" class="ghost sm" data-a="xask:ts"${ts && x.google.connected ? '' : ' disabled'}>${icon('sheet')}${t('Write timesheet', 'Écrire la timesheet')} <span class="mono">${ts}</span></button><button type="button" class="ghost sm" data-a="xask:slack"${sl ? '' : ' disabled'}>${icon('send')}${t('Post Slack', 'Publier sur Slack')} <span class="mono">${sl}</span></button><button type="button" class="ghost sm" data-a="xask:jira"${ji && x.jira && x.jira.accounts ? '' : ' disabled'}>${icon('ticket')}${t('Send Jira', 'Envoyer à Jira')} <span class="mono">${ji}</span></button><button type="button" class="primary sm" data-a="xask:all"${ts || sl || ji ? '' : ' disabled'}>${t('Send all', 'Tout envoyer')}</button></footer>`
}
async function send(which) {
  const x = st.exp
  x.busy = which; render()
  const done = [], errs = []
  const rows = exportRows(x)
  try {
    if ((which === 'ts' || which === 'all') && x.ts && !x.ts.missingCodes.length && x.google.connected) { const r = await call('timesheet.write', x.week); done.push(t(`${r.written} cells written, ${r.cleared} cleared`, `${r.written} cases écrites, ${r.cleared} vidées`)); x.ts = await call('timesheet.prepare', x.week) }
    if ((which === 'slack' || which === 'all') && rows.some((r) => r.target === 'slack' && r.on)) { const r = await call('slack.post', x.week, x.sel); done.push(t(`Slack ${r.posted} posted, ${r.updated} updated`, `Slack : ${r.posted} publiés, ${r.updated} mis à jour`)); errs.push(...r.errors); x.posted = await call('slack.posted', x.week) }
    if ((which === 'jira' || which === 'all') && rows.some((r) => r.target === 'jira' && r.state !== 'sent')) { const r = await call('jira.send', x.week); done.push(t(`Jira ${r.posted} added, ${r.updated} updated, ${r.deleted} deleted`, `Jira : ${r.posted} ajoutés, ${r.updated} mis à jour, ${r.deleted} supprimés`)); errs.push(...r.errors); x.jira = await call('jira.prepare', x.week) }
  } catch (e) { errs.push(e.message) }
  x.busy = ''; x.confirm = ''
  say(errs.length ? `${done.join(' · ')}${done.length ? ' · ' : ''}${t(`${errs.length} failed: `, `${errs.length} en échec : `)}${errs.join(' · ')}` : done.join(' · '), errs.length ? 'err' : 'ok')
  render()
  loadWeeks()
}

function monthView() {
  const f = st.month
  const last = new Date(f.getFullYear(), f.getMonth() + 1, 0)
  const weeks = []
  for (let w = mondayOf(f); w <= mondayOf(last); w = addWeeks(w, 1)) weeks.push(w)
  const inMonth = (d) => parse(d).getMonth() === f.getMonth()
  const byDate = {}, byProject = new Map()
  for (const e of st.monthEntries) weekDates(e.weekStart).forEach((d, i) => { const v = e.days[i]; if (!v || !inMonth(d)) return; byDate[d] = (byDate[d] || 0) + v; const p = byProject.get(e.projectCode) || byProject.set(e.projectCode, { total: 0, subjects: new Map() }).get(e.projectCode); p.total += v; p.subjects.set(e.subject, (p.subjects.get(e.subject) || 0) + v) })
  const total = sum(Object.values(byDate))
  const days = weeks.flatMap(weekDates).filter(inMonth)
  const under = days.filter((d) => d < today() && Math.abs((byDate[d] || 0) - 1) > 1e-9).length
  const cal = `<table class="mt"><thead><tr><th>${t('Week', 'Semaine')}</th>${DAYS.map((d) => `<th class="d">${d}</th>`).join('')}<th class="tt">Σ</th></tr></thead><tbody>${weeks.map((w) => { const ds = weekDates(w); return `<tr><td><button type="button" class="ghost sm" data-a="goweek:${w}:week" aria-label="${t('Open', 'Ouvrir')} ${weekLabel(w)}"><span class="mono">${t('W', 'S')}${weekNumber(w)}</span></button></td>${ds.map((d) => inMonth(d) ? `<td class="d"><span class="dn">${parse(d).getDate()}</span><span class="mono tot ${dayState(byDate[d] || 0, d)}" style="${dayTint(byDate[d] || 0)}">${byDate[d] ? num(byDate[d]) : d < today() ? '0' : '·'}</span></td>` : '<td class="d out"></td>').join('')}<td class="tt mono">${num(sum(ds.filter(inMonth).map((d) => byDate[d] || 0)))}</td></tr>` }).join('')}</tbody><tfoot><tr><td colspan="6">${t(`${days.length} working days · ${under} past day${under === 1 ? '' : 's'} not at 1`, `${days.length} jours ouvrés · ${under} jour${under > 1 ? 's' : ''} passé${under > 1 ? 's' : ''} pas à 1`)}</td><td class="tt mono strong">${num(total)}</td></tr></tfoot></table>`
  const summary = byProject.size ? `<table class="ms"><thead><tr><th>${t('Project · subject', 'Projet · sujet')}</th><th class="r">${t('Days', 'Jours')}</th><th class="r">${t('Share', 'Part')}</th></tr></thead><tbody>${[...byProject.entries()].sort((a, b) => b[1].total - a[1].total).map(([code, p]) => { const r = byCode(code); return `<tr class="pr"><td><span class="dim">${esc(r ? r.client : '')}</span> ${esc(r ? r.project : code)}</td><td class="r mono">${num(p.total)}</td><td class="r mono dim">${Math.round((p.total / total) * 100)} %</td></tr>${[...p.subjects.entries()].sort((a, b) => b[1] - a[1]).map(([s, v]) => `<tr><td class="ind">${esc(s)}</td><td class="r mono dim">${num(v)}</td><td></td></tr>`).join('')}` }).join('')}</tbody></table>` : `<div class="empty"><b>${t(`No time in ${MONTHS_LONG[f.getMonth()]} ${f.getFullYear()}`, `Aucun temps en ${MONTHS_LONG[f.getMonth()]} ${f.getFullYear()}`)}</b><button type="button" data-a="month:0">${t('Back to this month', 'Revenir à ce mois-ci')}</button></div>`
  return `<div class="mo">${cal}${summary}</div>`
}
function importView() {
  const S = imp.S
  const rows = S.plan ? S.plan.entries : []
  return `<div class="imp"><p class="dim">${t(`Rebuilds ${weekLabel(st.week)} from the timesheet, values and notes, and <b>replaces</b> its ${S.existing} local lines.`, `Reconstruit le ${weekLabel(st.week)} depuis la timesheet, valeurs et notes, et <b>remplace</b> ses ${S.existing} lignes locales.`)}</p>
    ${S.msg ? `<p class="${S.msg.tone}" role="status">${esc(S.msg.text)}</p>` : ''}
    ${S.plan && S.plan.warnings.length ? `<ul class="warn">${S.plan.warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
    ${S.google ? '' : `<p class="err" role="alert">${t('Google is not connected.', 'Google n’est pas connecté.')} <button type="button" class="ghost sm" data-a="view:settings">${t('Settings', 'Réglages')}</button></p>`}
    ${S.plan ? `<table class="g ro"><thead><tr><th>${t('Project', 'Projet')}</th><th>${t('Subject', 'Sujet')}</th>${DAYS.map((d) => `<th class="d">${d}</th>`).join('')}<th class="tt">Σ</th></tr></thead><tbody>${rows.map((e) => { const p = byCode(e.projectCode); return `<tr><td>${esc(p ? p.project : e.projectCode)}</td><td>${esc(e.subject)}</td>${e.days.map((v) => `<td class="d mono">${v ? num(v) : '·'}</td>`).join('')}<td class="tt mono">${num(sum(e.days))}</td></tr>` }).join('')}</tbody></table>
      <div class="row">${S.confirm ? `<span>${t(`Replace the ${S.existing} lines with these ${rows.length}?`, `Remplacer les ${S.existing} lignes par ces ${rows.length} ?`)}</span><button type="button" class="ghost sm" data-a="imp:no">${t('Cancel', 'Annuler')}</button><button type="button" class="primary sm" data-a="imp:apply" data-focus="imp-go"${S.busy ? ' disabled' : ''}>${S.busy ? t('Importing…', 'Import…') : t('Replace the week', 'Remplacer la semaine')}</button>` : `<button type="button" class="primary sm" data-a="imp:ask"${rows.length ? '' : ' disabled'}>${icon('download')}${t(`Import ${rows.length} lines`, `Importer ${rows.length} lignes`)}</button><button type="button" class="ghost sm" data-a="imp:read">${t('Read again', 'Relire')}</button>`}</div>`
    : `<button type="button" class="primary sm" data-a="imp:read"${S.google && !S.busy ? '' : ' disabled'}>${icon('sheet')}${S.busy ? t('Reading…', 'Lecture…') : t('Read the timesheet', 'Lire la timesheet')}</button>`}</div>`
}
function settingsView() {
  const secs = settings.sections()
  if (!secs.length) return `<p class="loading"><span class="spin"></span>${t('Loading…', 'Chargement…')}</p>`
  return `<div class="set"><nav class="set-ix" aria-label="${t('Settings sections', 'Sections des réglages')}">${secs.map((s) => `<button type="button" data-a="jump:${s.id}">${s.wait ? '<span class="dot wait"></span>' : ''}${s.title}</button>`).join('')}<div class="set-save">${settings.saveBar()}</div></nav><div class="set-body">${settings.message()}${secs.map((s) => `<section id="set-${s.id}" aria-labelledby="h-${s.id}"><h2 id="h-${s.id}">${s.title}</h2><p class="dim">${s.hint}</p>${s.html}</section>`).join('')}</div></div>`
}

async function commit(el, then) {
  const e = st.entries.find((x) => x.id === el.dataset.line)
  if (!e) return
  const before = JSON.parse(JSON.stringify(e))
  const f = el.dataset.field
  if (f === 'day') {
    const i = +el.dataset.day, v = parseDay(el.value, hpd(), step())
    el.value = v ? num(v) : ''
    if (v === e.days[i]) { if (then) { st.pendingFocus = then; el.select(); render() } return }
    e.days[i] = v
  } else {
    const v = el.value.trim()
    if ((e[f] || '') === v) { if (then) { st.pendingFocus = then; render() } return }
    e[f] = v || undefined
  }
  if (then) { st.pendingFocus = then; el.select(); render() }
  // A renamed line changes place: not while the mouse is pressed, or the click lands on its neighbour
  else if (app.matches(':active')) app.addEventListener('pointerup', () => setTimeout(render), { once: true })
  else setTimeout(render)
  try { Object.assign(e, await call('entries.upsert', e, before)) } catch (err) { say(err.message, 'err'); render() }
}
function newLine(src, keep) {
  const e = { id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), weekStart: st.week, projectCode: src ? src.projectCode : '', subject: src ? src.subject : '', chiffrageForProjectCode: src ? src.chiffrageForProjectCode : undefined, days: src && keep ? [...src.days] : [0, 0, 0, 0, 0] }
  st.entries.push(e)
  if (src) call('entries.upsert', e, null)
  return e
}
async function remove(ids) {
  const gone = st.entries.filter((e) => ids.includes(e.id))
  st.entries = st.entries.filter((e) => !ids.includes(e.id))
  ids.forEach((id) => st.sel.delete(id))
  st.undo = gone
  say(gone.length === 1 ? t(`Line ${gone[0].subject || ''} deleted.`, `Ligne ${gone[0].subject || ''} supprimée.`) : t(`${gone.length} lines deleted.`, `${gone.length} lignes supprimées.`), '', 'undo')
  render()
  for (const id of ids) await call('entries.delete', id)
}
function pickDay(i) {
  st.day = i
  app.querySelectorAll('.dayb').forEach((b) => { const on = +b.dataset.i === i; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on) })
  const g = app.querySelector('table.g'); if (g) g.dataset.day = i
  const s = app.querySelector('[data-day-pick]'); if (s) s.value = i
}
async function act(a, el) {
  const [k, x, y] = a.split(':')
  if (k.startsWith('bulk')) st.menu = null
  switch (k) {
    case 'view':
      st.view = x; st.help = false
      if (x === 'export') loadExport()
      if (x === 'month') loadMonth()
      if (x === 'import') imp.open(st.week)
      if (x === 'settings' && !settings.S.cfg) settings.load()
      return render()
    case 'day':
      if (st.view !== 'week') { st.day = +x; st.view = 'week'; return render() }
      pickDay(+x)
      { const c = app.querySelector('[data-q="value"]'); if (c) c.focus() }
      return
    case 'week': st.week = +x ? addWeeks(st.week, +x) : thisWeek(); st.meetings = null; st.sugEdit = {}; st.status = null; if (st.view === 'export') loadExport(); if (st.view === 'import') imp.open(st.week); return loadWeek()
    case 'goweek': st.week = x; if (y) st.view = y; st.meetings = null; st.sugEdit = {}; if (st.view === 'export') loadExport(); return loadWeek()
    case 'help': st.help = !st.help; return render()
    case 'timer-stop': {
      const r = await call('timer.stop'); st.timer = null; st.stale = false
      if (r) { say(t(`Timer stopped: +${num(r.value)} d (${hm(r.value, hpd())}) on ${r.subject || 'no subject'}, ${DAYS[r.dayIndex]}${r.merged ? ', added to its line' : ', new line'}${r.capped ? ', capped' : ''}.`, `Chrono arrêté : +${num(r.value)} j (${hm(r.value, hpd())}) sur ${r.subject || 'sans sujet'}, ${DAYS[r.dayIndex]}${r.merged ? ', ajouté à sa ligne' : ', nouvelle ligne'}${r.capped ? ', plafonné' : ''}.`), 'ok', 'close'); st.week = r.weekStart; await loadWeek() }
      return render()
    }
    case 'timer-cancel': await call('timer.cancel'); st.timer = null; st.stale = false; say(t('Timer discarded: nothing was charged.', 'Chrono abandonné : rien n’a été imputé.'), '', 'close'); return render()
    case 'stale-keep': st.stale = false; return render()
    case 'close': st.status = null; return render()
    case 'undo': { const list = st.undo || []; st.undo = null; for (const e of list) { st.entries.push(e); await call('entries.upsert', e, null) } say(t(`${list.length} line(s) restored.`, `${list.length} ligne(s) rétablie(s).`), 'ok'); return render() }
    case 'add-line': { const e = newLine(); st.pendingFocus = `${e.id}-0`; return render() }
    case 'sel-none': st.sel.clear(); return render()
    case 'bulk-dup': { const src = st.entries.filter((e) => st.sel.has(e.id)); src.forEach((e) => newLine(e, +x)); const n = src.length, one = n === 1; say(+x ? t(one ? 'Line duplicated with its times.' : `${n} lines duplicated with their times.`, one ? 'Ligne dupliquée avec ses temps.' : `${n} lignes dupliquées avec leurs temps.`) : t(one ? 'Line duplicated with empty days.' : `${n} lines duplicated with empty days.`, one ? 'Ligne dupliquée, jours vides.' : `${n} lignes dupliquées, jours vides.`), 'ok'); st.sel.clear(); return render() }
    case 'bulk-move': { const list = st.entries.filter((e) => st.sel.has(e.id)); for (const e of list) { const before = { ...e }; e.projectCode = st.bulkProject; await call('entries.upsert', e, before) } const to = byCode(st.bulkProject).project, one = list.length === 1; say(t(one ? `Line moved to ${to}.` : `${list.length} lines moved to ${to}.`, one ? `Ligne déplacée vers ${to}.` : `${list.length} lignes déplacées vers ${to}.`), 'ok'); st.sel.clear(); st.bulkProject = ''; return render() }
    case 'bulk-del': return remove([...st.sel])
    case 'sug-add': { const s = st.agents.suggestions[+x]; await call('squadron.apply', st.week, s.projectCode, s.subject, sugDays(s), s.days); delete st.sugEdit[sugKey(s)]; say(t(`${s.subject} added from your agents’ time.`, `${s.subject} ajouté depuis le temps de vos agents.`), 'ok'); return loadWeek() }
    case 'sug-skip': { const s = st.agents.suggestions[+x]; await call('squadron.apply', st.week, s.projectCode, s.subject, [0, 0, 0, 0, 0], s.days); delete st.sugEdit[sugKey(s)]; say(t(`${s.subject} dismissed: it comes back only if your agents spend time on it again.`, `${s.subject} ignoré : il ne revient que si vos agents y repassent du temps.`), 'ok'); return loadWeek() }
    case 'un-skip': { const u = st.agents.unmapped[+x]; await call('squadron.apply', st.week, '', u.project, [0, 0, 0, 0, 0], u.days); say(t(`${u.name} dismissed: it comes back only if your agents spend time on it again.`, `${u.name} ignoré : il ne revient que si vos agents y repassent du temps.`), 'ok'); return loadWeek() }
    case 'charge-all': {
      const sug = [...((st.agents && st.agents.suggestions) || [])].filter((s) => sum(sugDays(s)))
      for (const s of sug) { await call('squadron.apply', st.week, s.projectCode, s.subject, sugDays(s), s.days); delete st.sugEdit[sugKey(s)] }
      say(t(`${sug.map((s) => s.subject).join(', ')} added.`, `${sug.map((s) => s.subject).join(', ')} ajouté(s).`), 'ok')
      return loadWeek()
    }
    case 'map': st.view = 'settings'; if (!settings.S.cfg) await settings.load(); render(); { const s = app.querySelector('#set-agents'); if (s) s.scrollIntoView() } return
    case 'meet-load':
      st.chargeBusy = x || 'week'; st.chargeErr = ''; render()
      try {
        const dates = weekDates(st.week), only = x === 'day' ? dates.indexOf(today()) : -1, old = new Map((st.meetings || []).map((m) => [m.id, m.value]))
        st.meetings = (await call('calendar.week', st.week)).filter((e) => e.start && e.start.dateTime && !(e.attendees || []).some((q) => q.self && q.responseStatus === 'declined')).map((e) => {
          const minutes = Math.round((new Date(e.end.dateTime) - new Date(e.start.dateTime)) / 60000), day = dates.indexOf(iso(new Date(e.start.dateTime)))
          return { id: e.id, title: e.summary || t('(no title)', '(sans titre)'), start: time(e.start.dateTime), minutes, day, value: old.get(e.id) ?? Math.max(step(), window.ST.roundStep(minutes / 60 / hpd(), step())), guess: e.guess }
        }).filter((m) => m.day >= 0 && (only < 0 || m.day === only))
        st.meetDay = only >= 0
        for (const m of st.meetings) if (m.guess && byCode(m.guess.projectCode) && !st.meetingProject[m.id]) st.meetingProject[m.id] = m.guess.projectCode
      } catch (e) { st.chargeErr = /not connected|pas connecté/.test(e.message) ? t('Google is not connected: sign in from Settings.', 'Google n’est pas connecté : connectez-vous depuis Réglages.') : e.message }
      st.chargeBusy = ''; return render()
    case 'meet-add': case 'meet-skip': case 'meet-all': {
      const list = k === 'meet-all' ? st.meetings.filter((m) => st.meetingProject[m.id] && m.value) : st.meetings.filter((m) => m.id === a.slice(k.length + 1))
      for (const m of list) {
        if (k === 'meet-skip') await call('calendar.done', st.week, m.id, '', '', [0, 0, 0, 0, 0])
        else await call('calendar.done', st.week, m.id, st.meetingProject[m.id], m.title, meetDays(m))
        st.meetings = st.meetings.filter((q) => q !== m)
      }
      const names = list.map((m) => m.title).join(', ')
      say(k === 'meet-skip' ? t(`${names} dismissed: it will not be offered again.`, `${names} ignorée : elle ne sera plus proposée.`) : t(`${names} added.`, `${names} ajouté(s).`), 'ok')
      return loadWeek()
    }
    case 'xf': st.exp.filter = x; return render()
    case 'xpending': st.exp.pending = !st.exp.pending; return render()
    case 'xfocus': st.exp.focus = a.slice(7); return render()
    case 'xask': st.exp.confirm = x; st.status = null; st.pendingFocus = 'xgo'; return render()
    case 'xno': st.exp.confirm = ''; return render()
    case 'xgo': return send(st.exp.confirm)
    case 'month': st.month = +x ? new Date(st.month.getFullYear(), st.month.getMonth() + +x, 1) : (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1) })(); return loadMonth()
    case 'imp': await imp.act(x); if (x === 'apply') loadWeek(); return
    case 'jump': { const s = app.querySelector('#set-' + x); if (s) s.scrollIntoView({ block: 'start' }) } return
  }
  if (el.dataset.s) return settings.onClick(el)
}
async function loadMonth() {
  const f = st.month
  st.monthEntries = await call('entries.range', mondayOf(f), mondayOf(new Date(f.getFullYear(), f.getMonth() + 1, 0)))
  render()
}

app.addEventListener('click', (ev) => {
  if (st.menu && !ev.target.closest('.ctx')) { st.menu = null; render() }
  if (/INPUT|SELECT|TEXTAREA|LABEL/.test(ev.target.tagName)) return
  const b = ev.target.closest('button[data-a],button[data-s],tr[data-a]')
  if (!b || b.disabled) return
  if (b.dataset.a) act(b.dataset.a, b).catch((e) => { say(e.message, 'err'); render() })
  else settings.onClick(b)
})
app.addEventListener('focusin', (ev) => {
  const el = ev.target
  if (!el.classList.contains('cell') || el.tagName !== 'INPUT') return
  el.select()
  if (el.dataset.day) pickDay(+el.dataset.day)
})
app.addEventListener('submit', async (ev) => {
  ev.preventDefault()
  try {
    if (ev.target.dataset.form === 'timer') {
      if (!st.tProject) return
      st.timer = await call('timer.start', st.tProject, st.tSubject)
      st.tSubject = ''; st.timerHint = false
      say(t(`Timer started on ${st.timer.subject || 'no subject'}.`, `Chrono démarré sur ${st.timer.subject || 'sans sujet'}.`), 'ok')
      return render()
    }
    const q = st.quick
    const v = parseDay(q.value, hpd(), step())
    if (!q.project || !q.subject.trim() || !v) { say(t('Give a project, a subject and a time such as 0.25, 1h30 or 9:00-10:30.', 'Donnez un projet, un sujet et un temps comme 0,25, 1h30 ou 9:00-10:30.'), 'err'); return render() }
    const days = [0, 0, 0, 0, 0]; days[st.day] = v
    await call('entries.add', st.week, q.project, q.subject.trim(), days)
    say(t(`+${num(v)} d on ${q.subject.trim()}, ${DAYS[st.day]}.`, `+${num(v)} j sur ${q.subject.trim()}, ${DAYS[st.day]}.`), 'ok')
    st.quick = { ...q, subject: '', value: '' }
    st.pendingFocus = ''
    await loadWeek()
    const s = app.querySelector('[data-q="subject"]'); if (s) s.focus()
  } catch (e) { say(e.message, 'err'); render() }
})
app.addEventListener('change', (ev) => {
  const el = ev.target
  if (el.dataset.bind) { st[el.dataset.bind] = el.value; return render() }
  if ('dayPick' in el.dataset) return pickDay(+el.value)
  if (el.dataset.q) { st.quick[el.dataset.q] = el.value; return render() }
  if (el.dataset.meeting) { st.meetingProject[el.dataset.meeting] = el.value; return render() }
  if (el.dataset.mtime) { const m = st.meetings.find((q) => q.id === el.dataset.mtime); m.value = parseDay(el.value, hpd(), step()); return setTimeout(render) }
  if (el.dataset.sug) { const [i, d] = el.dataset.sug.split(':'); const s = st.agents.suggestions[+i]; const days = [...sugDays(s)]; days[+d] = parseDay(el.value, hpd(), step()); st.sugEdit[sugKey(s)] = days; return setTimeout(render) }
  if (el.dataset.bulk) { st.bulkProject = el.value; return render() }
  if ('ctxMove' in el.dataset) { st.bulkProject = el.value; return act('bulk-move').catch((e) => { say(e.message, 'err'); render() }) }
  if (el.dataset.rcpt) { const [d, r] = el.dataset.rcpt.split('|'); const l = st.exp.sel[d] || (st.exp.sel[d] = []); st.exp.sel[d] = el.checked ? [...l, r] : l.filter((q) => q !== r); return render() }
  if (el.dataset.sel) {
    if (el.dataset.sel === 'all') st.sel = el.checked ? new Set(st.entries.map((e) => e.id)) : new Set()
    else el.checked ? st.sel.add(el.dataset.sel) : st.sel.delete(el.dataset.sel)
    return render()
  }
  if (el.dataset.line) return commit(el)
  if (st.view === 'settings') settings.onInput(el)
})
app.addEventListener('input', (ev) => {
  const el = ev.target
  if (el.dataset.bind) st[el.dataset.bind] = el.value
  if (el.dataset.q) { const was = !!(st.quick.project && st.quick.subject && st.quick.value); st.quick[el.dataset.q] = el.value; const now = !!(st.quick.project && st.quick.subject && st.quick.value); if (was !== now) { const btn = app.querySelector('.quick button[type=submit]'); if (btn) btn.disabled = !now } }
  if (st.view === 'settings' && el.tagName !== 'SELECT' && el.type !== 'checkbox' && el.type !== 'file') { settings.onInput(el); const bar = app.querySelector('.set-save'); if (bar) bar.innerHTML = settings.saveBar() }
})
app.addEventListener('contextmenu', (ev) => {
  const tr = st.view === 'week' && ev.target.closest('tr.ln')
  if (!tr) return
  ev.preventDefault()
  if (!st.sel.has(tr.dataset.id)) st.sel = new Set([tr.dataset.id])
  const b = tr.getBoundingClientRect()
  st.menu = ev.clientX || ev.clientY ? { x: ev.clientX, y: ev.clientY } : { x: b.left + 40, y: b.bottom }
  render()
  const first = app.querySelector('.ctx [role=menuitem]'); if (first) first.focus()
})
// render() restores scrollTop, which fires scroll events: listening to scroll would close the menu it just opened
app.addEventListener('wheel', () => { if (st.menu) { st.menu = null; render() } }, { passive: true })
app.addEventListener('keydown', (ev) => {
  const el = ev.target
  const mod = ev.ctrlKey || ev.metaKey
  if (st.menu) {
    const items = [...app.querySelectorAll('.ctx [role=menuitem], .ctx select')]
    if (ev.key === 'Escape') { ev.preventDefault(); st.menu = null; return render() }
    if ((ev.key === 'ArrowDown' || ev.key === 'ArrowUp') && el.tagName !== 'SELECT') { ev.preventDefault(); const i = items.indexOf(el); items[(i + (ev.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus(); return }
    if (el.closest('.ctx')) return
  }
  if (ev.altKey && (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') && st.view !== 'settings') { ev.preventDefault(); return act(`week:${ev.key === 'ArrowLeft' ? -1 : 1}`, el) }
  if (st.view !== 'week') { if (ev.key === 'Escape' && st.exp && st.exp.confirm) { st.exp.confirm = ''; render() } return }
  if (mod && ev.key === 'Enter') { ev.preventDefault(); return act('add-line', el) }
  if (ev.key === '?' && !/INPUT|SELECT|TEXTAREA/.test(el.tagName)) { st.help = !st.help; return render() }
  if (!el.classList.contains('cell')) return
  const line = st.entries.find((e) => e.id === el.dataset.line)
  const r = +el.dataset.r, c = +el.dataset.c
  const rows = ordered()
  const at = (rr, cc) => (rows[rr] ? `${rows[rr].id}-${cc}` : '')
  if (mod && (ev.key === 'd' || ev.key === 'D')) { ev.preventDefault(); const e = newLine(line, !ev.shiftKey); st.pendingFocus = `${e.id}-${c}`; say(ev.shiftKey ? t('Same subject, empty days.', 'Même sujet, jours vides.') : t('Line duplicated with its times.', 'Ligne dupliquée avec ses temps.'), 'ok'); return render() }
  if (mod && (ev.key === 'Delete' || ev.key === 'Backspace')) { ev.preventDefault(); st.pendingFocus = at(r + 1, c) || at(r - 1, c); return remove([line.id]) }
  if (el.tagName === 'SELECT') return
  if (ev.key === 'Escape') { el.value = el.dataset.field === 'day' ? (line.days[+el.dataset.day] ? num(line.days[+el.dataset.day]) : '') : line[el.dataset.field] || ''; return }
  const move = (key) => { if (!key) return; ev.preventDefault(); const tg = app.querySelector(`[data-focus="${key}"]`); if (tg) tg.focus() }
  if (ev.key === 'Enter') { ev.preventDefault(); return commit(el, at(r + 1, c) || `${line.id}-${c}`) }
  if (ev.key === 'ArrowDown') return move(at(r + 1, c))
  if (ev.key === 'ArrowUp') return move(at(r - 1, c))
  if (ev.key === 'ArrowLeft' && el.selectionStart === 0 && el.selectionEnd === 0) return move(c > 1 ? at(r, c - 1) : '')
  if (ev.key === 'ArrowRight' && el.selectionStart === el.value.length) return move(c < 6 ? at(r, c + 1) : '')
})
const onAction = async (a) => {
  if (!a) return
  if (a.type === 'quick-timer') { st.timerHint = true; st.pendingFocus = 't-project'; say(t('Squadron asked for a timer: pick its project and subject, then Start.', 'Squadron demande un chrono : choisissez son projet et son sujet, puis Démarrer.'), ''); return render() }
  if (a.type === 'refresh') { st.timer = await call('timer.get'); st.projects = (await call('referentiel.get')).projects; loadWeek() }
}
onEvent(onAction)
onLang(render)
setInterval(() => {
  if (!st.timer) return
  if (st.cfg && (Date.now() - st.timer.startedAt) / 3600000 >= st.cfg.timerPromptAfterHours && st.staleAsked !== st.timer.startedAt) { st.staleAsked = st.timer.startedAt; st.stale = true; return render() }
  app.querySelectorAll('[data-clock]').forEach((c) => (c.textContent = elapsed(Date.now() - st.timer.startedAt)))
}, 1000)

;(async () => {
  const [ref, cfg, timer] = await Promise.all([call('referentiel.get'), call('config.get'), call('timer.get')])
  st.projects = ref.projects; st.cfg = cfg; st.timer = timer
  await loadWeek()
  // The Squadron menu may have asked for the quick timer before the page loaded.
  call('app.pending').then(onAction)
  settings.status()
  loadWeeks().catch(() => {})
})()
