window.ST.Settings = (rerender) => {
  const { call, t, esc, icon, num, when, projectOptions, isPerson } = window.ST
  const S = { cfg: null, saved: '', status: null, ref: null, storage: null, sq: [], version: '', msg: null, busy: '', guide: '', confirm: '', signing: false }
  const say = (text, tone = 'ok') => { S.msg = { text, tone }; rerender() }
  async function load() {
    ;[S.cfg, S.status, S.ref, S.storage, S.sq, S.version] = await Promise.all([call('config.get'), call('google.status'), call('referentiel.get'), call('app.storage'), call('squadron.projects').catch(() => []), call('app.version')])
    S.saved = JSON.stringify(S.cfg)
    rerender()
  }
  async function status() {
    const s = await call('google.status')
    if (S.signing && s.connected) { S.signing = false; S.msg = { text: t('Google is connected.', 'Google est connecté.'), tone: 'ok' } }
    S.status = s
    rerender()
  }
  window.ST.onEvent((a) => {
    if (a.type === 'refresh') status()
    if (a.type === 'google') { S.signing = false; say(a.error, 'err') }
  })
  const dirty = () => S.cfg && JSON.stringify(S.cfg) !== S.saved
  const get = (path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), S.cfg)
  const set = (path, v) => { const ks = path.split('.'); const last = ks.pop(); ks.reduce((o, k) => o[k], S.cfg)[last] = v }
  const field = (label, path, type = 'text', extra = '') => `<label class="f"><span>${esc(label)}</span><input data-k="${path}" data-type="${type}" type="${type === 'num' ? 'number' : 'text'}" value="${esc(get(path))}" ${extra}/></label>`
  const btn = (s, label, cls = '', ic = '', dis = false) => `<button type="button" class="${cls}" data-s="${s}"${dis ? ' disabled' : ''}>${ic ? icon(ic) : ''}${esc(label)}</button>`
  const busy = (k, idle, doing) => (S.busy === k ? doing : idle)

  function sections() {
    if (!S.cfg) return []
    const c = S.cfg, st = S.status || {}
    const projects = S.ref ? S.ref.projects : []
    const channelOpts = (v, empty) => `<option value="">${esc(empty)}</option>` + c.channels.map((ch) => `<option${ch.id === v ? ' selected' : ''}>${esc(ch.id)}</option>`).join('')
    const notPosted = t('Not posted', 'Non publié')
    const signIn = S.signing ? t('Waiting for your browser…', 'En attente de votre navigateur…') : t('Sign in with Google', 'Se connecter à Google')
    const google = `
      <div class="chips"><span class="chip ${st.hasSecret ? 'ok' : ''}">${icon(st.hasSecret ? 'check' : 'x', 12)}${st.hasSecret ? t('Google client set in Squadron', 'Client Google réglé dans Squadron') : t('No Google client in Squadron', 'Aucun client Google dans Squadron')}</span>
      <span class="chip ${st.connected ? 'ok' : ''}">${icon(st.connected ? 'check' : 'x', 12)}${st.connected ? t('Signed in', 'Connecté') + (st.email ? ' · ' + esc(st.email) : '') : S.signing ? esc(signIn) : t('Not signed in', 'Non connecté')}</span></div>
      <div class="f-actions">
        ${st.connected ? btn('google-signin', t('Sign in again', 'Se reconnecter'), '', 'update', S.signing) + btn('google-out', t('Sign out', 'Se déconnecter'), 'ghost') : btn('google-signin', signIn, 'primary', 'jump', S.signing)}
        ${btn('account', t('Google client and Jira sites…', 'Client Google et sites Jira…'), 'ghost', 'options')}
        ${btn('guide-google', S.guide === 'google' ? t('Hide the steps', 'Masquer les étapes') : t('Steps to create the client', 'Étapes pour créer le client'), 'ghost', 'book')}
      </div>
      ${S.signing ? `<p class="f-hint">${t('Squadron opened Google’s consent page in your browser and receives the answer itself: nothing to paste here.', 'Squadron a ouvert la page de consentement de Google dans votre navigateur et reçoit la réponse lui-même : rien à coller ici.')} ${btn('google-cancel', t('Cancel', 'Annuler'), 'ghost')}</p>` : ''}
      ${!st.hasSecret && !S.signing ? `<p class="f-hint">${t('Sign in with Google opens the account form first: server oauth2.googleapis.com, the client ID and secret.', 'Se connecter à Google ouvre d’abord le formulaire du compte : serveur oauth2.googleapis.com, l’ID et le secret du client.')}</p>` : ''}
      ${S.guide === 'google' ? (window.ST.fr()
        ? `<ol class="guide"><li>Dans Google Cloud, créez un projet et activez les API Google Sheets et Google Calendar.</li><li>Écran de consentement OAuth : <b>Interne</b>, scopes spreadsheets, userinfo.email, calendar.readonly.</li><li>Identifiants › Créer un ID client OAuth de type <b>Application de bureau</b>.</li><li>Dans Squadron, <b>Client Google et sites Jira…</b> : serveur <code>oauth2.googleapis.com</code>, l’ID et le secret du client.</li><li>Ici, <b>Se connecter à Google</b>.</li></ol>`
        : `<ol class="guide"><li>In Google Cloud, create a project and enable the Google Sheets and Google Calendar APIs.</li><li>OAuth consent screen: <b>Internal</b>, scopes spreadsheets, userinfo.email, calendar.readonly.</li><li>Credentials › Create an OAuth client ID of type <b>Desktop app</b>.</li><li>In Squadron, <b>Google client and Jira sites…</b>: server <code>oauth2.googleapis.com</code>, the client ID and secret.</li><li>Back here, <b>Sign in with Google</b>.</li></ol>`) : ''}`
    const timesheet = `
      <div class="f-row"><label class="f grow"><span>${t('Google Sheets timesheet URL', 'URL de la timesheet Google Sheets')}</span><input data-k="timesheetUrl" value="${esc(c.timesheetUrl)}"/></label>${/^https:\/\//.test(c.timesheetUrl) ? `<a class="open-link" href="${esc(c.timesheetUrl)}">${icon('jump', 12)}${t('Open the timesheet', 'Ouvrir la timesheet')}</a>` : ''}</div>
      <div class="f-row">${field(t('Tab (detail)', 'Onglet (détail)'), 'detailSheetName')}${field(t('Active status', 'Statut actif'), 'activeStatus')}<label class="f"><span>${t('Estimates project', 'Projet des chiffrages')}</span><select data-k="chiffrageProjectCode">${projectOptions(projects, c.chiffrageProjectCode, t('None', 'Aucun'))}</select></label></div>
      <div class="f-row">${field(t('Date row', 'Ligne des dates'), 'headerDateRow', 'num')}${field(t('First grid column (BI = 61)', '1re colonne de la grille (BI = 61)'), 'gridStartCol', 'num')}${field(t('Hours in a day', 'Heures par jour'), 'hoursPerDay', 'num')}${field(t('Minimum step (day)', 'Pas minimum (jour)'), 'minStep', 'num', 'step="0.0125"')}</div>
      <label class="f-check"><input type="checkbox" data-k="autoExport" data-type="bool"${c.autoExport ? ' checked' : ''}/> ${t('Write the week’s timesheet every Friday at', 'Écrire la timesheet de la semaine chaque vendredi à')} <input class="hour" data-k="autoExportHour" data-type="num" type="number" value="${c.autoExportHour}" aria-label="${t('Hour', 'Heure')}"/> h${t(', while Squadron is open', ', tant que Squadron est ouvert')}</label>
      <div class="f-line"><span class="f-hint">${projects.length} ${t('active projects', 'projets actifs')} · ${t('refreshed', 'actualisés')} ${S.ref && S.ref.fetchedAt ? esc(when(S.ref.fetchedAt)) : t('never', 'jamais')}</span>${btn('refresh', busy('refresh', t('Refresh from Google', 'Actualiser depuis Google'), t('Refreshing…', 'Actualisation…')), '', 'update', !st.connected || S.busy === 'refresh')}</div>`
    const timer = `<p class="f-hint">${t('A forgotten timer would charge a whole night: these limits catch it.', 'Un chrono oublié imputerait une nuit entière : ces limites le rattrapent.')}</p>
      <div class="f-row">${field(t('Ask again after (h)', 'Redemander après (h)'), 'timerPromptAfterHours', 'num')}${field(t('Notify after (h)', 'Notifier après (h)'), 'timerNotifyAfterHours', 'num')}${field(t('Cap when stopped (day, 0 = none)', 'Plafond à l’arrêt (jour, 0 = aucun)'), 'timerCapDays', 'num')}</div>`
    const absences = `<div class="f-row">${field(t('Pseudo-client of absences', 'Pseudo-client des absences'), 'absenceClientLabel')}<label class="f grow"><span>${t('Absence line codes (comma-separated)', 'Codes des lignes d’absence (séparés par des virgules)')}</span><input data-k="absenceProjectCodes" data-type="list" value="${esc(c.absenceProjectCodes.join(', '))}"/></label><label class="f"><span>${t('Slack destination', 'Destination Slack')}</span><select data-k="absenceChannelId">${channelOpts(c.absenceChannelId, notPosted)}</select></label></div>`
    const dests = c.channels.map((ch, i) => `
      <div class="dest">
        <div class="f-row">${field(t('Destination id', 'Identifiant de la destination'), `channels.${i}.id`)}<span class="grow"></span>${S.confirm === 'dest' + i ? `<span class="inline-confirm">${t(`Delete “${esc(ch.id)}”?`, `Supprimer « ${esc(ch.id)} » ?`)} ${btn('dest-del-no', t('Keep', 'Garder'), 'ghost')}${btn('dest-del-yes:' + i, t('Delete', 'Supprimer'), 'danger')}</span>` : btn('dest-del:' + i, t('Delete', 'Supprimer'), 'ghost', 'trash')}</div>
        <div class="f-sub">${t('Recipients · each one gets the message', 'Destinataires · chacun reçoit le message')}</div>
        ${ch.recipients.map((r, k) => `<div class="rcpt"><input data-k="channels.${i}.recipients.${k}" value="${esc(r)}" aria-label="${t('Recipient', 'Destinataire')}" placeholder="C0123ABC ${t('or', 'ou')} U0123ABC"/><span class="kind">${isPerson(r) ? t('Direct message', 'Message direct') : t('Channel', 'Canal')}</span>${btn(`rcpt-test:${i}:${k}`, busy(`t${i}${k}`, t('Test', 'Tester'), t('Testing…', 'Test…')), '', '', S.busy === `t${i}${k}`)}<button type="button" class="icon" data-s="rcpt-del:${i}:${k}" aria-label="${t('Remove', 'Retirer')} ${esc(r)}">${icon('x')}</button></div>`).join('')}
        ${btn('rcpt-add:' + i, t('Recipient', 'Destinataire'), 'ghost', 'plus')}
        <label class="f"><span>${t('Intro', 'Introduction')}</span><textarea data-k="channels.${i}.intro" rows="2">${esc(ch.intro)}</textarea></label>
      </div>`).join('')
    const slack = `
      <div class="f-line"><span class="f-hint">${t('The user token (xoxp-…) is in Squadron’s keyring, set in the extension’s settings.', 'Le jeton utilisateur (xoxp-…) est dans le trousseau de Squadron, réglé dans les réglages de l’extension.')}</span>${btn('slack-test', busy('token', t('Test the token', 'Tester le jeton'), t('Testing…', 'Test…')), '', 'check', S.busy === 'token')}</div>
      <div class="f-row">${field(t('Default mention (Slack IDs)', 'Mention par défaut (IDs Slack)'), 'slack.defaultMention')}</div>
      ${dests}${btn('dest-add', t('Destination', 'Destination'), 'ghost', 'plus')}
      ${S.guide === 'slack' ? (window.ST.fr()
        ? `<ol class="guide"><li>Créez une app Slack (gratuite) sur api.slack.com/apps.</li><li>Scopes utilisateur : chat:write, im:write, users:read.</li><li>Installez-la, copiez le User OAuth Token dans les réglages de l’extension.</li><li>Chaque destinataire : un ID de canal (C…) ou de personne (U…), depuis Copier le lien.</li></ol>`
        : `<ol class="guide"><li>Create a Slack app (free) at api.slack.com/apps.</li><li>User scopes: chat:write, im:write, users:read.</li><li>Install it, copy the User OAuth Token into the extension’s settings.</li><li>Each recipient: a channel ID (C…) or a person ID (U…), from Copy link.</li></ol>`) : ''}
      <div class="f-actions">${btn('guide-slack', S.guide === 'slack' ? t('Hide the steps', 'Masquer les étapes') : t('Steps to create the Slack app', 'Étapes pour créer l’app Slack'), 'ghost', 'book')}</div>`
    const mapRows = projects.filter((p) => !c.absenceProjectCodes.includes(p.projectCode)).map((p) => { const m = c.projectChannels.find((x) => x.projectCode === p.projectCode) || {}; return `<div class="f-tr"><span class="proj"><small>${esc(p.client)}</small>${esc(p.project)}</span><select data-map="${esc(p.projectCode)}" data-f="channelId" aria-label="${t('Destination of', 'Destination de')} ${esc(p.project)}">${channelOpts(m.channelId, notPosted)}</select><input data-map="${esc(p.projectCode)}" data-f="clientLabel" value="${esc(m.clientLabel || '')}" placeholder="${esc(p.client)}" aria-label="${t('Client label', 'Libellé client')}"/><input data-map="${esc(p.projectCode)}" data-f="projectLabel" value="${esc(m.projectLabel || '')}" placeholder="${esc(p.project)}" aria-label="${t('Project label', 'Libellé projet')}"/></div>` }).join('')
    const mapping = `<div class="f-table"><div class="f-tr head"><span>${t('Project', 'Projet')}</span><span>${t('Destination', 'Destination')}</span><span>${t('Client label', 'Libellé client')}</span><span>${t('Project label', 'Libellé projet')}</span></div>${mapRows}</div>`
    const agents = `<p class="f-hint">${t(`An agent that works counts; one waiting for you counts ${num(c.squadronWaitingMinutes)} minutes at most; subjects active at once share the time.`, `Un agent qui travaille compte ; un agent qui vous attend compte ${num(c.squadronWaitingMinutes)} minutes au plus ; les sujets actifs en même temps se partagent le temps.`)}</p>
      <div class="f-row">${field(t('Waiting counted at most (min)', 'Attente comptée au plus (min)'), 'squadronWaitingMinutes', 'num')}</div>
      <div class="f-table two"><div class="f-tr head"><span>${t('Squadron project', 'Projet Squadron')}</span><span>${t('Timesheet project', 'Projet timesheet')}</span></div>${S.sq.map((p) => `<div class="f-tr"><span class="proj mono">${esc(p.name)}</span><select data-sq="${esc(p.id)}" aria-label="${t('Timesheet project of', 'Projet timesheet de')} ${esc(p.name)}">${projectOptions(projects, (c.squadronProjects.find((x) => x.project === p.id) || {}).projectCode, t('Not suggested', 'Non proposé'))}</select></div>`).join('')}</div>`
    const pct = S.storage ? Math.round((S.storage.used / S.storage.max) * 100) : 0
    const data = `<div class="meter" role="meter" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="${t('Storage used', 'Stockage utilisé')}"><i style="width:${pct}%"></i></div>
      <p class="f-hint">${S.storage ? t(`${Math.round(S.storage.used / 1024)} KB used of ${Math.round(S.storage.max / 1024)} KB in the extension’s storage.`, `${Math.round(S.storage.used / 1024)} Ko utilisés sur ${Math.round(S.storage.max / 1024)} Ko dans le stockage de l’extension.`) : '…'} ${t('The Google timesheet stays the reference copy.', 'La timesheet Google reste la copie de référence.')}</p>
      <label class="f"><span>${t('Take over the desktop app’s saisie-temps.json and entries-YYYY.json, chosen together (~/.config/saisie-temps by default)', 'Reprendre saisie-temps.json et les entries-AAAA.json de l’application de bureau, choisis ensemble (~/.config/saisie-temps par défaut)')}</span><input type="file" data-s-file="migrate" accept=".json,application/json" multiple${S.busy === 'migrate' ? ' disabled' : ''}/></label>
      <p class="f-hint">${t('Version', 'Version')} <span class="mono">${esc(S.version)}</span></p>`
    return [
      { id: 'google', title: t('Google connection', 'Connexion Google'), hint: t('Reads and writes the timesheet, reads your meetings.', 'Lit et écrit la timesheet, lit vos réunions.'), html: google, wait: !st.connected },
      { id: 'timesheet', title: t('Timesheet', 'Timesheet'), hint: t('Where the week is written.', 'Où la semaine est écrite.'), html: timesheet },
      { id: 'timer', title: t('Timer safeguards', 'Garde-fous du chrono'), hint: t('Forgotten timers.', 'Les chronos oubliés.'), html: timer },
      { id: 'absences', title: t('Absences', 'Absences'), hint: t('RTT, leave, bank holidays.', 'RTT, congés, jours fériés.'), html: absences },
      { id: 'slack', title: t('Slack destinations', 'Destinations Slack'), hint: t('Who gets the weekly report.', 'Qui reçoit le rapport de la semaine.'), html: slack },
      { id: 'mapping', title: t('Slack project mapping', 'Projets et destinations Slack'), hint: t('Which destination each project goes to.', 'La destination de chaque projet.'), html: mapping },
      { id: 'agents', title: t('Agents’ time', 'Temps des agents'), hint: t('Squadron projects to timesheet projects.', 'Projets Squadron vers projets de la timesheet.'), html: agents },
      { id: 'data', title: t('Data', 'Données'), hint: t('Storage and the desktop app.', 'Stockage et application de bureau.'), html: data }
    ]
  }

  async function run(key, fn) {
    S.busy = key; S.msg = null; rerender()
    try { await fn() } catch (e) { S.msg = { text: e.message, tone: 'err' } }
    S.busy = ''; rerender()
  }
  async function migrate(files) {
    let meta = null
    const entries = []
    for (const f of files) {
      const json = JSON.parse(await f.text())
      if (/^entries-\d{4}\.json$/.test(f.name)) entries.push(json)
      else if (json && typeof json === 'object' && 'config' in json) meta = json
      else throw new Error(t(`${f.name}: neither saisie-temps.json nor entries-YYYY.json.`, `${f.name} : ni saisie-temps.json, ni entries-AAAA.json.`))
    }
    const r = await call('app.migrate', { meta: meta ?? {}, entries })
    const notes = [t(`${r.entries} line(s) taken over.`, `${r.entries} saisie(s) reprise(s).`)]
    if (r.slackToken) notes.push(t('Your Slack token is not taken over: paste it in Settings › Extensions › Time sheet.', 'Votre jeton Slack n’est pas repris : collez-le dans Réglages › Extensions › Saisie de temps.'))
    notes.push(t('Sign in to Google from the Google connection section.', 'Connectez-vous à Google depuis la section Connexion Google.'))
    S.cfg = await call('config.get'); S.saved = JSON.stringify(S.cfg)
    S.msg = { text: notes.join(' '), tone: 'ok' }
  }
  async function onClick(b) {
    const [a, i, k] = b.dataset.s.split(':')
    const c = S.cfg
    switch (a) {
      case 'save': return run('save', async () => { c.channels.forEach((ch) => (ch.recipients = ch.recipients.map((r) => r.trim()).filter(Boolean))); S.cfg = await call('config.set', c); S.saved = JSON.stringify(S.cfg); S.msg = { text: t('Settings saved.', 'Réglages enregistrés.'), tone: 'ok' } })
      case 'revert': S.cfg = JSON.parse(S.saved); S.msg = null; return rerender()
      case 'google-signin': return run('signin', async () => { const r = await call('google.signIn'); S.signing = !!r.waiting; if (r.form) S.msg = { text: t('Squadron’s Settings › Extensions › Time sheet is open on the account form: save the Google client, and Google’s consent page opens in your browser.', 'Réglages › Extensions › Saisie de temps est ouvert sur le formulaire du compte : enregistrez le client Google, et la page de consentement de Google s’ouvre dans votre navigateur.'), tone: 'ok' } })
      case 'google-cancel': S.signing = false; return rerender()
      case 'google-out': return run('out', async () => { S.status = await call('google.disconnect'); S.msg = { text: t('Signed out of Google: export, import and meetings wait until you sign in again.', 'Déconnecté de Google : l’export, l’import et les réunions attendent que vous vous reconnectiez.'), tone: 'ok' } })
      case 'account': return run('account', async () => { await call('app.openAccount'); S.msg = { text: t('Squadron’s Settings › Extensions › Time sheet is open on the account form.', 'Réglages › Extensions › Saisie de temps est ouvert sur le formulaire du compte.'), tone: 'ok' } })
      case 'guide-google': S.guide = S.guide === 'google' ? '' : 'google'; return rerender()
      case 'guide-slack': S.guide = S.guide === 'slack' ? '' : 'slack'; return rerender()
      case 'refresh': return run('refresh', async () => { S.ref = await call('referentiel.refresh'); S.msg = { text: t(`Project list refreshed: ${S.ref.projects.length} active projects.`, `Liste des projets actualisée : ${S.ref.projects.length} projets actifs.`), tone: 'ok' } })
      case 'slack-test': return run('token', async () => { const r = await call('slack.testToken'); S.msg = { text: t(`Valid token: signed in as ${r.user} (${r.team}).`, `Jeton valide : connecté en tant que ${r.user} (${r.team}).`), tone: 'ok' } })
      case 'rcpt-test': return run(`t${i}${k}`, async () => { const to = c.channels[i].recipients[k].trim(); const r = await call('slack.testRecipient', to); S.msg = { text: r.dm ? t(`${to}: direct message possible (nothing was sent).`, `${to} : message direct possible (rien n’a été envoyé).`) : t(`Test message sent to ${to}.`, `Message de test envoyé à ${to}.`), tone: 'ok' } })
      case 'rcpt-del': c.channels[i].recipients.splice(+k, 1); return rerender()
      case 'rcpt-add': c.channels[i].recipients.push(''); return rerender()
      case 'dest-add': c.channels.push({ id: t('new', 'nouvelle'), recipients: [''], intro: t('{mention} my time this week', '{mention} mes temps de la semaine') }); return rerender()
      case 'dest-del': S.confirm = 'dest' + i; return rerender()
      case 'dest-del-no': S.confirm = ''; return rerender()
      case 'dest-del-yes': c.channels.splice(+i, 1); S.confirm = ''; return rerender()
    }
  }
  function onInput(el) {
    if (el.dataset.k) {
      const ty = el.dataset.type
      set(el.dataset.k, ty === 'num' ? Number(el.value) : ty === 'bool' ? el.checked : ty === 'list' ? el.value.split(',').map((s) => s.trim()).filter(Boolean) : el.value)
    } else if (el.dataset.map) {
      const list = S.cfg.projectChannels
      let m = list.find((x) => x.projectCode === el.dataset.map)
      if (!m) list.push((m = { projectCode: el.dataset.map }))
      m[el.dataset.f] = el.value || undefined
    } else if (el.dataset.sq) {
      const list = S.cfg.squadronProjects.filter((x) => x.project !== el.dataset.sq)
      if (el.value) list.push({ project: el.dataset.sq, projectCode: el.value })
      S.cfg.squadronProjects = list
    } else if (el.dataset.sFile && el.files.length) {
      const files = [...el.files]
      return run('migrate', () => migrate(files))
    }
    if (el.tagName === 'SELECT' || el.type === 'checkbox') rerender()
  }
  const message = () => (S.msg ? `<p class="set-msg ${S.msg.tone}" role="${S.msg.tone === 'err' ? 'alert' : 'status'}">${icon(S.msg.tone === 'err' ? 'alert' : 'check')}${esc(S.msg.text)}</p>` : '')
  const saveBar = () => `${btn('revert', t('Revert', 'Annuler les changements'), 'ghost', '', !dirty() || S.busy === 'save')}${btn('save', busy('save', t('Save', 'Enregistrer'), t('Saving…', 'Enregistrement…')), 'primary', '', !dirty() || S.busy === 'save')}`
  return { S, load, status, sections, onClick, onInput, message, saveBar, dirty }
}

