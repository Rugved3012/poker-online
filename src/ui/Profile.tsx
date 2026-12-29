import { useEffect, useRef } from 'react'
import { AVATARS, NAME_MAX } from '../../shared/config'
import { setPrefs, usePrefs } from '../prefs'
import { Face, faceName } from './Avatar'

/** Name and character, shared by the home page and the join panel. */
export function Profile({ autoFocus }: { autoFocus?: boolean }) {
  const p = usePrefs()
  const row = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // Bring the chosen person into view inside the row, without moving the page.
    const box = row.current
    const on = box?.querySelector<HTMLElement>('input:checked')?.parentElement
    if (box && on) box.scrollLeft = on.offsetLeft - box.clientWidth / 2 + on.offsetWidth / 2
  }, [])
  return (
    <>
      <div className="who">
        <Face id={p.avatar} />
        <label className="field">
          <span>Your name</span>
          <input value={p.name} maxLength={NAME_MAX} autoComplete="nickname" autoFocus={autoFocus} spellCheck={false} placeholder="What friends call you" onChange={(e) => setPrefs({ name: e.target.value })} />
        </label>
      </div>
      <fieldset className="cast">
        <legend>Who you are at the table</legend>
        <div ref={row}>
          {AVATARS.map((a) => (
            <label key={a} title={faceName(a)}>
              <input type="radio" name="character" value={a} checked={p.avatar === a} onChange={() => setPrefs({ avatar: a })} aria-label={faceName(a)} />
              <Face id={a} />
            </label>
          ))}
        </div>
      </fieldset>
    </>
  )
}
