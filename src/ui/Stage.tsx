import { CrownSimpleIcon, PlusIcon, RobotIcon, WifiSlashIcon } from '@phosphor-icons/react'
import { useMemo } from 'react'
import { APP_NAME } from '../../shared/config'
import type { Said } from '../../shared/hand'
import { odds } from '../../shared/odds'
import type { SeatView } from '../../shared/protocol'
import { describeHolding } from '../../shared/rank'
import { chips } from '../format'
import { usePrefs } from '../prefs'
import type { Scene } from '../scene'
import { Face } from './Avatar'
import { breakdown, Chip, ChipPile } from './Chips'
import { useSize, useTick } from './hooks'
import { layoutFor, type Layout, type Mode, type Pt } from './layout'
import { PlayingCard } from './PlayingCard'

const SAID: Record<Said, string> = {
  sb: 'Small blind',
  bb: 'Big blind',
  post: 'Paid in',
  fold: 'Fold',
  check: 'Check',
  call: 'Call',
  bet: 'Bet',
  raise: 'Raise',
  allin: 'All in',
}

/** Widths of the full-size pictures made by art/build.sh. */
const PIC_WIDTH = { long: 1800, wide: 2000, snug: 1240, mid: 1240, tall: 1240 }

const at = (p: Pt, extra?: React.CSSProperties): React.CSSProperties => ({ transform: `translate(${p.x}px, ${p.y}px)`, ...extra })

export function Stage({ scene, mode, skew, onSeat }: { scene: Scene; mode: Mode; skew: number; onSeat: (seat: number) => void }) {
  const [ref, { w, h }] = useSize<HTMLDivElement>()
  const { felt } = usePrefs()
  const t = scene.table!
  const n = t.cfg.seats
  const me = scene.you?.seat ?? null
  const L = useMemo(() => (w && h ? layoutFor(w, h, mode, n, me !== null) : null), [w, h, mode, n, me])
  const place = (seat: number) => (seat - (me ?? 0) + n) % n
  const hand = t.hand

  const shown = t.seats.filter((s): s is SeatView => !!s && s.inHand && !s.folded && !!s.cards)
  const chances = useMemo(() => {
    if (hand?.status !== 'runout' || shown.length < 2 || scene.seen === 5) return null
    const o = odds(shown.map((s) => s.cards!), hand.board.slice(0, scene.seen))
    return new Map(shown.map((s, i) => [s.seat, Math.round(o[i] * 100)]))
    // Worked out again only when a card is turned, not on every redraw.
  }, [hand?.no, hand?.status, scene.seen, shown.length])

  const lit = hand && hand.toAct !== null ? hand.toAct : hand?.status === 'done' && scene.focus ? scene.focus.winners[0].seat : null
  const best = hand?.status === 'done' || scene.payouts.length ? (scene.focus?.best ?? null) : null

  return (
    <div className="stage" ref={ref}>
      {L && (
        <>
          <img
            className="table-pic"
            src={`/art/${L.shape}-${felt}.webp`}
            srcSet={`/art/${L.shape}-${felt}-s.webp ${PIC_WIDTH[L.shape] / 2}w, /art/${L.shape}-${felt}.webp ${PIC_WIDTH[L.shape]}w`}
            sizes={`${Math.round(L.img.w)}px`}
            alt=""
            draggable={false}
            style={{ left: L.img.x, top: L.img.y, width: L.img.w, height: L.img.h }}
          />
          <div className="lamp" data-on={lit !== null} style={lampStyle(L, lit === null ? null : L.seats[place(lit)].pod)} />
          <div className="felt-name" style={at({ x: L.board.x, y: L.board.y + L.board.h / 2 + (L.mode === 'portrait' ? L.board.h * 0.5 : L.board.h * 0.3) }, { fontSize: L.board.cardW * 0.3 })} data-hide={!!hand || L.mode === 'side'}>
            {APP_NAME}
          </div>

          <Board scene={scene} L={L} best={best} />
          <Pots scene={scene} L={L} />

          {hand && (
            <div className="dealer" style={at(L.seats[place(hand.button)].button)} title="Dealer button">
              <Chip value="D" size={L.chip * 1.12} style={{ transform: 'translate(-50%,-50%)' }} />
            </div>
          )}

          {t.seats.map((s, seat) => {
            const i = place(seat)
            const spot = L.seats[i]
            if (!s)
              return (
                <EmptySeat key={`e${seat}`} L={L} at={spot.pod} hero={i === 0 && me !== null} canSit={me === null && !t.locked} busy={!!hand && me !== null} onClick={() => onSeat(seat)} />
              )
            return (
              <Seat
                key={s.pid}
                s={s}
                L={L}
                i={i}
                scene={scene}
                skew={skew}
                chance={chances?.get(seat)}
                best={best}
                order={scene.dealing ? scene.dealing.indexOf(seat) : -1}
                dealt={scene.dealing?.length ?? 0}
              />
            )
          })}

          {t.seats.map((s, seat) => {
            if (!s || s.bet <= 0) return null
            const spot = L.seats[place(seat)]
            const to = scene.gathering ? L.pot : spot.bet
            return (
              <div key={`b${s.pid}`} className="bet" data-gather={scene.gathering} style={{ ...at(to), '--from-x': `${spot.pod.x - spot.bet.x}px`, '--from-y': `${spot.pod.y - spot.bet.y}px` }}>
                <div className="bet-in">
                  <ChipPile key={s.bet} amount={s.bet} size={L.chip} tall={L.mode === 'desk' ? 6 : 5} stacks={2} />
                  <b className="amount" style={{ top: L.chip * 0.62 }}>
                    {chips(s.bet, true)}
                  </b>
                </div>
              </div>
            )
          })}

          {scene.payouts.map((p) => {
            const spot = L.seats[place(p.seat)]
            const from = p.from === 'pot' ? L.pot : spot.bet
            return (
              <div key={p.id} className="payout" style={{ ...at(spot.pod), '--from-x': `${from.x - spot.pod.x}px`, '--from-y': `${from.y - spot.pod.y}px` }}>
                <ChipPile amount={p.amount} size={L.chip} stacks={3} />
              </div>
            )
          })}

          {mode !== 'side' && <Caption scene={scene} style={at({ x: L.board.x, y: L.board.y + L.board.h / 2 + 12 }, { '--room': `${L.board.w + 8}px` })} />}
        </>
      )}
    </div>
  )
}

