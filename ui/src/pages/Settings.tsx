import { useEffect, useState } from 'react'
import type {
  AppConfig,
  GoogleStatus,
  ProjectChannelMap,
  Referentiel,
  SlackChannelDest
} from '@shared/types'
import { HOURS_PER_DAY_OPTIONS } from '@shared/types'
import { isPersonRecipient, normalizeRecipient } from '@shared/format'
import { L, lang } from '@shared/i18n'
import { Modal, copyText } from '../components/Modal'
import { Migrate } from '../components/Migrate'
import { GoogleGuide, SlackGuide } from '../components/guides'

const INTRO_PLACEHOLDER = L('{mention} mes temps de la semaine passée', '{mention} my time for last week')

function hoursLabel(h: number): string {
  return Number.isInteger(h) ? `${h}h` : `${Math.floor(h)}h30`
}

export default function Settings(): JSX.Element {
  const [config, setConfig] = useState<AppConfig | null>(null)
  const [status, setStatus] = useState<GoogleStatus | null>(null)
  const [ref, setRef] = useState<Referentiel | null>(null)
  const [busy, setBusy] = useState<string>('')
  const [msg, setMsg] = useState<string>('')
  const [openGuide, setOpenGuide] = useState<'google' | 'slack' | null>(null)
  const [version, setVersion] = useState<string>('')
  const [authUrl, setAuthUrl] = useState<string>('')
  const [pasted, setPasted] = useState<string>('')
  const [storage, setStorage] = useState<{ used: number; max: number } | null>(null)
  const [squadronProjects, setSquadronProjects] = useState<{ id: string; name: string }[]>([])

  useEffect(() => {
    const api = window.api
    api.config.get().then(setConfig).catch(() => {})
    api.google.status().then(setStatus).catch(() => {})
    api.referentiel.get().then(setRef).catch(() => {})
    api.app.version().then(setVersion).catch(() => {})
    api.app.storage().then(setStorage).catch(() => {})
    api.squadron.projects().then(setSquadronProjects).catch(() => {})
    return api.onTrayAction((a) => {
      if (a.type === 'refresh') api.google.status().then(setStatus).catch(() => {})
    })
  }, [])

  function set<K extends keyof AppConfig>(key: K, value: AppConfig[K]): void {
    setConfig((c) => (c ? { ...c, [key]: value } : c))
  }

  async function save(): Promise<void> {
    if (!config) return
    setBusy('save')
    const cleaned: AppConfig = {
      ...config,
      channels: config.channels.map((ch) => ({
        ...ch,
        recipients: [...new Set(ch.recipients.map(normalizeRecipient).filter(Boolean))]
      }))
    }
    setConfig(await window.api.config.set(cleaned))
    setBusy('')
    setMsg(L('Configuration enregistrée.', 'Settings saved.'))
    setTimeout(() => setMsg(''), 2500)
  }

  async function run(name: string, fn: () => Promise<unknown>): Promise<void> {
    setBusy(name)
    setMsg('')
    try {
      await fn()
    } catch (e) {
      setMsg(L('Erreur : ', 'Error: ') + (e as Error).message)
    }
    setBusy('')
  }

  function addChannel(): void {
    setConfig((c) => (c ? { ...c, channels: [...c.channels, { id: '', recipients: [''], intro: '' }] } : c))
  }
  function updateChannel(i: number, patch: Partial<SlackChannelDest>): void {
    setConfig((c) =>
      c ? { ...c, channels: c.channels.map((ch, j) => (j === i ? { ...ch, ...patch } : ch)) } : c
    )
  }
  function removeChannel(i: number): void {
    setConfig((c) => (c ? { ...c, channels: c.channels.filter((_, j) => j !== i) } : c))
  }
  function setRecipient(i: number, k: number, value: string): void {
    const list = config?.channels[i]?.recipients ?? []
    updateChannel(i, { recipients: list.map((r, m) => (m === k ? normalizeRecipient(value) : r)) })
  }
  function removeRecipient(i: number, k: number): void {
    const list = config?.channels[i]?.recipients ?? []
    updateChannel(i, { recipients: list.filter((_, m) => m !== k) })
  }
  async function testRecipient(i: number, k: number): Promise<void> {
    const to = config?.channels[i]?.recipients[k]
    if (!to) return
    await run(`test${i}-${k}`, async () => {
      const r = await window.api.slack.testRecipient(to)
      setMsg(
        r.dm
          ? L(`✅ ${to} : message privé possible (rien n’a été envoyé pour le test).`, `✅ ${to}: direct message possible (nothing was sent for the test).`)
          : L(`✅ Message de test envoyé sur ${to}.`, `✅ Test message sent to ${to}.`)
      )
    })
  }

  async function testToken(): Promise<void> {
    await run('testToken', async () => {
      const r = await window.api.slack.testToken()
      setMsg(L(`✅ Jeton valide — connecté en tant que ${r.user ?? '?'}${r.team ? ' (' + r.team + ')' : ''}.`, `✅ Valid token — signed in as ${r.user ?? '?'}${r.team ? ' (' + r.team + ')' : ''}.`))
    })
  }

  function mapFor(code: string): ProjectChannelMap | undefined {
    return config?.projectChannels.find((m) => m.projectCode === code)
  }
  function setMap(code: string, patch: Partial<ProjectChannelMap>): void {
    setConfig((c) => {
      if (!c) return c
      const exists = c.projectChannels.some((m) => m.projectCode === code)
      const projectChannels = exists
        ? c.projectChannels.map((m) => (m.projectCode === code ? { ...m, ...patch } : m))
        : [...c.projectChannels, { projectCode: code, channelId: '', ...patch }]
      return { ...c, projectChannels }
    })
  }

  function tabFill(
    e: { key: string; shiftKey: boolean },
    current: string | undefined,
    placeholder: string,
    apply: (v: string) => void
  ): void {
    if (e.key === 'Tab' && !e.shiftKey && !current && placeholder) apply(placeholder)
  }

  if (!config) return <div className="page">{L('Chargement…', 'Loading…')}</div>

  return (
    <div className="page">
      <div className="stickyHead">
        <div className="pageHead">
          <h1>{L('Paramètres', 'Settings')}</h1>
          <button className="primary" disabled={busy === 'save'} onClick={save}>
            {busy === 'save' ? L('Enregistrement…', 'Saving…') : L('Enregistrer', 'Save')}
          </button>
        </div>
        {msg && <div className="notice">{msg}</div>}
      </div>

      <section className="card">
        <div className="cardHead">
          <h3>{L('Connexion Google', 'Google connection')}</h3>
          <button className="ghost" onClick={() => setOpenGuide('google')}>📖 {L('Voir la procédure', 'See the steps')}</button>
        </div>
        <p className="hint">
          {L(<>
          Pour lire et écrire la timesheet et lire vos réunions. L’ID et le secret de votre client OAuth
          (« Application de bureau ») se règlent dans Squadron : <b>Réglages › Extensions › Saisie de
          temps › Client Google</b>. Connectez-vous ensuite ici.
          </>, <>
          To read and write the timesheet and read your meetings. Your OAuth client’s ID and secret
          (“Desktop app”) are set in Squadron: <b>Settings › Extensions › Time sheet › Google
          client</b>. Then sign in here.
          </>)}
        </p>
        <div className="statusLine">
          <span className={`badge ${status?.hasSecret ? 'ok' : 'no'}`}>
            {status?.hasSecret ? L('Client Google réglé dans Squadron', 'Google client set in Squadron') : L('Pas de client Google dans Squadron', 'No Google client in Squadron')}
          </span>
          <span className={`badge ${status?.connected ? 'ok' : 'no'}`}>
            {status?.connected ? L(`Connecté${status.email ? ' · ' + status.email : ''}`, `Connected${status.email ? ' · ' + status.email : ''}`) : L('Non connecté', 'Not connected')}
          </span>
        </div>
        <div className="toolbar">
          <button
            className="primary"
            disabled={!status?.hasSecret || busy === 'url'}
            onClick={() =>
              run('url', async () => {
                const url = await window.api.google.authUrl()
                setAuthUrl(url)
                if (await copyText(url)) setMsg(L('Adresse copiée : collez-la dans votre navigateur.', 'Address copied: paste it in your browser.'))
              })
            }
          >
            {status?.connected ? L('Reconnecter Google', 'Reconnect Google') : L('Se connecter à Google', 'Sign in to Google')}
          </button>
          {status?.connected && (
            <button
              className="ghost"
              onClick={() => run('disc', async () => setStatus(await window.api.google.disconnect()))}
            >
              {L('Déconnecter', 'Disconnect')}
            </button>
          )}
        </div>
        {authUrl && (
          <div className="oauthSteps">
            <Field label={L('1. Ouvrez cette adresse dans votre navigateur et autorisez l’accès', '1. Open this address in your browser and allow access')}>
              <textarea rows={3} readOnly value={authUrl} onFocus={(e) => e.target.select()} />
            </Field>
            <Field label={L('2. Le navigateur arrive sur une page qui ne s’affiche pas : collez son adresse ici', '2. The browser lands on a page that does not load: paste its address here')}>
              <input value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder="http://127.0.0.1:47213/?code=…" />
            </Field>
            <div className="toolbar">
              <button
                className="primary"
                disabled={!pasted.trim() || busy === 'connect'}
                onClick={() =>
                  run('connect', async () => {
                    setStatus(await window.api.google.connect(pasted))
                    setAuthUrl('')
                    setPasted('')
                    setMsg(L('Google est connecté.', 'Google is connected.'))
                  })
                }
              >
                {busy === 'connect' ? L('Connexion…', 'Connecting…') : L('Valider', 'Confirm')}
              </button>
              <button className="ghost" onClick={() => setAuthUrl('')}>{L('Annuler', 'Cancel')}</button>
            </div>
          </div>
        )}
      </section>

      <section className="card">
        <h3>Timesheet</h3>
        <Field label={L('URL de la timesheet Google Sheets', 'Google Sheets timesheet URL')}>
          <input value={config.timesheetUrl} onChange={(e) => set('timesheetUrl', e.target.value)}
            placeholder="https://docs.google.com/spreadsheets/d/…" />
        </Field>
        <div className="fieldRow">
          <Field label={L('Onglet (détail)', 'Tab (detail)')}>
            <input value={config.detailSheetName} onChange={(e) => set('detailSheetName', e.target.value)} />
          </Field>
          <Field label={L('Statut actif', 'Active status')}>
            <input value={config.activeStatus} onChange={(e) => set('activeStatus', e.target.value)} />
          </Field>
          <Field label={L('Code projet chiffrage', 'Estimates project code')}>
            <input value={config.chiffrageProjectCode} onChange={(e) => set('chiffrageProjectCode', e.target.value)} />
          </Field>
        </div>
        <div className="fieldRow">
          <Field label={L('Ligne des dates', 'Date row')}>
            <input type="number" value={config.headerDateRow}
              onChange={(e) => set('headerDateRow', Number(e.target.value))} />
          </Field>
          <Field label={L('1re colonne grille (BI=61)', 'First grid column (BI=61)')}>
            <input type="number" value={config.gridStartCol}
              onChange={(e) => set('gridStartCol', Number(e.target.value))} />
          </Field>
          <Field label={L('Durée d’une journée (chrono)', 'Length of a day (timer)')}>
            <select value={config.hoursPerDay} onChange={(e) => set('hoursPerDay', Number(e.target.value))}>
              {HOURS_PER_DAY_OPTIONS.map((h) => (
                <option key={h} value={h}>{hoursLabel(h)}</option>
              ))}
            </select>
          </Field>
          <Field label={L('Pas minimum (fraction de jour)', 'Minimum step (fraction of a day)')}>
            <input
              type="number"
              step="0.0125"
              min="0.0125"
              value={config.minStep}
              onChange={(e) => set('minStep', Number(e.target.value) || 0.0125)}
            />
          </Field>
        </div>

        <h4>{L('Export automatique', 'Automatic export')}</h4>
        <label className="checkLine">
          <input type="checkbox" checked={config.autoExport} onChange={(e) => set('autoExport', e.target.checked)} />
          {L('Écrire la timesheet de la semaine chaque vendredi à', 'Write the week’s timesheet every Friday at')}
          <input
            type="number"
            min="0"
            max="23"
            className="hourInput"
            value={config.autoExportHour}
            onChange={(e) => set('autoExportHour', Math.min(23, Math.max(0, Number(e.target.value))))}
          />
          {L('h, si Squadron est ouvert', 'h, if Squadron is open')}
        </label>
        <p className="hint">
          {L(<>
          Comme le bouton de l’export hebdo, sans aperçu ; une notification dit ce qui a été écrit,
          ou ce qui a bloqué. Le rapport Slack reste manuel.
          </>, <>
          Like the weekly export button, without a preview; a notification says what was written, or
          what blocked it. The Slack report stays manual.
          </>)}
        </p>

        <h4>{L('Garde-fous du chrono', 'Timer safeguards')}</h4>
        <p className="hint">
          {L(<>
          Protègent contre un chrono oublié (ex. laissé tourner la nuit). Mettez 0 pour
          désactiver un seuil.
          </>, <>
          Protect against a forgotten timer (e.g. left running overnight). Set 0 to turn a threshold
          off.
          </>)}
        </p>
        <div className="fieldRow">
          <Field label={L('Demander au démarrage si lancé depuis + de (h)', 'Ask at start if running for more than (h)')}>
            <input
              type="number"
              min="0"
              step="1"
              value={config.timerPromptAfterHours}
              onChange={(e) => set('timerPromptAfterHours', Math.max(0, Number(e.target.value)))}
            />
          </Field>
          <Field label={L('Notifier si le chrono tourne depuis + de (h)', 'Notify if the timer runs for more than (h)')}>
            <input
              type="number"
              min="0"
              step="1"
              value={config.timerNotifyAfterHours}
              onChange={(e) => set('timerNotifyAfterHours', Math.max(0, Number(e.target.value)))}
            />
          </Field>
          <Field label={L('Plafond à l’arrêt (fraction de jour, 0 = aucun)', 'Cap when stopped (fraction of a day, 0 = none)')}>
            <input
              type="number"
              min="0"
              step="0.25"
              value={config.timerCapDays}
              onChange={(e) => set('timerCapDays', Math.max(0, Number(e.target.value)))}
            />
          </Field>
        </div>

        <div className="fieldRow">
          <Field label={L('Pseudo-client des absences/divers', 'Pseudo-client for absences/misc.')}>
            <input
              value={config.absenceClientLabel}
              onChange={(e) => set('absenceClientLabel', e.target.value)}
            />
          </Field>
          <Field label={L('Codes des lignes d’absence/divers (séparés par des virgules)', 'Codes of the absence/misc. lines (comma-separated)')}>
            <input
              value={config.absenceProjectCodes.join(', ')}
              onChange={(e) =>
                set(
                  'absenceProjectCodes',
                  e.target.value.split(',').map((s) => s.trim()).filter(Boolean)
                )
              }
              placeholder="AKK.RTT.22, AKK.VAC.20, …"
            />
          </Field>
          <Field label={L('Canal Slack des absences/divers', 'Slack channel for absences/misc.')}>
            <select value={config.absenceChannelId} onChange={(e) => set('absenceChannelId', e.target.value)}>
              <option value="">{L('— (non publié) —', '— (not posted) —')}</option>
              {config.channels.filter((c) => c.id).map((c) => (
                <option key={c.id} value={c.id}>{c.id}</option>
              ))}
            </select>
          </Field>
        </div>

        <h4>{L('Référentiel client / projet', 'Client / project list')}</h4>
        <p className="hint">
          {ref?.fetchedAt
            ? L(
                `${ref.projects.length} projets · dernier rafraîchissement ${new Date(ref.fetchedAt).toLocaleString(lang)}`,
                `${ref.projects.length} projects · last refreshed ${new Date(ref.fetchedAt).toLocaleString(lang)}`
              )
            : L(`${ref?.projects.length ?? 0} projets (amorçage — jamais rafraîchi depuis Google)`, `${ref?.projects.length ?? 0} projects (built-in — never refreshed from Google)`)}
        </p>
        <button
          disabled={!status?.connected || busy === 'refresh'}
          onClick={() =>
            run('refresh', async () => {
              const r = await window.api.referentiel.refresh()
              setRef(r)
              setMsg(L(`Référentiel rafraîchi : ${r.projects.length} projets actifs.`, `Project list refreshed: ${r.projects.length} active projects.`))
            })
          }
        >
          {busy === 'refresh' ? L('Rafraîchissement…', 'Refreshing…') : L('Rafraîchir depuis Google', 'Refresh from Google')}
        </button>
        {!status?.connected && <span className="hint" style={{ marginLeft: 10 }}>{L('Connectez-vous d’abord à Google.', 'Sign in to Google first.')}</span>}
      </section>

      <section className="card">
        <div className="cardHead">
          <h3>Slack — destinations</h3>
          <button className="ghost" onClick={() => setOpenGuide('slack')}>📖 {L('Voir la procédure', 'See the steps')}</button>
        </div>
        <p className="hint">
          {L(<>
          Une destination = un message (les projets qui lui sont associés, fusionnés), envoyé à{' '}
          <b>un ou plusieurs destinataires</b> : des canaux (ID <code>C…</code>) et/ou des personnes
          (ID <code>U…</code>, en message privé). Les messages sont publiés <b>sous votre identité</b> via
          votre jeton utilisateur, et peuvent être <b>réédités</b> (republier met à jour chaque message
          déjà envoyé). Utilisez <code>{'{mention}'}</code> dans l’intro pour insérer la ou les mentions.
          </>, <>
          One destination = one message (the projects mapped to it, merged), sent to{' '}
          <b>one or more recipients</b>: channels (ID <code>C…</code>) and/or people (ID{' '}
          <code>U…</code>, as a direct message). Messages are posted <b>as you</b> with your user token,
          and can be <b>edited</b> (posting again updates each message already sent).
          Use <code>{'{mention}'}</code> in the intro to insert the mention(s).
          </>)}
        </p>
        <p className="hint">
          {L(<>
          Le jeton utilisateur Slack (<code>xoxp-…</code>) se règle dans Squadron :{' '}
          <b>Réglages › Extensions › Saisie de temps</b>. Squadron le garde dans le trousseau du
          système ; l’extension ne le lit jamais.
          </>, <>
          The Slack user token (<code>xoxp-…</code>) is set in Squadron:{' '}
          <b>Settings › Extensions › Time sheet</b>. Squadron keeps it in the system keyring; the
          extension never reads it.
          </>)}
        </p>
        <div className="toolbar" style={{ marginTop: 6, marginBottom: 6 }}>
          <button disabled={busy === 'testToken'} onClick={testToken}>
            {busy === 'testToken' ? L('Test…', 'Testing…') : L('Tester le jeton', 'Test the token')}
          </button>
        </div>
        <p className="hint">
          {L(<>
          Portées du jeton : <code>chat:write</code>, + <code>im:write</code> pour écrire à des
          personnes en message privé.
          </>, <>
          Token scopes: <code>chat:write</code>, + <code>im:write</code> to send direct messages to
          people.
          </>)}
        </p>
        <Field label={L('Mention(s) par défaut (IDs Slack, ex. U0123ABC U0456DEF)', 'Default mention(s) (Slack IDs, e.g. U0123ABC U0456DEF)')}>
          <input
            value={config.slack.defaultMention}
            onChange={(e) => set('slack', { ...config.slack, defaultMention: e.target.value })}
            placeholder="U0123ABC"
          />
        </Field>
        <p className="hint">
          {L(<>
          Un ID brut (<code>U0123ABC</code>) est automatiquement transformé en{' '}
          <code>{'<@U0123ABC>'}</code> ; mettez-en plusieurs, séparés par un espace ou une virgule,
          pour mentionner plusieurs personnes. Vous pouvez aussi coller directement <code>{'<@…>'}</code>.
          </>, <>
          A bare ID (<code>U0123ABC</code>) becomes <code>{'<@U0123ABC>'}</code> on its own; put
          several, separated by a space or a comma, to mention several people. You can also paste{' '}
          <code>{'<@…>'}</code> directly.
          </>)}
        </p>

        {config.channels.map((ch, i) => (
          <div className="destCard" key={i}>
            <Field label={L('id (court)', 'id (short)')}>
              <input value={ch.id} onChange={(e) => updateChannel(i, { id: e.target.value })} placeholder="km" />
            </Field>
            <div className="field">
              <span>{L('Destinataires — chacun reçoit le message (canal ou personne)', 'Recipients — each one gets the message (channel or person)')}</span>
              {!ch.recipients.some(Boolean) && 'webhookUrl' in ch && (
                <p className="hint">
                  {L(<>
                  Ancienne destination par webhook (plus utilisé) : son canal est indiqué dans votre app
                  Slack → <b>Incoming Webhooks</b>. Ajoutez-le ici comme destinataire.
                  </>, <>
                  Former webhook destination (no longer used): its channel shows in your Slack app →{' '}
                  <b>Incoming Webhooks</b>. Add it here as a recipient.
                  </>)}
                </p>
              )}
              {ch.recipients.map((r, k) => (
                <div className="recipientRow" key={k}>
                  <input
                    value={r}
                    onChange={(e) => setRecipient(i, k, e.target.value)}
                    placeholder={L('C0123ABC (canal) ou U0123ABC (personne)', 'C0123ABC (channel) or U0123ABC (person)')}
                  />
                  <span className="recipientKind">
                    {r ? (isPersonRecipient(r) ? L('👤 message privé', '👤 direct message') : L('# canal', '# channel')) : ''}
                  </span>
                  <button
                    disabled={!r || busy === `test${i}-${k}`}
                    onClick={() => testRecipient(i, k)}
                    title={
                      isPersonRecipient(r)
                        ? L('Vérifie l’accès en message privé, sans rien envoyer', 'Checks direct message access, without sending anything')
                        : L('Envoie un message de test dans le canal', 'Sends a test message to the channel')
                    }
                  >
                    {busy === `test${i}-${k}` ? L('Test…', 'Testing…') : L('Tester', 'Test')}
                  </button>
                  <button className="ghost icon" title={L('Retirer ce destinataire', 'Remove this recipient')} aria-label={L('Retirer ce destinataire', 'Remove this recipient')} onClick={() => removeRecipient(i, k)}>
                    ✕
                  </button>
                </div>
              ))}
              <button
                className="ghost recipientAdd"
                onClick={() => updateChannel(i, { recipients: [...ch.recipients, ''] })}
              >
                + {L('Ajouter un destinataire', 'Add a recipient')}
              </button>
            </div>
            <Field label={L('Message d’intro', 'Intro message')}>
              <textarea
                rows={2}
                value={ch.intro}
                onChange={(e) => updateChannel(i, { intro: e.target.value })}
                onKeyDown={(e) => tabFill(e, ch.intro, INTRO_PLACEHOLDER, (v) => updateChannel(i, { intro: v }))}
                placeholder={INTRO_PLACEHOLDER}
              />
            </Field>
            <div className="toolbar">
              <button className="ghost" onClick={() => removeChannel(i)}>{L('Supprimer la destination', 'Delete the destination')}</button>
            </div>
          </div>
        ))}
        <button onClick={addChannel}>+ {L('Ajouter une destination', 'Add a destination')}</button>
      </section>

      <section className="card">
        <h3>{L('Slack — mapping projets', 'Slack — project mapping')}</h3>
        <p className="hint">
          {L(<>
          Associez chaque projet à une destination. Plusieurs projets sur la même destination
          ⇒ un seul message fusionné. Libellés optionnels (sinon ceux du référentiel).
          </>, <>
          Map each project to a destination. Several projects on the same destination ⇒ one merged
          message. Labels are optional (else those of the project list).
          </>)}
        </p>
        {(!ref || ref.projects.length === 0) && (
          <p className="hint">{L('Aucun projet : rafraîchissez d’abord le référentiel.', 'No project: refresh the project list first.')}</p>
        )}
        {ref && ref.projects.length > 0 && (
          <div className="mapTable">
            <div className="mapRow mapHead">
              <span>{L('Projet', 'Project')}</span>
              <span>Destination</span>
              <span>{L('Libellé client', 'Client label')}</span>
              <span>{L('Libellé projet', 'Project label')}</span>
            </div>
            {ref.projects
              .filter((p) => !config.absenceProjectCodes.includes(p.projectCode))
              .map((p) => {
              const m = mapFor(p.projectCode)
              return (
                <div className="mapRow" key={p.projectCode}>
                  <span className="mapProj">
                    <span className="client">{p.client}</span>
                    {p.project}
                  </span>
                  <select
                    value={m?.channelId ?? ''}
                    onChange={(e) => setMap(p.projectCode, { channelId: e.target.value })}
                  >
                    <option value="">—</option>
                    {config.channels
                      .filter((c) => c.id)
                      .map((c) => (
                        <option key={c.id} value={c.id}>{c.id}</option>
                      ))}
                  </select>
                  <input
                    value={m?.clientLabel ?? ''}
                    onChange={(e) => setMap(p.projectCode, { clientLabel: e.target.value || undefined })}
                    onKeyDown={(e) => tabFill(e, m?.clientLabel, p.client, (v) => setMap(p.projectCode, { clientLabel: v }))}
                    placeholder={p.client}
                  />
                  <input
                    value={m?.projectLabel ?? ''}
                    onChange={(e) => setMap(p.projectCode, { projectLabel: e.target.value || undefined })}
                    onKeyDown={(e) => tabFill(e, m?.projectLabel, p.project, (v) => setMap(p.projectCode, { projectLabel: v }))}
                    placeholder={p.project}
                  />
                </div>
              )
            })}
          </div>
        )}
      </section>

      <section className="card">
        <h3>{L('Temps des agents Squadron', 'Squadron agents’ time')}</h3>
        <p className="hint">
          {L(<>
          La page Saisie propose le temps de vos agents, par sujet : la clé Jira du nom de l’agent,
          sinon son nom. Un agent qui travaille compte ; un agent qui vous attend compte au plus le
          délai ci-dessous ; des sujets actifs en même temps se partagent le temps. Rien n’est
          imputé sans votre clic.
          </>, <>
          The Entries page suggests your agents’ time, by subject: the Jira key in the agent’s name,
          else its name. An agent that works counts; an agent waiting for you counts the delay below
          at most; subjects active at the same time share the time. Nothing is charged without your
          click.
          </>)}
        </p>
        <div className="fieldRow">
          <Field label={L('Attente comptée au plus (minutes)', 'Waiting counted at most (minutes)')}>
            <input
              type="number"
              min="0"
              step="1"
              value={config.squadronWaitingMinutes}
              onChange={(e) => set('squadronWaitingMinutes', Math.max(0, Number(e.target.value)))}
            />
          </Field>
        </div>
        <h4>{L('Projet de la timesheet de chaque projet Squadron', 'Timesheet project of each Squadron project')}</h4>
        {squadronProjects.length === 0 && <p className="hint">{L('Aucun projet Squadron.', 'No Squadron project.')}</p>}
        <div className="mapTable">
          {squadronProjects.map((p) => {
            const m = config.squadronProjects.find((x) => x.project === p.id)
            return (
              <div className="mapRow squadronRow" key={p.id}>
                <span className="mapProj">{p.name}</span>
                <select
                  value={m?.projectCode ?? ''}
                  onChange={(e) =>
                    set('squadronProjects', [
                      ...config.squadronProjects.filter((x) => x.project !== p.id),
                      ...(e.target.value ? [{ project: p.id, projectCode: e.target.value }] : [])
                    ])
                  }
                >
                  <option value="">{L('— (non proposé) —', '— (not suggested) —')}</option>
                  {(ref?.projects ?? []).map((r) => (
                    <option key={r.projectCode} value={r.projectCode}>
                      {r.client} · {r.project}
                    </option>
                  ))}
                </select>
              </div>
            )
          })}
        </div>
      </section>

      <section className="card">
        <h3>{L('Données', 'Data')}</h3>
        <p className="hint">
          {L(<>
          Vos saisies et réglages sont dans les données de l’extension, dans Squadron :{' '}
          {storage ? `${Math.round(storage.used / 1024)} Ko utilisés sur ${Math.round(storage.max / 1024)} Ko.` : '…'}{' '}
          La timesheet Google reste la copie de référence.
          </>, <>
          Your entries and settings are in the extension’s data, in Squadron:{' '}
          {storage ? `${Math.round(storage.used / 1024)} KB used of ${Math.round(storage.max / 1024)} KB.` : '…'}{' '}
          The Google timesheet stays the reference copy.
          </>)}
        </p>
        <Migrate onDone={async (text) => {
          setConfig(await window.api.config.get())
          setRef(await window.api.referentiel.get())
          setStatus(await window.api.google.status())
          setStorage(await window.api.app.storage())
          setMsg(text)
        }} />
        <p className="hint" style={{ marginTop: 10 }}>{L('Version : ', 'Version: ')}<code>{version || '…'}</code></p>
      </section>

      {openGuide === 'google' && (
        <Modal title={L('Procédure — connexion Google', 'Steps — Google connection')} onClose={() => setOpenGuide(null)}>
          <GoogleGuide />
        </Modal>
      )}
      {openGuide === 'slack' && (
        <Modal title={L('Procédure — Slack', 'Steps — Slack')} onClose={() => setOpenGuide(null)}>
          <SlackGuide />
        </Modal>
      )}
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }): JSX.Element {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  )
}
