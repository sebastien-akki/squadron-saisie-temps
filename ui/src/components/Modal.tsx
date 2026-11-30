import { ReactNode, useState } from 'react'
import { L } from '@shared/i18n'

export function Modal({
  title,
  onClose,
  children
}: {
  title: string
  onClose: () => void
  children: ReactNode
}): JSX.Element {
  return (
    <div className="modalOverlay" onClick={onClose}>
      <div className="modalBox" onClick={(e) => e.stopPropagation()}>
        <div className="modalHead">
          <h3>{title}</h3>
          <button className="icon ghost" onClick={onClose} title={L('Fermer', 'Close')} aria-label={L('Fermer', 'Close')}>✕</button>
        </div>
        <div className="modalBody">{children}</div>
      </div>
    </div>
  )
}

// The clipboard API can fail in Squadron's isolated frame: fall back on a copied selection.
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const area = document.createElement('textarea')
    area.value = text
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand('copy')
    area.remove()
    return ok
  }
}

// A Squadron panel cannot open the browser: the link copies its address instead.
export function ExtLink({ href, children }: { href: string; children: ReactNode }): JSX.Element {
  const [copied, setCopied] = useState(false)
  return (
    <a
      href={href}
      title={L(`Copier l’adresse ${href}`, `Copy the address ${href}`)}
      onClick={async (e) => {
        e.preventDefault()
        if (await copyText(href)) {
          setCopied(true)
          setTimeout(() => setCopied(false), 1500)
        }
      }}
    >
      {children}
      {copied && <span className="copied">{L(' · adresse copiée', ' · address copied')}</span>}
    </a>
  )
}
