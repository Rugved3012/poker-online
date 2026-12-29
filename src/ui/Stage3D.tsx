import { CrownSimpleIcon, PlusIcon, RobotIcon, WifiSlashIcon } from '@phosphor-icons/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Said } from '../../shared/hand'
import { odds } from '../../shared/odds'
import type { SeatView } from '../../shared/protocol'
import { describeHolding } from '../../shared/rank'
import { chips } from '../format'
import { usePrefs } from '../prefs'
import type { Scene } from '../scene'
import { CardRoom } from '../three/cardroom'
import { useSize, useTick } from './hooks'
import type { Mode } from './layout'
import { PlayingCard } from './PlayingCard'
import { Caption } from './Stage'

const SAID: Record<Said, string> = { sb: 'Small blind', bb: 'Big blind', post: 'Paid in', fold: 'Fold', check: 'Check', call: 'Call', bet: 'Bet', raise: 'Raise', allin: 'All in' }

export function Stage3D({ scene, mode, skew, onSeat, onReady, onFail }: { scene: Scene; mode: Mode; skew: number; onSeat: (seat: number) => void; onReady: () => void; onFail: () => void }) {
  const [ref, { w, h }] = useSize<HTMLDivElement>()
  const canvas = useRef<HTMLCanvasElement>(null)
  const [room, setRoom] = useState<CardRoom | null>(null)
  const [ready, setReady] = useState(0)
  /** Counts fresh starts after the device took the 3D picture away. */
  const [round, setRound] = useState(0)
  const { felt, fourColour } = usePrefs()
  const t = scene.table!
  const n = t.cfg.seats
  const me = scene.you?.seat ?? null
  const place = (seat: number) => (seat - (me ?? 0) + n) % n
  const hand = t.hand

  useEffect(() => {
    let r: CardRoom
    try {
      r = new CardRoom(canvas.current!, { phone: matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 560, felt, four: fourColour })
    } catch (e) {
      console.warn('This device cannot show the 3D room.', e)
      return onFail()
    }
    let again = 0
    r.onLost = () => {
      setReady(0)
      setRoom(null)
      again = window.setTimeout(() => (round < 2 ? setRound(round + 1) : onFail()), 600)
    }
    r.onProgress = (k) => setReady(Math.min(0.99, k))
    r.load().then(
      () => {
        setReady(1)
        onReady()
      },
      (e) => {
        console.warn('The 3D room could not be loaded.', e)
        onFail()
      },
    )
    r.start()
    setRoom(r)
    if (import.meta.env.DEV) (window as unknown as { room: CardRoom }).room = r
    const move = (e: PointerEvent) => e.pointerType === 'mouse' && r.point((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1)
    addEventListener('pointermove', move)
    return () => {
      clearTimeout(again)
      removeEventListener('pointermove', move)
      r.dispose()
    }
  }, [round])
  useEffect(() => room?.resize(w, h), [room, w, h])
  useEffect(() => room?.setFelt(felt), [room, felt])
  useEffect(() => room?.setColours(fourColour), [room, fourColour])
  useEffect(() => room?.update(scene), [room, scene])

  const shown = t.seats.filter((s): s is SeatView => !!s && s.inHand && !s.folded && !!s.cards)
  const chances = useMemo(() => {
    if (hand?.status !== 'runout' || shown.length < 2 || scene.seen === 5) return null
    const o = odds(shown.map((s) => s.cards!), hand.board.slice(0, scene.seen))
    return new Map(shown.map((s, i) => [s.seat, Math.round(o[i] * 100)]))
  }, [hand?.no, hand?.status, scene.seen, shown.length])

  const pots = (hand?.pots ?? []).filter((p) => p.amount > 0)

  return (
    <div className="stage room" ref={ref} data-mode={mode}>
      <canvas key={round} ref={canvas} aria-hidden="true" />
      <div className="room-dim" aria-hidden="true" />
      {ready < 1 && (
        <div className="room-wait" role="status">
          <b>Getting the card room ready</b>
          <i style={{ '--k': ready }} />
        </div>
      )}
      {room && ready === 1 && (
        <>
          {t.seats.map((s, seat) => {
            const i = place(seat)
            if (!s) return i === 0 && me !== null ? null : <Free key={`e${seat}`} room={room} spot={i} canSit={me === null && !t.locked} busy={!!hand && me !== null} onClick={() => onSeat(seat)} />
            return <Plate key={s.pid} s={s} room={room} scene={scene} skew={skew} chance={chances?.get(seat)} small={mode !== 'desk'} />
          })}
          {t.seats.map((s) => s && s.bet > 0 && !scene.gathering && <Sum key={`b${s.pid}`} room={room} what="bet" id={s.pid} text={chips(s.bet, true)} />)}
          {!scene.payouts.length && pots.length > 1 && pots.map((p, i) => <Sum key={`p${i}`} room={room} what="pot" id={i} text={chips(p.amount, true)} note={i === 0 ? 'Main' : pots.length === 2 ? 'Side' : `Side ${i}`} />)}
          {hand && hand.total > 0 && pots.length < 2 && !scene.payouts.length && <Sum key={pots.length || hand.board.length ? 'pot' : 'mid'} room={room} what={pots.length || hand.board.length ? 'all' : 'middle'} id={0} text={`Pot ${chips(hand.total, true)}`} />}
          {mode !== 'side' && <Caption scene={scene} />}
        </>
      )}
    </div>
  )
}

function useTag(room: CardRoom, key: string, at: Parameters<CardRoom['tag']>[2], shift?: string) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    room.tag(key, ref.current, at, shift)
    return () => room.tag(key, null, at)
  }, [room, key, shift])
  return ref
}

