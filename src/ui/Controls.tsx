import { MinusIcon, PlusIcon, RobotIcon, ShareNetworkIcon, SkipForwardIcon } from '@phosphor-icons/react'
import { useEffect, useRef, useState } from 'react'
import type { ActionKind, Legal } from '../../shared/hand'
import type { ClientMsg } from '../../shared/protocol'
import { chips } from '../format'
import type { Scene } from '../scene'
import { play } from '../sound'
import { useTick } from './hooks'

interface Props {
  scene: Scene
  send: (m: ClientMsg) => void
  act: (kind: ActionKind, to?: number) => void
  skew: number
  onInvite: () => void
}

/** Everything the player can do right now, always in the same place on screen. */
export function Controls(p: Props) {
  const { scene, send } = p
  const t = scene.table!
  const you = scene.you!
  const hand = t.hand
  const seat = you.seat !== null ? t.seats[you.seat] : null
  const online = scene.link === 'open'

  if (you.legal && hand) return <Act key={`${hand.no}.${hand.turn}`} {...p} legal={you.legal} />

  // A table against the computer starts by itself as soon as the room is there.
  if (!t.started && t.solo && you.host) return <Note text="The dealer is shuffling." />
  if (!t.started) {
    const players = t.seats.filter(Boolean).length
    const host = t.seats.find((s) => s?.host)
    return (
      <div className="ctl ctl-lobby">
        <p className="ctl-text">
          {you.host ? (players < 2 ? 'Invite a friend, or add a computer player to practise.' : `${players} players are ready.`) : `Waiting for ${host?.name ?? 'the host'} to start.`}
        </p>
        <div className="ctl-row lobby-row" data-host={you.host}>
          <button className="btn quiet" onClick={p.onInvite}>
            <ShareNetworkIcon size={20} weight="bold" /> Invite
          </button>
          {you.host && (
            <button className="btn quiet" onClick={() => send({ t: 'bot' })} disabled={!online || players >= t.cfg.seats}>
              <RobotIcon size={20} weight="bold" /> Add computer
            </button>
          )}
          {you.host && (
            <button className="btn main" onClick={() => send({ t: 'start' })} disabled={!online || players < 2}>
              Deal the cards
            </button>
          )}
        </div>
      </div>
    )
  }

  if (scene.closing) return <Note text="The betting is over." />
  const inHand = !!seat?.inHand && !seat.folded && !!hand && hand.status !== 'done'
  if (you.leaving)
    return (
      <Note text="You leave the table when this hand is over.">
        <button className="btn quiet" disabled={!online} onClick={() => send({ t: 'sit', name: you.name, avatar: you.avatar })}>
          Stay after all
        </button>
      </Note>
    )
  if (!inHand && you.stack === 0 && hand?.status !== 'runout' && !(seat?.inHand && hand && hand.status !== 'done'))
    return (
      <Note text={you.adding ? 'New chips arrive with the next hand.' : 'You are out of chips.'}>
        {!you.adding && (
          <button className="btn main" disabled={!online} onClick={() => send({ t: 'chips' })}>
            Take {chips(t.cfg.buyIn)} more chips
          </button>
        )}
      </Note>
    )
  if (seat?.out && !inHand)
    return (
      <Note text="You are sitting out.">
        <button className="btn main" disabled={!online} onClick={() => send({ t: 'out', on: false })}>
          Deal me in
        </button>
      </Note>
    )
  if (you.owes > 0 && !seat?.inHand)
    return (
      <Note text={you.payNow ? `You pay ${chips(you.owes)} and join the next hand you can.` : 'You join when the big blind reaches your seat.'}>
        <button className="btn quiet" disabled={!online} onClick={() => send({ t: 'paynow', on: !you.payNow })}>
          {you.payNow ? 'Wait for the big blind' : `Pay ${chips(you.owes)} and join sooner`}
        </button>
      </Note>
    )
  // Deciding ahead only makes sense while somebody else can still act.
  const others = t.seats.some((s) => s && s.pid !== you.pid && s.inHand && !s.folded && !s.allIn)
  if (inHand && hand.status === 'betting' && !seat.allIn && others) return <Ahead {...p} />
  if (you.canShow && !you.canSkip)
    return (
      <Note text={seat?.folded || seat?.mucked ? 'Your cards stay hidden.' : 'You won without showing.'}>
        <button className="btn quiet" disabled={!online} onClick={() => send({ t: 'show' })}>
          Show my cards
        </button>
      </Note>
    )
  if (inHand) return <Note text={hand.status === 'runout' || seat.allIn ? 'All in. No more decisions this hand.' : 'The betting is over.'} />
  if (t.paused) return <Note text="The host has paused the game." />
  if (!hand || hand.status === 'done') {
    const ready = t.seats.filter((s) => s && !s.out && s.stack > 0).length
    if (ready < 2)
      return (
        <Note text="Waiting for another player.">
          <button className="btn quiet" onClick={p.onInvite}>
            <ShareNetworkIcon size={20} weight="bold" /> Invite
          </button>
        </Note>
      )
    return <Note text="The next hand is on its way." />
  }
  return (
    <Note text={seat?.folded ? (you.canSkip ? 'You folded.' : 'You folded. The next hand is soon.') : 'You are in from the next hand.'}>
      {you.canSkip && (
        <button className="btn main" disabled={!online} onClick={() => send({ t: 'skip' })}>
          <SkipForwardIcon size={20} weight="fill" /> Next hand
        </button>
      )}
    </Note>
  )
}