window.ST.Import = (rerender) => {
  const { call, t } = window.ST
  const S = { week: '', plan: null, existing: 0, busy: false, confirm: false, msg: null, google: true }
  async function open(week) {
    if (S.week !== week) Object.assign(S, { week, plan: null, confirm: false, msg: null })
    S.existing = (await call('entries.get', week)).length
    S.google = (await call('google.status')).connected
    rerender()
  }
  async function act(a) {
    if (a === 'read') {
      S.busy = 'read'; S.msg = null; rerender()
      try { S.plan = await call('timesheet.importPreview', S.week) } catch (e) { S.msg = { text: e.message, tone: 'err' } }
      S.busy = false; return rerender()
    }
    if (a === 'ask') { S.confirm = true; return rerender() }
    if (a === 'no') { S.confirm = false; return rerender() }
    if (a === 'apply') {
      S.busy = 'apply'; rerender()
      try {
        const r = await call('timesheet.importApply', S.week, S.plan.entries)
        Object.assign(S, { confirm: false, plan: null, existing: r.count, msg: { text: t(`Import done: ${r.count} lines, the week was replaced.`, `Import fait : ${r.count} lignes, la semaine a été remplacée.`), tone: 'ok' } })
      } catch (e) { S.msg = { text: e.message, tone: 'err' } }
      S.busy = false
      return rerender()
    }
  }
  return { S, open, act }
}