/** A pool of lamplight that moves to whoever everyone is waiting for. */
function lampStyle(L: Layout, to: Pt | null): React.CSSProperties {
  const size = Math.max(L.img.w, L.img.h) * 0.9
  const x = to ? L.centre.x + (to.x - L.centre.x) * 0.72 : L.centre.x
  const y = to ? L.centre.y + (to.y - L.centre.y) * 0.72 : L.centre.y
  return { width: size, height: size, transform: `translate(${x - size / 2}px, ${y - size / 2}px)` }
}

function Board({ scene, L, best }: { scene: Scene; L: Layout; best: string[] | null }) {
  const board = scene.table!.hand?.board ?? []
  const { cardW, gap, w } = L.board
  return (
    <div className="board" style={at({ x: L.board.x - w / 2, y: L.board.y - (cardW * 1.4) / 2 })} aria-label="Shared cards">
      {[0, 1, 2, 3, 4].map((i) => {
        const c = board[i]
        const x = i * (cardW + gap)
        return c ? (
          <span key={`${scene.table!.hand!.no}-${i}`} className="board-card" style={{ left: x, '--wait': `${i < 3 ? i * 150 : 0}ms`, '--dx': `${w / 2 - x - cardW / 2}px`, '--dy': `${-cardW * 1.6}px` }}>
            <PlayingCard card={c} w={cardW} className={`flip-in ${best ? (best.includes(c) ? 'win' : 'dim') : ''}`} />
          </span>
        ) : (
          <span key={`s${i}`} className="board-slot" data-hide={!scene.table!.hand} style={{ left: x, width: cardW, height: cardW * 1.4, borderRadius: cardW * 0.08 }} />
        )
      })}
    </div>
  )
}

const potStacks = (n: number) => Math.min(2, Math.ceil(breakdown(n, 10).length / 5))

function Pots({ scene, L }: { scene: Scene; L: Layout }) {
  const hand = scene.table!.hand
  const pots = (hand?.pots ?? []).filter((p) => p.amount > 0)
  if (!hand || (!pots.length && hand.total <= 0)) return null
  const gathered = pots.reduce((n, p) => n + p.amount, 0)
  return (
    <div className="pots" style={at(L.pot)}>
      {pots.map((p, i) => (
        <span key={i} className="pot">
          <span className="pot-chips" style={{ width: L.chip * (pots.length > 1 ? 1 : potStacks(p.amount)) * 1.06, height: L.chip * 0.95 }}>
            <ChipPile amount={p.amount} size={L.chip} tall={5} stacks={pots.length > 1 ? 1 : 2} />
          </span>
          <b className="amount">
            {pots.length > 1 && <small>{i === 0 ? 'Main' : pots.length === 2 ? 'Side' : `Side ${i}`}</small>}
            {chips(p.amount, true)}
          </b>
        </span>
      ))}
      {hand.total > gathered && (
        <span className="pot-all" data-alone={!pots.length} style={{ marginBottom: L.chip * 0.95 + 5 }}>
          Pot {chips(hand.total, true)}
        </span>
      )}
    </div>
  )
}