const Note = ({ text, children }: { text: string; children?: React.ReactNode }) => (
  <div className="ctl ctl-note">
    <p className="ctl-text">{text}</p>
    {children && <div className="ctl-row">{children}</div>}
  </div>
)

/* ---------- Deciding before your turn ---------- */

type Plan = { key: string; kind: 'checkfold' | 'check' | 'call'; amount: number }
let plan: Plan | null = null

function Ahead({ scene }: Props) {
  const [, redraw] = useState(0)
  const hand = scene.table!.hand!
  const seat = scene.table!.seats[scene.you!.seat!]!
  const key = `${hand.no}.${hand.street}`
  const owed = Math.min(seat.stack, Math.max(0, hand.currentBet - seat.bet))
  const now = plan?.key === key ? plan : null
  const set = (kind: Plan['kind']) => {
    plan = now?.kind === kind && now.amount === owed ? null : { key, kind, amount: owed }
    redraw((n) => n + 1)
  }
  const Choice = ({ kind, children }: { kind: Plan['kind']; children: React.ReactNode }) => (
    <button className="btn ahead" role="switch" aria-checked={now?.kind === kind && (kind === 'checkfold' || now.amount === owed)} onClick={() => set(kind)}>
      {children}
    </button>
  )
  return (
    <div className="ctl ctl-ahead">
      <p className="ctl-text">Decide ahead</p>
      <div className="ctl-row">
        <Choice kind="checkfold">{owed ? 'Fold' : 'Check or fold'}</Choice>
        {owed ? <Choice kind="call">Call {chips(owed)}</Choice> : <Choice kind="check">Check</Choice>}
      </div>
    </div>
  )
}

/** The choice made ahead of time, if it still fits. A bigger bet cancels "check" and "call". */
function plannedAction(key: string, legal: Legal): ActionKind | null {
  const p = plan
  plan = null
  if (!p || p.key !== key) return null
  if (p.kind === 'checkfold') return legal.canCheck ? 'check' : 'fold'
  if (p.kind === 'check') return legal.canCheck ? 'check' : null
  return !legal.canCheck && legal.toCall === p.amount ? 'call' : null
}

/* ---------- Your turn ---------- */

const STEPS = 1000

