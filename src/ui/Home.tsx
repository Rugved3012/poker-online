import { SlidersHorizontalIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import { APP_NAME, cleanCode, CODE_LENGTH, DEFAULT_CONFIG, isCode, type TableConfig } from '../../shared/config'
import { chips, spaced } from '../format'
import { openTable } from '../net'
import { seatKey, usePrefs } from '../prefs'
import { ChipPile } from './Chips'
import { Help } from './Panels'
import { PlayingCard } from './PlayingCard'
import { Profile } from './Profile'
import { Sheet } from './Sheet'
import { TableOptions } from './TableOptions'

export function Home({ go }: { go: (code: string) => void }) {
  const p = usePrefs()
  const [cfg, setCfg] = useState<TableConfig>(DEFAULT_CONFIG)
  const [code, setCode] = useState('')
  const [open, setOpen] = useState<'options' | 'help' | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ at: 'start' | 'join'; text: string } | null>(null)
  const last = seatKey.last()
  const name = p.name.trim()

  const start = async () => {
    if (!name) return setError({ at: 'start', text: 'Type your name first, so friends know who you are.' })
    setBusy(true)
    setError(null)
    try {
      go(await openTable({ name, avatar: p.avatar, cfg }))
    } catch (e) {
      setError({ at: 'start', text: (e as Error).message })
      setBusy(false)
    }
  }
  const join = () => {
    if (!isCode(code)) return setError({ at: 'join', text: `A table code has ${CODE_LENGTH} letters and numbers, for example K7W 2QD.` })
    go(code)
  }

  return (
    <main className="home">
      <section className="home-words">
        <h1>{APP_NAME}</h1>
        <p>A real card table for you and your friends. Open one, send the link, and play Texas Hold’em from any phone or computer.</p>
      </section>

      <div className="home-table" aria-hidden="true">
        <img src={`/art/wide-${p.felt}.webp`} srcSet={`/art/wide-${p.felt}-s.webp 1000w, /art/wide-${p.felt}.webp 2000w`} sizes="(max-width: 899px) 820px, 80vw" alt="" draggable={false} />
        <div className="home-cards">
          {['Ts', 'Js', 'Qs', '4d', '7h'].map((c, i) => (
            <PlayingCard key={c} card={c} w={74} label={false} style={{ '--i': i }} className="home-card" />
          ))}
        </div>
        <div className="home-chips">
          <ChipPile amount={7740} size={44} tall={6} stacks={3} />
        </div>
        <div className="home-hole">
          <PlayingCard card="As" w={118} label={false} />
          <PlayingCard card="Ks" w={118} label={false} />
        </div>
      </div>

      <div className="home-forms">
        <form
          className="paper"
          onSubmit={(e) => {
            e.preventDefault()
            void start()
          }}
        >
          <Profile />
          <div className="summary">
            <p>
              Blinds {chips(cfg.sb)} / {chips(cfg.bb)}, {chips(cfg.buyIn)} chips each, {cfg.seats} seats, {cfg.turnSecs} seconds to act
            </p>
            <button type="button" className="btn small paper" onClick={() => setOpen('options')}>
              <SlidersHorizontalIcon size={18} weight="bold" /> Change
            </button>
          </div>
          <button className="btn main big" disabled={busy}>
            {busy ? 'Opening your table' : 'Start a table'}
          </button>
          {error?.at === 'start' && (
            <p className="error" role="alert">
              {error.text}
            </p>
          )}
        </form>

        <form
          className="join"
          onSubmit={(e) => {
            e.preventDefault()
            join()
          }}
        >
          <label className="field">
            <span>Have a table code?</span>
            <input
              value={code.length > 3 ? spaced(code) : code}
              onChange={(e) => {
                setCode(cleanCode(e.target.value))
                setError(null)
              }}
              placeholder="K7W 2QD"
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              className="code"
            />
          </label>
          <button className="btn quiet">Join</button>
          {error?.at === 'join' && (
            <p className="error" role="alert">
              {error.text}
            </p>
          )}
          {last && (
            <button type="button" className="btn quiet back" onClick={() => go(last)}>
              Go back to table {spaced(last)}
            </button>
          )}
        </form>

        <footer>
          <p>Play chips only. No money goes in, no money comes out, and chips cannot be bought or sold.</p>
          <button className="link" onClick={() => setOpen('help')}>
            How to play
          </button>
        </footer>
      </div>

      {open === 'options' && (
        <Sheet title="Your table" onClose={() => setOpen(null)}>
          <TableOptions cfg={cfg} onChange={setCfg} seats />
          <button className="btn main" onClick={() => setOpen(null)}>
            Done
          </button>
        </Sheet>
      )}
      {open === 'help' && (
        <Sheet title="How to play" onClose={() => setOpen(null)} wide>
          <Help />
        </Sheet>
      )}
    </main>
  )
}
