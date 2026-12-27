import { XIcon } from '@phosphor-icons/react'
import { useEffect, useRef } from 'react'

/** A panel over the table. Uses the browser's own dialog, so focus and the Escape key just work. */
export function Sheet({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    if (!d.open) d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog ref={ref} className={`sheet ${wide ? 'wide' : ''}`} onClose={onClose} onClick={(e) => e.target === ref.current && onClose()} aria-labelledby="sheet-title">
      <div className="sheet-in">
        <header>
          <h2 id="sheet-title">{title}</h2>
          <button className="round plain" onClick={onClose} aria-label="Close">
            <XIcon size={20} weight="bold" />
          </button>
        </header>
        <div className="sheet-body">{children}</div>
      </div>
    </dialog>
  )
}
