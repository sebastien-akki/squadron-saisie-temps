import { useState } from 'react'
import { L } from '@shared/i18n'

export function Migrate({ onDone }: { onDone: (text: string) => void }): JSX.Element {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function pick(files: FileList | null): Promise<void> {
    if (!files?.length) return
    setBusy(true)
    setError('')
    try {
      let meta: unknown = null
      const entries: unknown[] = []
      for (const f of Array.from(files)) {
        const json = JSON.parse(await f.text())
        if (/^entries-\d{4}\.json$/.test(f.name)) entries.push(json)
        else if (json && typeof json === 'object' && 'config' in json) meta = json
        else throw new Error(L(`${f.name} : ni saisie-temps.json, ni entries-AAAA.json.`, `${f.name}: neither saisie-temps.json nor entries-YYYY.json.`))
      }
      const r = await window.api.app.migrate({ meta: meta ?? {}, entries })
      const notes = [L(`${r.entries} saisie(s) reprise(s).`, `${r.entries} line(s) taken over.`)]
      if (r.google) notes.push(L('Connexion Google reprise : réglez le même client Google dans Squadron.', 'Google connection taken over: set the same Google client in Squadron.'))
      if (r.slackToken) notes.push(L('Votre jeton Slack n’est pas repris : collez-le dans Réglages › Extensions › Saisie de temps.', 'Your Slack token is not taken over: paste it in Settings › Extensions › Time sheet.'))
      onDone(notes.join(' '))
    } catch (e) {
      setError((e as Error).message)
    }
    setBusy(false)
  }

  return (
    <div className="migrate">
      <h4>{L('Reprendre les données de l’application de bureau', 'Take over the desktop app’s data')}</h4>
      <p className="hint">
        {L(<>
        Choisissez <code>saisie-temps.json</code> et les fichiers <code>entries-AAAA.json</code> du
        dossier de l’application (par défaut <code>~/.config/saisie-temps</code>, ou celui qu’indique son <code>location.json</code>), ensemble.
        </>, <>
        Choose <code>saisie-temps.json</code> and the <code>entries-YYYY.json</code> files of the app’s
        folder (<code>~/.config/saisie-temps</code> by default, or the one its <code>location.json</code> names), together.
        </>)}
      </p>
      <input type="file" accept=".json,application/json" multiple disabled={busy} onChange={(e) => pick(e.target.files)} />
      {error && <p className="hint error">{L('Erreur : ', 'Error: ')}{error}</p>}
    </div>
  )
}