function Act({ scene, act, skew, legal }: Props & { legal: Legal }) {
  const t = scene.table!
  const hand = t.hand!
  const { minTo, maxTo, toCall, canCheck, canRaise } = legal
  const unit = t.cfg.sb
  const [to, setTo] = useState(minTo)
  const [typed, setTyped] = useState<string | null>(null)
  const [sure, setSure] = useState(false)
  const [auto] = useState(() => plannedAction(`${hand.no}.${hand.street}`, legal))
  const waiting = scene.sent || scene.link !== 'open' || auto !== null
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!auto) return
    const id = setTimeout(() => act(auto), 320)
    return () => clearTimeout(id)
    // Runs once for this turn: the choice was made before the turn began.
  }, [])

  const fit = (v: number) => {
    const r = Math.round(v / unit) * unit
    return r >= maxTo || v >= maxTo ? maxTo : Math.max(minTo, r)
  }
  const potShare = (f: number) => fit(hand.currentBet + f * (hand.total + toCall))
  // The slider moves in even proportions, so small bets stay easy to choose with a deep stack.
  const fromStep = (s: number) => fit(minTo * (maxTo / minTo) ** (s / STEPS))
  const step = maxTo > minTo ? Math.round((Math.log(to / minTo) / Math.log(maxTo / minTo)) * STEPS) : STEPS
  const nudge = (by: number) => {
    setTyped(null)
    setTo((v) => (v + by >= maxTo ? maxTo : Math.max(minTo, v + by)))
  }
  const raise = () => canRaise && act('raise', to)
  const fold = () => {
    if (canCheck && !sure) return setSure(true)
    act('fold')
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return
      if (el.matches('input:not([type=range]), textarea') && !el.closest('.ctl')) return
      if (waiting) return
      const inField = el.matches('.sum input')
      const k = e.key.toLowerCase()
      if (k === 'enter' && (inField || el === document.body || el.matches('input[type=range]'))) raise()
      else if (inField) return
      else if (k === 'f') fold()
      else if (k === 'c') act(canCheck ? 'check' : 'call')
      else if (!canRaise) return
      else if (k === 'r') box.current?.querySelector<HTMLInputElement>('input[type=range]')?.focus()
      else if (k === 'arrowup' || k === '+' || k === '=') nudge(t.cfg.bb)
      else if (k === 'arrowdown' || k === '-') nudge(-t.cfg.bb)
      else if ('12345'.includes(k)) setTo([minTo, potShare(0.5), potShare(0.75), potShare(1), maxTo][Number(k) - 1])
      else return
      e.preventDefault()
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  })

  const presets: [string, number][] = [
    ['Min', minTo],
    ['½ pot', potShare(0.5)],
    ['¾ pot', potShare(0.75)],
    ['Pot', potShare(1)],
    ['All in', maxTo],
  ]
  const allIn = to === maxTo

  return (
    <div className="ctl ctl-act" ref={box} aria-busy={waiting}>
      <TurnBar scene={scene} skew={skew} />
      {canRaise ? (
        <>
          <div className="presets" role="group" aria-label="Bet sizes">
            {presets.map(([label, v], i) => (
              <button key={label} className="preset" data-on={i === presets.findIndex((p) => p[1] === to)} disabled={waiting} onClick={() => (setTyped(null), setTo(v), play('chip', 0, 0.5))}>
                {label}
              </button>
            ))}
          </div>
          <div className="sizer">
            <button className="round" aria-label="Less" disabled={waiting || to <= minTo} onClick={() => nudge(-t.cfg.bb)}>
              <MinusIcon size={18} weight="bold" />
            </button>
            <input
              type="range"
              min={0}
              max={STEPS}
              value={step}
              disabled={waiting || minTo === maxTo}
              style={{ '--part': `${step / 10}%` }}
              aria-label="Bet size"
              aria-valuetext={chips(to)}
              onChange={(e) => (setTyped(null), setTo(fromStep(Number(e.target.value))))}
            />
            <button className="round" aria-label="More" disabled={waiting || to >= maxTo} onClick={() => nudge(t.cfg.bb)}>
              <PlusIcon size={18} weight="bold" />
            </button>
            <label className="sum">
              <span className="sr">Amount</span>
              <input
                inputMode="numeric"
                autoComplete="off"
                disabled={waiting}
                value={typed ?? chips(to)}
                onFocus={(e) => {
                  setTyped(String(to))
                  const el = e.currentTarget
                  requestAnimationFrame(() => el.select())
                }}
                onChange={(e) => {
                  const s = e.target.value.replace(/\D/g, '').slice(0, 9)
                  setTyped(s)
                  if (s) setTo(Math.min(maxTo, Math.max(minTo, Number(s))))
                }}
                onBlur={() => setTyped(null)}
              />
            </label>
          </div>
        </>
      ) : (
        <p className="ctl-text only">{toCall >= (scene.you?.stack ?? 0) && toCall > 0 ? 'Calling puts you all in.' : 'You can only call or fold here.'}</p>
      )}
      <div className="moves">
        <button className="btn fold" disabled={waiting} data-sure={sure} onClick={fold}>
          {sure ? 'Fold anyway?' : 'Fold'}
        </button>
        <button className="btn call" disabled={waiting} data-auto={auto === 'check' || auto === 'call'} onClick={() => act(canCheck ? 'check' : 'call')}>
          {canCheck ? (
            'Check'
          ) : (
            <>
              Call <b>{chips(toCall)}</b>
            </>
          )}
        </button>
        {canRaise && (
          <button className="btn raise" disabled={waiting} onClick={raise}>
            {allIn ? 'All in' : hand.currentBet > 0 ? 'Raise to' : 'Bet'} <b>{chips(to)}</b>
          </button>
        )}
      </div>
    </div>
  )
}

function TurnBar({ scene, skew }: { scene: Scene; skew: number }) {
  const h = scene.table!.hand!
  useTick(true, 200)
  const now = Date.now() + skew
  const extra = now >= h.turnEnds && h.bankEnds > h.turnEnds
  const [from, to] = extra ? [h.turnEnds, h.bankEnds] : [h.turnFrom, h.turnEnds]
  const left = Math.max(0, Math.ceil((to - now) / 1000))
  const part = Math.min(1, Math.max(0, (to - now) / Math.max(1, to - from)))
  const last = useRef(99)
  useEffect(() => {
    if (h.turnEnds && left < last.current && left <= 5 && left > 0) play('tick')
    last.current = left
  }, [left])
  if (!h.turnEnds)
    return (
      <div className="turnbar">
        <span>Your turn, take your time</span>
        <i />
      </div>
    )
  return (
    <div className="turnbar" data-extra={extra} data-low={left <= 5}>
      <span>{extra ? `Extra time: ${left} seconds` : left <= 10 ? `Your turn: ${left} seconds` : 'Your turn'}</span>
      <i style={{ transform: `scaleX(${part})` }} />
    </div>
  )
}