function Sum({ room, what, id, text, note }: { room: CardRoom; what: 'bet' | 'pot' | 'all' | 'middle'; id: string | number; text: string; note?: string }) {
  const ref = useTag(room, `${what}:${id}`, () => room.where(what === 'all' ? 'pot' : what, id), what === 'bet' ? 'translate(-50%, 25%)' : what === 'all' ? 'translate(34px, -92%)' : 'translate(-50%, -215%)')
  return (
    <div ref={ref} className="sum-tag">
      {note && <small>{note}</small>}
      {text}
    </div>
  )
}

function Free({ room, spot, canSit, busy, onClick }: { room: CardRoom; spot: number; canSit: boolean; busy: boolean; onClick: () => void }) {
  const ref = useTag(room, `free:${spot}`, () => room.where('head', spot))
  return (
    <div ref={ref} className="free">
      <button data-quiet={busy} onClick={onClick} aria-label={canSit ? 'Sit here' : 'Free seat: invite a friend'}>
        {canSit ? 'Sit here' : <PlusIcon size={18} weight="bold" />}
      </button>
    </div>
  )
}

/** The name plate in front of a player, with everything others may know about them. */
function Plate({ s, room, scene, skew, chance, small }: { s: SeatView; room: CardRoom; scene: Scene; skew: number; chance?: number; small: boolean }) {
  const t = scene.table!
  const hand = t.hand
  const hero = scene.you?.pid === s.pid
  const ref = useTag(room, `seat:${s.pid}`, () => room.where(hero ? 'hole' : 'head', s.pid), hero ? 'translate(var(--hero-gap), -60%)' : 'translate(-50%, -100%)')
  const acting = hand?.toAct === s.seat && hand.status === 'betting'
  const won = !!(hand?.status === 'done' || scene.payouts.length ? hand?.awards.some((a) => a.winners.some((x) => x.seat === s.seat)) : false)
  const gone = (s.folded || s.mucked) && !won
  const quiet = s.out || s.waiting || (!!hand && !s.inHand)
  const turned = hand?.board.slice(0, scene.seen) ?? []
  const mine = hero ? scene.you?.cards : null
  const tag = won ? null : s.said && hand ? SAID[s.said] : null
  const line = s.out ? 'Sitting out' : s.waiting ? 'Waiting' : s.stack === 0 && s.allIn && hand && hand.status !== 'done' ? 'All in' : chips(s.stack, true)
  const made = hero ? (mine && !s.folded && hand ? describeHolding(mine, turned) : null) : s.cards && turned.length >= 3 && !gone ? describeHolding(s.cards, turned) : null
  const talk = scene.talk[s.pid]
  const best = (hand?.status === 'done' || scene.payouts.length) && won ? (scene.focus?.best ?? null) : null
  return (
    <div ref={ref} className={`plate ${hero ? 'is-hero' : ''}`} data-acting={acting} data-gone={gone} data-quiet={quiet} data-won={won}>
      {!hero && s.cards && !gone && (
        <span className="plate-cards">
          {s.cards.map((c) => (
            <PlayingCard key={c} card={c} w={small ? 27 : 36} className={best ? (best.includes(c) ? 'win' : 'dim') : ''} />
          ))}
        </span>
      )}
      <span className="plate-in">
        <span className="plate-name">
          {s.host && <CrownSimpleIcon size={12} weight="fill" aria-label="Host" />}
          {s.bot && <RobotIcon size={13} weight="fill" aria-label="Computer player" />}
          {!s.online && <WifiSlashIcon className="off" size={13} weight="bold" aria-label="Connection lost" />}
          <span>{hero ? 'You' : s.name}</span>
        </span>
        {chance === undefined ? (
          <b className="plate-stack" data-word={/[a-z]/.test(line)}>
            {line}
          </b>
        ) : (
          <b className="plate-stack chance" title="Chance of winning">
            {chance}%
          </b>
        )}
        {(tag || made) && (
          <span className="plate-foot" key={`${hand?.no}-${hand?.street}-${s.said}-${s.bet}`}>
            {tag && !(hero && small && made) && (
              <i className="plate-said" data-kind={s.said}>
                {tag}
              </i>
            )}
            {made && <i className="plate-made">{made}</i>}
          </span>
        )}
        {acting && hand && hand.turnEnds > 0 && <Left key={hand.turn} hand={hand} skew={skew} />}
      </span>
      {talk && (
        <span key={talk.id} className="plate-talk">
          {talk.text}
        </span>
      )}
    </div>
  )
}

/** Time left as a line that runs out along the plate. */
function Left({ hand, skew }: { hand: NonNullable<Scene['table']>['hand'] & object; skew: number }) {
  useTick(true, 200)
  const now = Date.now() + skew
  const extra = now >= hand.turnEnds && hand.bankEnds > hand.turnEnds
  const from = extra ? hand.turnEnds : hand.turnFrom
  const to = extra ? hand.bankEnds : hand.turnEnds
  const part = Math.min(1, Math.max(0, (to - now) / Math.max(1, to - from)))
  return <i className="plate-left" data-extra={extra} style={{ transform: `scaleX(${part})` }} />
}
