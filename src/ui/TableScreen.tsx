import {
  ArrowsClockwiseIcon,
  ChatCircleTextIcon,
  CoinsIcon,
  CrownSimpleIcon,
  GearSixIcon,
  HouseIcon,
  ListIcon,
  PauseIcon,
  QuestionIcon,
  ShareNetworkIcon,
  SignOutIcon,
  SpeakerHighIcon,
  SpeakerSlashIcon,
  TrophyIcon,
  UserMinusIcon,
  UserPlusIcon,
} from '@phosphor-icons/react'
import { lazy, Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { APP_NAME } from '../../shared/config'
import type { ActionKind } from '../../shared/hand'
import type { ClientMsg } from '../../shared/protocol'
import type { EndReason } from '../net'
import { chips, spaced } from '../format'
import { setPrefs, usePrefs } from '../prefs'
import { Director } from '../scene'
import { Chat } from './Chat'
import { Controls } from './Controls'
import { useAwake, useWindow } from './hooks'
import { modeFor } from './layout'
import { Help, HostPanel, Invite, Scores, Settings, SitDown } from './Panels'
import { Sheet } from './Sheet'
import { Caption, Stage } from './Stage'

/** The 3D room is large, so the home page never has to wait for it. */
const Stage3D = lazy(() => import('./Stage3D').then((m) => ({ default: m.Stage3D })))
let flat = false

type Open = 'menu' | 'invite' | 'scores' | 'settings' | 'help' | 'host' | 'chat' | 'sit' | 'leave' | null

const ENDED: Record<EndReason, [string, string]> = {
  notfound: ['No table with this code', 'Check the code, or start a new table. Tables that nobody visits for a day are cleared away.'],
  closed: ['This table was closed', 'Nobody was here for a day, so it was cleared away.'],
  replaced: ['You are playing in another window', 'Your seat moved to the window you opened last.'],
  kicked: ['The host removed you from this table', 'You can start a table of your own at any time.'],
  full: ['This table has too many visitors', 'Try again in a little while.'],
  reload: ['There is a newer version', 'Load the page again to carry on. Your seat and chips are kept.'],
}

export function TableScreen({ code, goHome }: { code: string; goHome: () => void }) {
  const [round, setRound] = useState(0)
  const director = useMemo(() => new Director(code, round > 0), [code, round])
  useEffect(() => () => director.stop(), [director])
  const scene = useSyncExternalStore(director.subscribe, director.get)
  const { sound } = usePrefs()
  const win = useWindow()
  const mode = modeFor(win.w, win.h)
  const [open, setOpen] = useState<Open>(null)
  const [wantSeat, setWantSeat] = useState<number | undefined>()
  const [read, setRead] = useState(0)

  const t = scene.table
  const you = scene.you
  const online = scene.link === 'open'
  const send = (m: ClientMsg) => {
    if (!director.link.send(m)) director.say('You are not connected. Trying again.')
  }
  const act = (kind: ActionKind, to?: number) => {
    const h = director.get().table?.hand
    if (!h || director.get().sent) return
    director.sending()
    send({ t: 'act', hand: h.no, turn: h.turn, kind, ...(to !== undefined ? { to } : {}) })
  }
  const close = () => setOpen(null)
  const [solid, setSolid] = useState(!flat)
  const [seen, setSeen] = useState(flat)

  useAwake(!!you && you.seat !== null)

  const myTurn = !!you?.legal
  useEffect(() => {
    document.title = myTurn ? `Your turn | ${APP_NAME}` : `${APP_NAME} | table ${spaced(code)}`
    return () => void (document.title = APP_NAME)
  }, [myTurn, code])

  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).matches('input, textarea') || document.querySelector('dialog[open]')) return
      if (e.key.toLowerCase() === 'm') setPrefs({ sound: !sound })
      else if (e.key.toLowerCase() === 't') {
        e.preventDefault()
        const box = document.querySelector<HTMLInputElement>('.dock input')
        if (box) box.focus()
        else setOpen('chat')
      }
    }
    addEventListener('keydown', f)
    return () => removeEventListener('keydown', f)
  }, [sound])

  // Close the sit-down panel once seated.
  const seated = !!you && you.seat !== null
  useEffect(() => {
    if (seated && open === 'sit') setOpen(null)
  }, [seated])

  const lastChat = scene.log.findLast((l) => l.k === 'chat')?.id ?? 0
  const started = useRef<number | null>(null)
  if (started.current === null && t) started.current = lastChat
  const unread = lastChat > Math.max(read, started.current ?? 0) && open !== 'chat' && mode !== 'desk'
  useEffect(() => {
    if (open === 'chat') setRead(lastChat)
  }, [open, lastChat])

  // Against the computer nobody has to press start: the first cards come when you can see them.
  const begin = seen && online && !!t?.solo && !t.started && !!you?.host && seated
  useEffect(() => {
    if (begin) send({ t: 'start' })
  }, [begin])

  const onSeat = (seat: number) => {
    if (seated) return setOpen('invite')
    setWantSeat(seat)
    setOpen('sit')
  }

  if (scene.end) {
    const [title, text] = ENDED[scene.end]
    return (
      <main className="ended">
        <h1>{title}</h1>
        <p>{text}</p>
        <div className="ctl-row">
          {scene.end === 'reload' && (
            <button className="btn main" onClick={() => location.reload()}>
              <ArrowsClockwiseIcon size={20} weight="bold" /> Load again
            </button>
          )}
          {scene.end === 'replaced' && (
            <button className="btn main" onClick={() => setRound((r) => r + 1)}>
              Play here instead
            </button>
          )}
          <button className={`btn ${scene.end === 'reload' || scene.end === 'replaced' ? 'quiet' : 'main'}`} onClick={goHome}>
            <HouseIcon size={20} weight="bold" /> Home page
          </button>
        </div>
      </main>
    )
  }

  if (!t)
    return (
      <main className="ended" aria-busy="true">
        <h1>Finding the table</h1>
        <p>{scene.link === 'lost' ? 'The connection is slow. Still trying.' : `Table ${spaced(code)}`}</p>
        <button className="btn quiet" onClick={goHome}>
          <HouseIcon size={20} weight="bold" /> Home page
        </button>
      </main>
    )

  const again = you && you.seat === null && !scene.busy ? you : null
  const news = scene.log.findLast((l) => l.k !== 'chat' && l.k !== 'hand')

  return (
    <main className={`table ${mode} ${mode === 'desk' || (mode === 'portrait' && win.w > 600) ? 'roomy' : ''}`} data-turn={myTurn}>
      <header className="bar">
        <button className="round" aria-label="Menu" onClick={() => setOpen('menu')}>
          <ListIcon size={22} weight="bold" />
        </button>
        <p className="bar-info">
          <b>{spaced(code)}</b>
          <span>
            Blinds {chips(t.cfg.sb, true)} / {chips(t.cfg.bb, true)}
          </span>
        </p>
        {t.paused && (
          <p className="bar-tag">
            <PauseIcon size={14} weight="fill" /> Paused
          </p>
        )}
        <span className="bar-gap" />
        {mode === 'desk' && (
          <button className="round" aria-label="Results" onClick={() => setOpen('scores')}>
            <TrophyIcon size={20} weight="bold" />
          </button>
        )}
        <button className="round" aria-label="Invite friends" onClick={() => setOpen('invite')}>
          <UserPlusIcon size={20} weight="bold" />
        </button>
        <button className="round" aria-label={sound ? 'Turn sound off' : 'Turn sound on'} aria-pressed={!sound} onClick={() => setPrefs({ sound: !sound })}>
          {sound ? <SpeakerHighIcon size={20} weight="bold" /> : <SpeakerSlashIcon size={20} weight="bold" />}
        </button>
        {mode !== 'desk' && (
          <button className="round" aria-label={unread ? 'Chat and log, new message' : 'Chat and log'} data-new={unread} onClick={() => setOpen('chat')}>
            <ChatCircleTextIcon size={20} weight="bold" />
          </button>
        )}
      </header>

      {solid ? (
        <Suspense fallback={<div className="stage room" />}>
          <Stage3D scene={scene} mode={mode} skew={director.link.skew} onSeat={onSeat} onReady={() => setSeen(true)} onFail={() => ((flat = true), setSolid(false), setSeen(true))} />
        </Suspense>
      ) : (
        <Stage scene={scene} mode={mode} skew={director.link.skew} onSeat={onSeat} />
      )}

      <section className="foot" aria-label="Your moves">
        {mode === 'side' && <Caption scene={scene} />}
        {scene.busy ? (
          <div className="ctl ctl-note">
            <p className="ctl-text">You are already playing as {scene.busy} in another window.</p>
            <div className="ctl-row">
              <button className="btn main" onClick={() => director.link.takeOver()}>
                Play here instead
              </button>
              <button
                className="btn quiet"
                onClick={() => {
                  director.link.forget()
                  setWantSeat(undefined)
                  setOpen('sit')
                }}
              >
                Join as someone else
              </button>
            </div>
          </div>
        ) : seated ? (
          <Controls scene={scene} send={send} act={act} skew={director.link.skew} onInvite={() => setOpen('invite')} />
        ) : (
          <div className="ctl ctl-note">
            <p className="ctl-text">{t.seats.every(Boolean) ? 'Every seat is taken. You can watch until one is free.' : t.locked && !again ? 'The host has closed this table to new players. You can watch.' : 'You are watching.'}</p>
            {!t.seats.every(Boolean) && (!t.locked || again) && (
              <div className="ctl-row">
                <button
                  className="btn main"
                  onClick={() => {
                    setWantSeat(undefined)
                    setOpen('sit')
                  }}
                >
                  {again ? 'Sit down again' : 'Take a seat'}
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {mode === 'desk' && (
        <aside className="dock" aria-label="Log and chat">
          <Chat log={scene.log} me={you?.pid ?? null} send={send} canTalk={!!you && online} />
        </aside>
      )}

      {!online && (
        <p className="lost" role="status">
          <ArrowsClockwiseIcon size={18} weight="bold" /> Connection lost. Getting you back to your seat.
        </p>
      )}
      {scene.notice && (
        <p key={scene.notice.id} className="notice" role="alert">
          {scene.notice.text}
        </p>
      )}
      <p className="sr" role="status">
        {news?.text}
      </p>

      {open === 'menu' && (
        <Sheet title={`Table ${spaced(code)}`} onClose={close}>
          <ul className="menu">
            <Item icon={ShareNetworkIcon} onClick={() => setOpen('invite')}>
              Invite friends
            </Item>
            <Item icon={TrophyIcon} onClick={() => setOpen('scores')}>
              Results
            </Item>
            {seated && you.canAdd > 0 && !you.adding && (
              <Item icon={CoinsIcon} onClick={() => (send({ t: 'chips' }), close())}>
                Top up by {chips(you.canAdd)} chips
              </Item>
            )}
            {seated && t.started && (
              <Item icon={UserMinusIcon} onClick={() => (send({ t: 'out', on: !t.seats[you.seat!]?.out }), close())}>
                {t.seats[you.seat!]?.out ? 'Deal me in' : 'Sit out from the next hand'}
              </Item>
            )}
            {you?.host && (
              <Item icon={CrownSimpleIcon} onClick={() => setOpen('host')}>
                Host controls
              </Item>
            )}
            <Item icon={GearSixIcon} onClick={() => setOpen('settings')}>
              Sound and look
            </Item>
            <Item icon={QuestionIcon} onClick={() => setOpen('help')}>
              How to play
            </Item>
            <Item icon={seated ? SignOutIcon : HouseIcon} onClick={() => (seated ? setOpen('leave') : goHome())}>
              {seated ? 'Leave the table' : 'Home page'}
            </Item>
          </ul>
          <p className="hint">Play chips only. No money goes in or out.</p>
        </Sheet>
      )}
      {open === 'invite' && (
        <Sheet title="Invite friends" onClose={close}>
          <Invite code={code} />
        </Sheet>
      )}
      {open === 'scores' && (
        <Sheet title="Results" onClose={close} wide>
          <Scores table={t} />
        </Sheet>
      )}
      {open === 'settings' && (
        <Sheet title="Sound and look" onClose={close}>
          <Settings />
        </Sheet>
      )}
      {open === 'help' && (
        <Sheet title="How to play" onClose={close} wide>
          <Help />
        </Sheet>
      )}
      {open === 'host' && you?.host && (
        <Sheet title="Host controls" onClose={close}>
          <HostPanel table={t} you={you} send={send} online={online} />
        </Sheet>
      )}
      {open === 'chat' && (
        <Sheet title="Chat and log" onClose={close}>
          <Chat log={scene.log} me={you?.pid ?? null} send={send} canTalk={!!you && online} />
        </Sheet>
      )}
      {open === 'sit' && !seated && (
        <Sheet title={again ? 'Welcome back' : 'Take a seat'} onClose={close}>
          <SitDown table={t} seat={wantSeat} send={send} online={online} again={again} />
        </Sheet>
      )}
      {open === 'leave' && seated && (
        <Sheet title="Leave the table?" onClose={close}>
          <p>{you.cards && t.hand?.status !== 'done' && !t.seats[you.seat!]?.folded ? 'You fold this hand. ' : ''}Your {chips(you.stack)} chips stay here, so you can come back to them with the same link.</p>
          <div className="stack">
            <button
              className="btn main"
              onClick={() => {
                send({ t: 'leave' })
                goHome()
              }}
            >
              Leave the table
            </button>
            <button className="btn paper" onClick={close}>
              Stay
            </button>
          </div>
        </Sheet>
      )}
    </main>
  )
}

const Item = ({ icon: I, onClick, children }: { icon: typeof ListIcon; onClick: () => void; children: React.ReactNode }) => (
  <li>
    <button onClick={onClick}>
      <I size={22} weight="bold" /> {children}
    </button>
  </li>
)