function EmptySeat({ L, at: p, hero, canSit, busy, onClick }: { L: Layout; at: Pt; hero: boolean; canSit: boolean; busy: boolean; onClick: () => void }) {
  if (hero) return null
  const d = L.pod.avatar * 1.02
  return (
    <div className="seat-spot" style={at(p)}>
      <button className="empty" data-quiet={busy} style={{ width: d, height: d }} onClick={onClick} aria-label={canSit ? 'Sit here' : 'Free seat: invite a friend'}>
        {canSit ? <span>Sit</span> : <PlusIcon size={d * 0.36} weight="bold" />}
      </button>
    </div>
  )
}

interface SeatProps {
  s: SeatView
  L: Layout
  i: number
  scene: Scene
  skew: number
  chance?: number
  best: string[] | null
  /** Place in the deal while cards are being dealt, otherwise -1. */
  order: number
  dealt: number
}

function Seat({ s, L, i, scene, skew, chance, best, order, dealt }: SeatProps) {
  const t = scene.table!
  const hand = t.hand
  const spot = L.seats[i]
  const hero = scene.you?.pid === s.pid
  const acting = hand?.toAct === s.seat && hand.status === 'betting'
  const won = hand?.status === 'done' || scene.payouts.length ? hand?.awards.filter((a) => a.winners.some((x) => x.seat === s.seat)) : []
  const wonNow = !!won?.length
  const mine = hero ? scene.you?.cards : null
  const cards = s.cards ?? mine ?? null
  const hasCards = s.inHand && scene.dealt && (hero ? !!mine : true)
  const gone = s.folded || s.mucked
  const { w: pw, h: ph, avatar } = L.pod
  const cardW = hero ? L.hero.cardW : s.cards ? L.pod.cardW * 1.16 : L.pod.cardW
  const talk = scene.talk[s.pid]
  const quiet = s.out || s.waiting || (hand !== null && !s.inHand)

  const tag = wonNow ? null : s.said && hand ? SAID[s.said] : null
  const line = s.out ? 'Sitting out' : s.waiting ? 'Waiting' : s.stack === 0 && s.allIn && hand && hand.status !== 'done' ? 'All in' : chips(s.stack, true)
  const turned = hand?.board.slice(0, scene.seen) ?? []
  const strength = hero && mine && !s.folded && hand ? describeHolding(mine, turned) : null
  const showName = s.cards && turned.length >= 3 ? describeHolding(s.cards, turned) : null

  // Hole cards fly out from the middle of the table, one round at a time.
  const from = { x: L.centre.x - spot.pod.x, y: L.centre.y - spot.pod.y }

  return (
    <div className={`seat-spot ${hero ? 'is-hero' : ''}`} data-acting={acting} data-gone={gone && !wonNow} data-quiet={quiet} data-won={wonNow} style={at(spot.pod, { '--pod-w': `${pw}px` })}>
      {hasCards && (
        <div
          className="hole"
          data-open={!!s.cards}
          data-hero={hero}
          data-fold={gone && !(hero && s.mucked)}
          style={{
            '--to-x': `${from.x}px`,
            '--to-y': `${from.y}px`,
            transform: hero ? `translate(0, ${L.hero.y - spot.pod.y}px)` : `translate(${avatar * 0.18}px, ${s.cards ? -ph * 0.42 - cardW * 0.7 : -ph * 0.62}px)`,
          }}
        >
          {[0, 1].map((k) => (
            <span
              key={k}
              className={order >= 0 ? 'deal-in' : ''}
              style={
                {
                  '--wait': order >= 0 ? `${(k * dealt + order) * 85}ms` : '0ms',
                  '--from-x': `${from.x}px`,
                  '--from-y': `${from.y}px`,
                  '--lean': `${hero ? (k ? 5 : -5) : k ? 7 : -7}deg`,
                  '--shift': `${(k ? 1 : -1) * cardW * (hero ? 0.44 : s.cards ? 0.43 : 0.34)}px`,
                } as React.CSSProperties
              }
            >
              <PlayingCard card={cards?.[k]} w={cardW} label={hero || !!s.cards} className={`${hero && order >= 0 ? 'flip-in' : ''} ${best && cards && wonNow ? (best.includes(cards[k]) ? 'win' : 'dim') : ''}`} />
            </span>
          ))}
        </div>
      )}
      <div className="pod" style={{ width: pw, height: ph, borderRadius: ph / 2 }}>
        <span className="pod-face" style={{ width: avatar, height: avatar }}>
          <Face id={s.avatar} size={avatar} />
          {acting && hand && hand.turnEnds > 0 && <Ring key={hand.turn} size={avatar} hand={hand} skew={skew} />}
          {(s.host || s.bot) && (
            <i className="badge" title={s.host ? 'Host' : 'Computer player'}>
              {s.host ? <CrownSimpleIcon size={avatar * 0.27} weight="fill" aria-label="Host" /> : <RobotIcon size={avatar * 0.29} weight="fill" aria-label="Computer player" />}
            </i>
          )}
          {!s.online && (
            <i className="off" title="Connection lost">
              <WifiSlashIcon size={avatar * 0.42} weight="bold" />
            </i>
          )}
        </span>
        <span className="pod-text">
          <span className="pod-name">
            <span>{hero ? 'You' : s.name}</span>
          </span>
          {chance === undefined ? (
            <span className="pod-stack" data-word={/[a-z]/.test(line)}>
              {line}
            </span>
          ) : (
            <span className="pod-stack chance" title="Chance of winning">
              {chance}%
            </span>
          )}
        </span>
      </div>

      {tag && (
        <span key={`${hand?.no}-${hand?.street}-${s.said}-${s.bet}`} className="said" data-kind={s.said}>
          {tag}
        </span>
      )}
      {!hero && showName && !gone && <span className="made">{showName}</span>}
      {hero && strength && <span className="made mine">{strength}</span>}
      {talk && (
        <span key={talk.id} className="talk" data-low={spot.pod.y < L.h * 0.24}>
          {talk.text}
        </span>
      )}
    </div>
  )
}

