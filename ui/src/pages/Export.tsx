import { useEffect, useMemo, useState } from 'react'
import type { ExportCell, GoogleStatus, JiraPlan, SlackPlan, TimesheetPlan } from '@shared/types'
import { addWeeks, dayMonth, mondayOf, weekLabel, DAY_LABELS } from '@shared/dates'
import { formatNumber, isPersonRecipient } from '@shared/format'
import { L } from '@shared/i18n'

export default function Export(): JSX.Element {
  const [weekStart, setWeekStart] = useState<string>(() => mondayOf(new Date()))
  const [status, setStatus] = useState<GoogleStatus | null>(null)
  const [plan, setPlan] = useState<TimesheetPlan | null>(null)
  const [slackPlan, setSlackPlan] = useState<SlackPlan | null>(null)
  const [busy, setBusy] = useState<string>('')
  const [msg, setMsg] = useState<string>('')
  const [confirmed, setConfirmed] = useState(false)
  const [slackConfirmed, setSlackConfirmed] = useState(false)
  const [posted, setPosted] = useState<Record<string, string[]>>({})
  const [selected, setSelected] = useState<Record<string, string[]>>({})
  const [jiraPlan, setJiraPlan] = useState<JiraPlan | null>(null)
  const [jiraConfirmed, setJiraConfirmed] = useState(false)

  useEffect(() => {
    window.api.google.status().then(setStatus)
  }, [])

  useEffect(() => {
    setPlan(null)
    setSlackPlan(null)
    setConfirmed(false)
    setSlackConfirmed(false)
    setPosted({})
    setSelected({})
    setJiraPlan(null)
    setJiraConfirmed(false)
    setMsg('')
  }, [weekStart])

  async function prepareJira(): Promise<void> {
    setBusy('jiraPrepare')
    setMsg('')
    try {
      setJiraPlan(await window.api.jira.prepare(weekStart))
    } catch (e) {
      setMsg(L('Erreur : ', 'Error: ') + (e as Error).message)
    }
    setBusy('')
  }

  async function sendJira(): Promise<void> {
    setBusy('jiraSend')
    setMsg('')
    try {
      const r = await window.api.jira.send(weekStart)
      const parts: string[] = []
      if (r.posted) parts.push(L(`${r.posted} ajouté(s)`, `${r.posted} added`))
      if (r.updated) parts.push(L(`${r.updated} modifié(s)`, `${r.updated} updated`))
      if (r.deleted) parts.push(L(`${r.deleted} supprimé(s)`, `${r.deleted} deleted`))
      const lines = parts.length ? [L(`✅ Worklogs Jira : ${parts.join(', ')}.`, `✅ Jira worklogs: ${parts.join(', ')}.`)] : []
      if (r.errors.length) lines.push(L(`⚠️ ${r.errors.length} en échec :`, `⚠️ ${r.errors.length} failed:`), ...r.errors.map((e) => `• ${e}`))
      setMsg(lines.join('\n') || L('Rien à envoyer.', 'Nothing to send.'))
      setJiraPlan(await window.api.jira.prepare(weekStart))
      setJiraConfirmed(false)
    } catch (e) {
      setMsg(L('Erreur : ', 'Error: ') + (e as Error).message)
    }
    setBusy('')
  }

  async function prepareSlackReport(): Promise<void> {
    setBusy('slackPrepare')
    setMsg('')
    try {
      const p = await window.api.slack.prepare(weekStart)
      setSlackPlan(p)
      setSelected(Object.fromEntries(p.messages.map((m) => [m.channelId, m.recipients])))
      setPosted(await window.api.slack.posted(weekStart))
    } catch (e) {
      setMsg(L('Erreur : ', 'Error: ') + (e as Error).message)
    }
    setBusy('')
  }

  async function postSlackReport(): Promise<void> {
    setBusy('slackPost')
    setMsg('')
    try {
      const r = await window.api.slack.post(weekStart, selected)
      const parts: string[] = []
      if (r.posted) parts.push(L(`${r.posted} publié(s)`, `${r.posted} posted`))
      if (r.updated) parts.push(L(`${r.updated} mis à jour`, `${r.updated} updated`))
      const lines = parts.length ? [L(`✅ Slack : ${parts.join(', ')} → ${r.channels.join(', ')}.`, `✅ Slack: ${parts.join(', ')} → ${r.channels.join(', ')}.`)] : []
      if (r.errors.length) {
        lines.push(L(`⚠️ ${r.errors.length} envoi(s) en échec :`, `⚠️ ${r.errors.length} send(s) failed:`), ...r.errors.map((e) => `• ${e}`))
        setPosted(await window.api.slack.posted(weekStart))
      } else {
        setSlackPlan(null)
        setPosted({})
      }
      setMsg(lines.join('\n'))
      setSlackConfirmed(false)
    } catch (e) {
      setMsg(L('Erreur : ', 'Error: ') + (e as Error).message)
    }
    setBusy('')
  }

  function toggleRecipient(dest: string, recipient: string): void {
    setSelected((s) => {
      const cur = s[dest] ?? []
      return { ...s, [dest]: cur.includes(recipient) ? cur.filter((r) => r !== recipient) : [...cur, recipient] }
    })
    setSlackConfirmed(false)
  }

  async function prepare(): Promise<void> {
    setBusy('prepare')
    setMsg('')
    try {
      const p = await window.api.timesheet.prepare(weekStart)
      setPlan(p)
    } catch (e) {
      setMsg(L('Erreur : ', 'Error: ') + (e as Error).message)
    }
    setBusy('')
  }

  async function write(): Promise<void> {
    setBusy('write')
    setMsg('')
    try {
      const r = await window.api.timesheet.write(weekStart)
      setMsg(L(`✅ Timesheet mise à jour : ${r.written} cellule(s) écrite(s), ${r.cleared} vidée(s).`, `✅ Timesheet updated: ${r.written} cell(s) written, ${r.cleared} cleared.`))
      setPlan(null)
      setConfirmed(false)
    } catch (e) {
      setMsg(L('Erreur : ', 'Error: ') + (e as Error).message)
    }
    setBusy('')
  }

  const groups = useMemo(() => {
    if (!plan) return []
    const g = new Map<string, { client: string; project: string; cells: ExportCell[] }>()
    for (const c of plan.cells) {
      if (!g.has(c.projectCode)) g.set(c.projectCode, { client: c.clientLabel, project: c.projectLabel, cells: [] })
      g.get(c.projectCode)!.cells.push(c)
    }
    return [...g.values()]
  }, [plan])

  const canWrite = plan && plan.missingCodes.length === 0 && plan.cells.length > 0 && confirmed && status?.connected
  const noRecipient = slackPlan?.messages.filter((m) => m.recipients.length === 0).map((m) => m.channelId) ?? []
  const sendCount =
    slackPlan?.messages.reduce((n, m) => n + m.recipients.filter((r) => selected[m.channelId]?.includes(r)).length, 0) ?? 0
  const canPost = sendCount > 0 && slackConfirmed
  const jiraTodo = jiraPlan?.items.filter((i) => i.status !== 'sent').length ?? 0
  const hours = (s: number) => formatNumber(Math.round((s / 3600) * 100) / 100) + ' h'
  const jiraStatus = { new: L('à ajouter', 'to add'), changed: L('à modifier', 'to update'), sent: L('déjà dans Jira', 'already in Jira'), removed: L('à supprimer', 'to delete') }

  return (
    <div className="page">
      <div className="stickyHead">
        <div className="pageHead">
          <h1>{L('Export hebdomadaire', 'Weekly export')}</h1>
          <div className="weekNav">
            <button className="icon" aria-label={L('Semaine précédente', 'Previous week')} onClick={() => setWeekStart(addWeeks(weekStart, -1))}>‹</button>
            <span className="label">{weekLabel(weekStart)}</span>
            <button className="icon" aria-label={L('Semaine suivante', 'Next week')} onClick={() => setWeekStart(addWeeks(weekStart, 1))}>›</button>
            <button className="ghost" onClick={() => setWeekStart(mondayOf(new Date()))}>{L('Cette semaine', 'This week')}</button>
          </div>
        </div>
        {msg && <div className="notice" style={{ whiteSpace: 'pre-line' }}>{msg}</div>}
        {weekStart >= mondayOf(new Date()) && new Date().getDay() >= 1 && new Date().getDay() <= 5 && (
          <div className="notice warn">
            {L(<>
            ⚠️ Semaine en cours : la journée d’aujourd’hui et les jours suivants ne sont pas finis. Ce
            que vous exportez maintenant sera remplacé au prochain export, et un jour encore vide efface
            sa cellule dans la timesheet.
            </>, <>
            ⚠️ Current week: today and the days after it are not over. What you export now is replaced
            at the next export, and a day still empty clears its cell in the timesheet.
            </>)}
          </div>
        )}
      </div>

      {!status?.connected && (
        <div className="notice">{L(<>Connectez-vous à Google dans <b>Paramètres</b> avant d’exporter.</>, <>Sign in to Google in <b>Settings</b> before exporting.</>)}</div>
      )}

      <h2 className="sectionTitle">1 · Timesheet</h2>
      <div className="toolbar" style={{ marginBottom: 16 }}>
        <button className="primary" disabled={!status?.connected || busy === 'prepare'} onClick={prepare}>
          {busy === 'prepare' ? L('Préparation…', 'Preparing…') : L('👁️ Préparer l’aperçu', '👁️ Prepare the preview')}
        </button>
      </div>

      {plan && (
        <>
          {plan.missingCodes.length > 0 && (
            <div className="notice error">
              {L(<>
              ⚠️ Codes projet introuvables dans la timesheet : {plan.missingCodes.join(', ')}.
              Rafraîchissez le référentiel ou corrigez la saisie. (Écriture bloquée.)
              </>, <>
              ⚠️ Project codes not found in the timesheet: {plan.missingCodes.join(', ')}.
              Refresh the project list or fix the entries. (Writing blocked.)
              </>)}
            </div>
          )}
          {plan.warnings.map((w, i) => (
            <div key={i} className="notice warn">⚠️ {w}</div>
          ))}

          {plan.cells.length === 0 ? (
            <div className="empty">{L('Rien à écrire pour cette semaine.', 'Nothing to write for this week.')}</div>
          ) : (
            <>
              <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>
                {L('Aperçu de ce qui sera écrit dans la timesheet (valeur + note par cellule) :', 'Preview of what will be written in the timesheet (value + note per cell):')}
              </p>
              {groups.map((grp) => (
                <div className="projectGroup" key={grp.project}>
                  <div className="gHead">
                    <div>
                      <span className="client">{grp.client}</span>
                      <div className="project">{grp.project}</div>
                    </div>
                  </div>
                  {grp.cells.map((c, i) => (
                    <div className="previewRow" key={i}>
                      <span className="day">{DAY_LABELS[c.dayIndex]} {dayMonth(c.date)}</span>
                      <span className="cellref">{c.a1}</span>
                      <span className={`val ${c.value > 0 ? '' : 'none'}`}>
                        {c.value > 0 ? formatNumber(c.value) : L('(vide)', '(empty)')}
                      </span>
                      <span className="note">
                        {c.clearing
                          ? L('⌫ projet retiré → cellule vidée (valeur + note)', '⌫ project removed → cell cleared (value + note)')
                          : c.note
                            ? c.note.replace(/\n/g, '  ·  ')
                            : '—'}
                      </span>
                    </div>
                  ))}
                </div>
              ))}

              <label className="confirmRow">
                <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
                {L('Je confirme l’écriture dans la timesheet (vérifiez d’abord sur une copie).', 'I confirm writing to the timesheet (check on a copy first).')}
              </label>
              <div className="toolbar">
                <button className="primary" disabled={!canWrite || busy === 'write'} onClick={write}>
                  {busy === 'write' ? L('Écriture…', 'Writing…') : L('🚀 Écrire dans la timesheet', '🚀 Write to the timesheet')}
                </button>
              </div>
            </>
          )}
        </>
      )}

      <h2 className="sectionTitle" style={{ marginTop: 28 }}>2 · Slack</h2>
      <div className="toolbar" style={{ marginBottom: 16 }}>
        <button className="primary" disabled={busy === 'slackPrepare'} onClick={prepareSlackReport}>
          {busy === 'slackPrepare' ? L('Préparation…', 'Preparing…') : L('👁️ Préparer le rapport Slack', '👁️ Prepare the Slack report')}
        </button>
      </div>

      {slackPlan && (
        <>
          {slackPlan.unrouted.length > 0 && (
            <div className="notice warn">
              {L(<>
              ⚠️ Projets sans destination Slack (non publiés) : {slackPlan.unrouted.join(', ')}.
              Configurez-les dans <b>Paramètres → Slack</b>.
              </>, <>
              ⚠️ Projects with no Slack destination (not posted): {slackPlan.unrouted.join(', ')}.
              Set them up in <b>Settings → Slack</b>.
              </>)}
            </div>
          )}
          {noRecipient.length > 0 && (
            <div className="notice warn">
              {L(<>
              ⚠️ Destinations sans destinataire (non publiées) : {noRecipient.join(', ')}. Ajoutez-les
              dans <b>Paramètres → Slack</b>.
              </>, <>
              ⚠️ Destinations with no recipient (not posted): {noRecipient.join(', ')}. Add recipients
              in <b>Settings → Slack</b>.
              </>)}
            </div>
          )}
          {slackPlan.messages.length === 0 ? (
            <div className="empty">{L('Aucun message à publier (vérifiez le mapping projets ↔ canaux).', 'No message to post (check the project ↔ channel mapping).')}</div>
          ) : (
            <>
              <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>
                {L(<>
                Aperçu (le gras/italique sera appliqué dans Slack). Décochez les destinataires à qui
                ne pas envoyer cette fois-ci :
                </>, <>
                Preview (bold and italics are applied in Slack). Untick the recipients not to send to
                this time:
                </>)}
              </p>
              {slackPlan.messages.map((m, i) => (
                <div className="slackPreview" key={i}>
                  <div className="chanName">
                    → {m.channelId}
                    {m.recipients.length === 0 && L(' ⚠️ aucun destinataire', ' ⚠️ no recipient')}
                  </div>
                  {m.recipients.length > 0 && (
                    <ul className="recipientList">
                      {m.recipients.map((r) => {
                        const on = selected[m.channelId]?.includes(r) ?? false
                        return (
                          <li key={r} className={on ? '' : 'off'}>
                            <label>
                              <input type="checkbox" checked={on} onChange={() => toggleRecipient(m.channelId, r)} />
                              {isPersonRecipient(r) ? '👤' : '#'} {r}
                              {!on ? (
                                <span>{L(' · non envoyé cette fois', ' · not sent this time')}</span>
                              ) : posted[m.channelId]?.includes(r) ? (
                                <span className="warnText">{L(' · déjà publié → sera mis à jour', ' · already posted → will be updated')}</span>
                              ) : (
                                <span>{L(<> · nouveau message{isPersonRecipient(r) ? ' privé' : ''}</>, <> · new {isPersonRecipient(r) ? 'direct ' : ''}message</>)}</span>
                              )}
                            </label>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                  <pre>{m.text}</pre>
                </div>
              ))}
              <label className="confirmRow">
                <input
                  type="checkbox"
                  checked={slackConfirmed}
                  onChange={(e) => setSlackConfirmed(e.target.checked)}
                />
                {L(
                  <>Je confirme la publication sur Slack ({sendCount} message{sendCount > 1 ? 's' : ''} au total).</>,
                  <>I confirm posting on Slack ({sendCount} message{sendCount > 1 ? 's' : ''} in all).</>
                )}
              </label>
              <div className="toolbar">
                <button className="primary" disabled={!canPost || busy === 'slackPost'} onClick={postSlackReport}>
                  {busy === 'slackPost' ? L('Publication…', 'Posting…') : L('🚀 Publier / mettre à jour sur Slack', '🚀 Post / update on Slack')}
                </button>
              </div>
            </>
          )}
        </>
      )}

      <h2 className="sectionTitle" style={{ marginTop: 28 }}>3 · Jira</h2>
      <div className="toolbar" style={{ marginBottom: 16 }}>
        <button className="primary" disabled={busy === 'jiraPrepare'} onClick={prepareJira}>
          {busy === 'jiraPrepare' ? L('Préparation…', 'Preparing…') : L('👁️ Préparer les worklogs', '👁️ Prepare the worklogs')}
        </button>
      </div>

      {jiraPlan && (
        <>
          {jiraPlan.accounts === 0 && (
            <div className="notice warn">
              {L(<>
              ⚠️ Aucun site Jira. Ajoutez-en un dans <b>Réglages › Extensions › Saisie de temps</b>&nbsp;: serveur
              = votre site (acme.atlassian.net), identifiant = votre e-mail Atlassian, secret = un jeton d’API.
              </>, <>
              ⚠️ No Jira site. Add one in <b>Settings › Extensions › Time sheet</b>: server = your site
              (acme.atlassian.net), login = your Atlassian email, secret = an API token.
              </>)}
            </div>
          )}
          {jiraPlan.items.length === 0 ? (
            <div className="empty">{L('Aucun ticket Jira dans les sujets de cette semaine.', 'No Jira ticket among this week’s subjects.')}</div>
          ) : (
            <>
              <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>
                {L(`Un worklog par ticket et par jour, à 9 h, avec 1 jour = ${formatNumber(jiraPlan.hoursPerDay)} h :`, `One worklog per ticket and day, at 9:00, with 1 day = ${formatNumber(jiraPlan.hoursPerDay)} h:`)}
              </p>
              <div className="projectGroup">
                {jiraPlan.items.map((i) => (
                  <div className="previewRow" key={i.slot}>
                    <span className="day">{i.key}</span>
                    <span className="cellref">{dayMonth(i.date)}</span>
                    <span className={`val ${i.seconds > 0 ? '' : 'none'}`}>{i.seconds > 0 ? hours(i.seconds) : '—'}</span>
                    <span className="note">{jiraStatus[i.status]}</span>
                  </div>
                ))}
              </div>
              {jiraTodo > 0 && (
                <>
                  <label className="confirmRow">
                    <input type="checkbox" checked={jiraConfirmed} onChange={(e) => setJiraConfirmed(e.target.checked)} />
                    {L(<>Je confirme l’envoi dans Jira ({jiraTodo} worklog{jiraTodo > 1 ? 's' : ''}).</>, <>I confirm sending to Jira ({jiraTodo} worklog{jiraTodo > 1 ? 's' : ''}).</>)}
                  </label>
                  <div className="toolbar">
                    <button className="primary" disabled={!jiraConfirmed || jiraPlan.accounts === 0 || busy === 'jiraSend'} onClick={sendJira}>
                      {busy === 'jiraSend' ? L('Envoi…', 'Sending…') : L('🚀 Envoyer à Jira', '🚀 Send to Jira')}
                    </button>
                  </div>
                </>
              )}
            </>
          )}
        </>
      )}
    </div>
  )
}
