import { CheckIcon, CopyIcon, RobotIcon, ShareNetworkIcon } from '@phosphor-icons/react'
import { useMemo, useState } from 'react'
import { renderSVG } from 'uqr'
import { APP_NAME, LEVELS, type TableConfig } from '../../shared/config'
import type { ClientMsg, TableView, You } from '../../shared/protocol'
import { chips, spaced } from '../format'
import { setPrefs, usePrefs, type Felt } from '../prefs'
import { play } from '../sound'
import { Face } from './Avatar'
import { PlayingCard } from './PlayingCard'
import { Profile } from './Profile'
import { Row, TableOptions } from './TableOptions'

type Send = (m: ClientMsg) => void

/** Copies text, also on plain http addresses where the modern clipboard is not allowed. */
async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const a = document.createElement('textarea')
    a.value = text
    a.style.cssText = 'position:fixed;opacity:0'
    ;(document.querySelector('dialog[open]') ?? document.body).append(a)
    a.select()
    const ok = document.execCommand('copy')
    a.remove()
    return ok
  }
}

export function Invite({ code }: { code: string }) {
  const link = `${location.origin}/t/${code}`
  const [done, setDone] = useState<'link' | 'code' | null>(null)
  const qr = useMemo(() => renderSVG(link, { border: 1, blackColor: '#1d1311', whiteColor: '#fbf5e8' }), [link])
  const local = /^(localhost|127\.|\[::1\])/.test(location.host)
  const mark = async (what: 'link' | 'code', text: string) => {
    if (await copy(text)) {
      setDone(what)
      setTimeout(() => setDone(null), 2200)
    }
  }
  return (
    <div className="invite">
      <div className="qr" role="img" aria-label="Square code that opens this table on a phone" dangerouslySetInnerHTML={{ __html: qr }} />
      <div>
        <p>Friends scan this with a phone camera, open the link, or type the table code on the home page.</p>
        <p className="big-code" aria-label={`Table code ${[...code].join(' ')}`}>
          {spaced(code)}
        </p>
        <div className="stack">
          {'share' in navigator && (
            <button className="btn main" onClick={() => navigator.share({ title: APP_NAME, text: `Join my poker table (play chips only). Code ${code}`, url: link }).catch(() => {})}>
              <ShareNetworkIcon size={20} weight="bold" /> Share
            </button>
          )}
          <button className={`btn ${'share' in navigator ? 'paper' : 'main'}`} onClick={() => mark('link', link)}>
            {done === 'link' ? <CheckIcon size={20} weight="bold" /> : <CopyIcon size={20} weight="bold" />} {done === 'link' ? 'Link copied' : 'Copy link'}
          </button>
          <button className="btn paper" onClick={() => mark('code', code)}>
            {done === 'code' ? <CheckIcon size={20} weight="bold" /> : <CopyIcon size={20} weight="bold" />} {done === 'code' ? 'Code copied' : 'Copy code'}
          </button>
        </div>
        {local && <p className="hint">This link works only on this computer. To invite phones on the same Wi-Fi, open the site with the network address shown in the start window.</p>}
      </div>
    </div>
  )
}

