import { AVATARS, NAME_MAX } from '../../shared/config'
import { setPrefs, usePrefs } from '../prefs'
import { Guard, guardName } from './Avatar'

/** Name and card guard, shared by the home page and the join panel. */
export function Profile({ autoFocus }: { autoFocus?: boolean }) {
  const p = usePrefs()
  return (
    <>
      <label className="field">
        <span>Your name</span>
        <input value={p.name} maxLength={NAME_MAX} autoComplete="nickname" autoFocus={autoFocus} spellCheck={false} placeholder="What friends call you" onChange={(e) => setPrefs({ name: e.target.value })} />
      </label>
      <fieldset className="guards">
        <legend>Your card guard</legend>
        <div>
          {AVATARS.map((a) => (
            <label key={a} title={guardName(a)}>
              <input type="radio" name="guard" value={a} checked={p.avatar === a} onChange={() => setPrefs({ avatar: a })} aria-label={guardName(a)} />
              <Guard id={a} size={42} />
            </label>
          ))}
        </div>
      </fieldset>
    </>
  )
}
