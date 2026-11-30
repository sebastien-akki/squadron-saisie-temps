import { useEffect, useMemo, useState } from 'react'
import type { ProjectRef } from '@shared/types'
import { L } from '@shared/i18n'

export default function QuickTimer({ onClose }: { onClose: () => void }): JSX.Element {
  const [projects, setProjects] = useState<ProjectRef[]>([])
  const [project, setProject] = useState('')
  const [subject, setSubject] = useState('')

  useEffect(() => {
    window.api.referentiel.get().then((r) => setProjects(r.projects))
  }, [])

  const grouped = useMemo(() => {
    const g = new Map<string, ProjectRef[]>()
    for (const p of projects) {
      if (!g.has(p.client)) g.set(p.client, [])
      g.get(p.client)!.push(p)
    }
    return [...g.entries()].sort((a, b) => a[0].localeCompare(b[0], 'fr'))
  }, [projects])

  async function start(): Promise<void> {
    if (!project) return
    await window.api.timer.start(project, subject.trim())
    onClose()
  }

  return (
    <div className="quickTimer">
      <h3>▶ {L('Démarrer un chrono', 'Start a timer')}</h3>
      <label className="field">
        <span>{L('Projet', 'Project')}</span>
        <select value={project} onChange={(e) => setProject(e.target.value)} autoFocus>
          <option value="">{L('— Projet —', '— Project —')}</option>
          {grouped.map(([client, list]) => (
            <optgroup key={client} label={client}>
              {list.map((p) => (
                <option key={p.projectCode} value={p.projectCode}>{p.project}</option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
      <label className="field">
        <span>{L('Sujet', 'Subject')}</span>
        <input
          value={subject}
          placeholder="RM-2169, …"
          onChange={(e) => setSubject(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && project) start()
          }}
        />
      </label>
      <div className="toolbar" style={{ justifyContent: 'flex-end' }}>
        <button className="ghost" onClick={onClose}>{L('Annuler', 'Cancel')}</button>
        <button className="primary" disabled={!project} onClick={start}>▶ {L('Démarrer', 'Start')}</button>
      </div>
    </div>
  )
}