export function Scores({ table }: { table: TableView }) {
  const rows = [...table.scores].sort((a, b) => b.chips - b.bought - (a.chips - a.bought))
  return (
    <div className="scores-wrap">
      <table className="scores">
        <thead>
          <tr>
            <th scope="col">Player</th>
            <th scope="col">Result</th>
            <th scope="col">Chips</th>
            <th scope="col">Taken</th>
            <th scope="col" className="extra">
              Hands won
            </th>
            <th scope="col" className="extra">
              Best pot
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const net = r.chips - r.bought
            return (
              <tr key={r.pid} data-left={!r.seated}>
                <th scope="row">
                  <Face id={r.avatar} size={28} />
                  <span>
                    {r.name} {r.bot && <RobotIcon size={15} weight="fill" aria-label="Computer player" />}
                    <small>
                      Won {r.won} of {r.hands}
                    </small>
                  </span>
                </th>
                <td data-net={Math.sign(net)}>{net > 0 ? `+${chips(net)}` : net < 0 ? `−${chips(-net)}` : '0'}</td>
                <td>{chips(r.chips)}</td>
                <td>{chips(r.bought)}</td>
                <td className="extra">
                  {r.won} of {r.hands}
                </td>
                <td className="extra">{chips(r.biggest)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className="hint">“Taken” is every chip a player has been given at this table. While a hand is being played, chips already bet are not counted. Chips are for play only and have no value.</p>
    </div>
  )
}

const Switch = ({ on, onChange, children, note }: { on: boolean; onChange: (v: boolean) => void; children: React.ReactNode; note?: string }) => (
  <label className="switch">
    <span>
      {children}
      {note && <small>{note}</small>}
    </span>
    <input type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} />
    <i aria-hidden="true" />
  </label>
)

const FELTS: [Felt, string, string][] = [
  ['spruce', 'Spruce', '#1c6a50'],
  ['midnight', 'Midnight', '#28527c'],
  ['plum', 'Plum', '#7c2f4c'],
]

export function Settings() {
  const p = usePrefs()
  return (
    <div className="settings">
      <Switch on={p.sound} onChange={(sound) => (setPrefs({ sound }), sound && setTimeout(() => play('chips'), 30))}>
        Sound
      </Switch>
      <label className="slide">
        <span>Volume</span>
        <input type="range" min={5} max={100} value={Math.round(p.volume * 100)} disabled={!p.sound} style={{ '--part': `${p.volume * 100}%` }} onChange={(e) => setPrefs({ volume: Number(e.target.value) / 100 })} onPointerUp={() => play('chips')} />
      </label>
      <Switch on={p.fourColour} onChange={(fourColour) => setPrefs({ fourColour })} note="Blue diamonds and green clubs">
        Four-colour cards
      </Switch>
      <fieldset className="opts">
        <legend>Table cloth</legend>
        <div>
          {FELTS.map(([id, name, colour]) => (
            <label key={id}>
              <input type="radio" name="felt" checked={p.felt === id} onChange={() => setPrefs({ felt: id })} />
              <span>
                <i className="swatch" style={{ background: colour }} /> {name}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <p className="hint">These choices are yours alone. Other players keep their own.</p>
    </div>
  )
}

const HANDS: [string, string, string][] = [
  ['Royal flush', 'As Ks Qs Js Ts', 'Ten to ace, all one suit'],
  ['Straight flush', '9h 8h 7h 6h 5h', 'Five in a row, all one suit'],
  ['Four of a kind', 'Qs Qh Qd Qc 4s', 'All four of one rank'],
  ['Full house', 'Ts Th Td 6c 6h', 'Three of one rank and two of another'],
  ['Flush', 'Ad Jd 8d 5d 2d', 'Any five of one suit'],
  ['Straight', '8c 7h 6s 5d 4c', 'Five in a row, any suits'],
  ['Three of a kind', '7s 7h 7d Kc 2h', 'Three of one rank'],
  ['Two pair', 'Js Jd 4h 4c As', 'Two of one rank and two of another'],
  ['Pair', '9s 9d Ah 7c 3s', 'Two of one rank'],
  ['High card', 'Ac Qd 9h 6s 3c', 'Nothing above: the highest card counts'],
]

export function Help() {
  return (
    <div className="help">
      <h3>A hand, step by step</h3>
      <ol>
        <li>Everyone gets two cards that only they can see. Two players put in the small and big blind to start the pot.</li>
        <li>Players take turns to fold, call or raise. Then three shared cards are dealt, then a fourth, then a fifth, with a round of betting each time.</li>
        <li>The best five cards out of your two and the five shared ones win the pot. If everyone else folds, you win without showing.</li>
        <li>If you run out of chips in a hand you are all in: you stay in and can win from each player as much as you put in yourself.</li>
      </ol>
      <h3>Hands, best first</h3>
      <ul className="ranks">
        {HANDS.map(([name, cards, note]) => (
          <li key={name}>
            <span className="rank-cards">
              {cards.split(' ').map((c) => (
                <PlayingCard key={c} card={c} w={30} label={false} />
              ))}
            </span>
            <span>
              <b>{name}</b>
              <small>{note}</small>
            </span>
          </li>
        ))}
      </ul>
      <h3>Keys on a computer</h3>
      <dl className="keys">
        {[
          ['F', 'Fold'],
          ['C', 'Check or call'],
          ['R', 'Go to the bet slider'],
          ['1 to 5', 'Bet sizes from smallest to all in'],
          ['↑ ↓', 'One big blind more or less'],
          ['Enter', 'Place the bet'],
          ['M', 'Sound on or off'],
          ['T', 'Type a message'],
        ].map(([k, v]) => (
          <div key={k}>
            <dt>
              <kbd>{k}</kbd>
            </dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <p className="hint">Fair play: the server shuffles with a cryptographic random generator and deals. Other players’ cards and the cards to come are never sent to your device until they are turned over.</p>
    </div>
  )
}

export function HostPanel({ table, you, send, online }: { table: TableView; you: You; send: Send; online: boolean }) {
  const [cfg, setCfg] = useState<TableConfig>(table.nextCfg ?? table.cfg)
  const [asking, setAsking] = useState<string | null>(null)
  const changed = JSON.stringify(cfg) !== JSON.stringify(table.nextCfg ?? table.cfg)
  const others = table.seats.filter((s) => s && s.pid !== you.pid)
  return (
    <div className="host">
      {table.started && (
        <Switch on={table.paused} onChange={(on) => send({ t: 'pause', on })} note="The hand being played is finished first">
          Pause the game
        </Switch>
      )}
      <Switch on={table.locked} onChange={(on) => send({ t: 'lock', on })} note="People who already have a seat can still come back">
        Close the table to new players
      </Switch>
      <h3>Players</h3>
      {others.length === 0 && <p>Nobody else is here yet.</p>}
      <ul className="people">
        {others.map((s) => (
          <li key={s!.pid}>
            <Face id={s!.avatar} size={34} />
            <span>{s!.name}</span>
            {asking === s!.pid ? (
              <>
                <button className="btn small danger" disabled={!online} onClick={() => (send({ t: 'kick', pid: s!.pid }), setAsking(null))}>
                  Remove
                </button>
                <button className="btn small paper" onClick={() => setAsking(null)}>
                  Keep
                </button>
              </>
            ) : (
              <button className="btn small paper" onClick={() => setAsking(s!.pid)}>
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>
      <button className="btn paper" disabled={!online || table.seats.every(Boolean)} onClick={() => send({ t: 'bot' })}>
        <RobotIcon size={20} weight="bold" /> Add a computer player
      </button>
      {table.seats.some((s) => s?.bot) && <Row name="level" title="How good are the computer players?" options={LEVELS} value={table.level} show={(l) => l[0].toUpperCase() + l.slice(1)} onPick={(level) => send({ t: 'level', level })} />}
      <h3>{table.solo ? 'Stakes' : 'Stakes and time'}</h3>
      <TableOptions cfg={cfg} onChange={setCfg} seats={false} clock={!table.solo} />
      <button className="btn main" disabled={!changed || !online} onClick={() => send({ t: 'config', cfg })}>
        {table.started ? 'Use from the next hand' : 'Save'}
      </button>
    </div>
  )
}

export function SitDown({ table, seat, send, online, again }: { table: TableView; seat?: number; send: Send; online: boolean; again?: You | null }) {
  const p = usePrefs()
  const name = p.name.trim()
  const host = table.seats.find((s) => s?.host)
  return (
    <form
      className="sit"
      onSubmit={(e) => {
        e.preventDefault()
        if (again || name) send({ t: 'sit', name: again?.name ?? name, avatar: again?.avatar ?? p.avatar, ...(seat !== undefined ? { seat } : {}) })
      }}
    >
      {again ? <p>Your {chips(again.stack)} chips are still here.</p> : <Profile autoFocus={matchMedia('(pointer: fine)').matches} />}
      <p className="hint">
        {host ? `${host.name}'s table. ` : ''}Blinds {chips(table.cfg.sb)} / {chips(table.cfg.bb)}. {again ? '' : `You start with ${chips(table.cfg.buyIn)} play chips.`}
      </p>
      <button className="btn main" disabled={!online || (!again && !name)}>
        Sit down
      </button>
    </form>
  )
}