/** Time left, drawn as a ring that empties. The extra time follows in red with the seconds shown. */
function Ring({ size, hand, skew }: { size: number; hand: NonNullable<Scene['table']>['hand'] & object; skew: number }) {
  const now = Date.now() + skew
  const extra = now >= hand.turnEnds && hand.bankEnds > hand.turnEnds
  useTick(true)
  const from = extra ? hand.turnEnds : hand.turnFrom
  const to = extra ? hand.bankEnds : hand.turnEnds
  const left = Math.max(0, Math.ceil((to - now) / 1000))
  const part = Math.min(1, Math.max(0, (to - now) / Math.max(1, to - from)))
  const r = 47
  return (
    <>
      <svg className="ring" data-extra={extra} viewBox="0 0 100 100" style={{ width: size * 1.16, height: size * 1.16 }} aria-hidden="true">
        <circle cx="50" cy="50" r={r} />
        <circle cx="50" cy="50" r={r} pathLength={1} strokeDasharray={`${part} 1`} className="ring-left" />
      </svg>
      {(extra || left <= 8) && <b className="ring-secs">{left}</b>}
    </>
  )
}

/** One line across the table that says who won and with what. */
export function Caption({ scene, style }: { scene: Scene; style?: React.CSSProperties }) {
  const t = scene.table!
  const f = scene.focus
  if (!f || !t.hand) return null
  if (t.hand.status !== 'done' && !scene.payouts.length) return null
  const who = f.winners.map((w) => (w.seat === scene.you?.seat ? 'You' : (t.seats[w.seat]?.name ?? 'Player')))
  const you = who[0] === 'You'
  const names = who.length === 1 ? who[0] : who.length === 2 ? `${who[0]} and ${who[1].replace('You', 'you')}` : `${who.length} players`
  const what = f.pots < 2 ? '' : f.pot === 0 ? ' the main pot of' : ' a side pot of'
  const verb = who.length > 1 ? 'split' : you ? 'win' : 'wins'
  return (
    <div key={`${t.hand.no}-${f.pot}`} className="caption" style={style}>
      <strong>
        {names} {verb}
        {what} {chips(f.amount)}
      </strong>
      {f.hand && <span>{f.hand}</span>}
    </div>
  )
}
