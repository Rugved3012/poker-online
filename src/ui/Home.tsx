import { MinusIcon, PlusIcon, RobotIcon, SlidersHorizontalIcon, UsersThreeIcon } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { APP_NAME, cleanCode, CODE_LENGTH, DEFAULT_CONFIG, isCode, LEVELS, MAKERS, MAX_SEATS, type Level, type TableConfig } from '../../shared/config'
import { chips, spaced } from '../format'
import { openTable } from '../net'
import { seatKey, setPrefs, usePrefs } from '../prefs'
import { Help } from './Panels'
import { Profile } from './Profile'
import { Sheet } from './Sheet'
import { TableOptions } from './TableOptions'

export const LEVEL_TEXT: Record<Level, [string, string]> = {
  easy: ['Easy', 'Calls a lot and rarely bluffs. Good for learning.'],
  normal: ['Normal', 'Sensible players who fold bad hands.'],
  hard: ['Hard', 'Plays the odds and its position, and bluffs you.'],
}

export function Home({ go }: { go: (code: string) => void }) {
  const p = usePrefs()
  const [cfg, setCfg] = useState<TableConfig>(DEFAULT_CONFIG)
  const [code, setCode] = useState('')
  const [open, setOpen] = useState<'options' | 'help' | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ at: 'start' | 'join'; text: string } | null>(null)
  const last = seatKey.last()
  const name = p.name.trim()
  const alone = p.mode === 'computer'

  useEffect(() => setError(null), [name])

  // While you type your name, the card room is fetched quietly so your table opens at once.
  useEffect(() => {
    if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return
    const id = setTimeout(() => {
      void import('./Stage3D').catch(() => {})
      const phone = matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 560
      for (const f of ['motion.bin', 'light.hdr', `people${phone ? '' : '-hq'}/Business_Male_04.glb`, 'deck.webp', 'cloth.webp', 'leather.webp', phone ? 'room-s.webp' : 'room.webp']) void fetch(`/3d/${f}`, { priority: 'low' } as RequestInit).catch(() => {})
    }, 1200)
    return () => clearTimeout(id)
  }, [])

  const start = async () => {
    if (!name) return setError({ at: 'start', text: alone ? 'Type your name first.' : 'Type your name first, so friends know who you are.' })
    setBusy(true)
    setError(null)
    try {
      go(await openTable(alone ? { name, avatar: p.avatar, cfg: { ...cfg, seats: p.bots + 1 }, solo: { bots: p.bots, level: p.level } } : { name, avatar: p.avatar, cfg }))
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
      <picture className="home-scene" aria-hidden="true">
        <source media="(max-width: 899px) and (orientation: portrait)" srcSet="/art/home-s.webp" />
        <img src="/art/home.webp" srcSet="/art/home-m.webp 1440w, /art/home.webp 2560w" sizes="100vw" alt="" draggable={false} />
      </picture>

      <div className="home-side">
        <header className="home-words">
          <h1>{APP_NAME}</h1>
          <p>Take a chair in the card room. Play Texas Hold’em face to face with your friends, or practise against computer players.</p>
        </header>

        <form
          className="home-card"
          onSubmit={(e) => {
            e.preventDefault()
            void start()
          }}
        >
          <fieldset className="mode">
            <legend className="sr">Who do you want to play with?</legend>
            <label>
              <input type="radio" name="mode" checked={!alone} onChange={() => (setPrefs({ mode: 'friends' }), setError(null))} />
              <span>
                <UsersThreeIcon size={21} weight="bold" /> With friends
              </span>
            </label>
            <label>
              <input type="radio" name="mode" checked={alone} onChange={() => (setPrefs({ mode: 'computer' }), setError(null))} />
              <span>
                <RobotIcon size={21} weight="bold" /> With computers
              </span>
            </label>
          </fieldset>
          <Profile />
          {alone && (
            <div className="solo">
              <div className="count" role="group" aria-label="Opponents">
                <span>Opponents</span>
                <button type="button" className="round" aria-label="One opponent less" disabled={p.bots <= 1} onClick={() => setPrefs({ bots: p.bots - 1 })}>
                  <MinusIcon size={16} weight="bold" />
                </button>
                <b aria-live="polite">{p.bots}</b>
                <button type="button" className="round" aria-label="One opponent more" disabled={p.bots >= MAX_SEATS - 1} onClick={() => setPrefs({ bots: p.bots + 1 })}>
                  <PlusIcon size={16} weight="bold" />
                </button>
              </div>
              <fieldset className="mode small">
                <legend>How good are they?</legend>
                {LEVELS.map((l) => (
                  <label key={l}>
                    <input type="radio" name="level" checked={p.level === l} onChange={() => setPrefs({ level: l })} />
                    <span>{LEVEL_TEXT[l][0]}</span>
                  </label>
                ))}
              </fieldset>
              <p className="solo-note">{LEVEL_TEXT[p.level][1]}</p>
            </div>
          )}
          <div className="summary">
            <p>
              Blinds {chips(cfg.sb)} / {chips(cfg.bb)}, {chips(cfg.buyIn)} chips each{alone ? ', no time limit' : `, ${cfg.seats} seats, ${cfg.turnSecs} seconds to act`}
            </p>
            <button type="button" className="btn small quiet" onClick={() => setOpen('options')}>
              <SlidersHorizontalIcon size={18} weight="bold" /> Change
            </button>
          </div>
          <button className="btn main big" disabled={busy}>
            {busy ? 'Opening your table' : alone ? 'Deal me in' : 'Start a table'}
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
          {!alone && (
            <>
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
            </>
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
          <p className="makers">
            Made by{' '}
            {MAKERS.map(([who, where], i) => (
              <span key={who}>
                {i > 0 && ' & '}
                <a href={where} target="_blank" rel="noopener">
                  {who}
                </a>
              </span>
            ))}
          </p>
        </footer>
      </div>

      {open === 'options' && (
        <Sheet title="Your table" onClose={() => setOpen(null)}>
          <TableOptions cfg={cfg} onChange={setCfg} seats={!alone} clock={!alone} />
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
