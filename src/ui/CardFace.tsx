import { memo, type ReactElement, type ReactNode } from 'react'
import { rankOf, type Card } from '../../shared/cards'

/** The house deck. Every face is drawn here, so there are no card pictures to load or license. */

export const SUIT_PATH: Record<string, string> = {
  s: 'M0-36C9-20 31-9 31 9c0 16-19 21-27 8 1 10 5 15 10 19h-28c5-4 9-9 10-19-8 13-27 8-27-8 0-18 22-29 31-45Z',
  h: 'M0 34C-37 8-37-14-29-24-20-34-5-30 0-15 5-30 20-34 29-24 37-14 37 8 0 34Z',
  c: 'M0-35a15 15 0 0 1 12 24A15 15 0 1 1 5 12c1 11 4 17 10 21h-30c6-4 9-10 10-21A15 15 0 1 1-12-11 15 15 0 0 1 0-35Z',
  d: 'M0-37C6-22 17-9 27 0 17 9 6 22 0 37-6 22-17 9-27 0-17-9-6-22 0-37Z',
}

const RED = '#b01e2e'
const BLACK = '#1c1a1f'
export const suitColour = (suit: string, four: boolean) =>
  suit === 'h' ? RED : suit === 'd' ? (four ? '#1c5fb8' : RED) : suit === 'c' ? (four ? '#17703f' : BLACK) : BLACK

const NAMES = ['', '', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'jack', 'queen', 'king', 'ace']
const SUIT_NAMES: Record<string, string> = { s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' }
export const cardName = (c: Card) => `${NAMES[rankOf(c)]} of ${SUIT_NAMES[c[1]]}`

const Suit = ({ s, x, y, k, flip }: { s: string; x: number; y: number; k: number; flip?: boolean }) => (
  <path d={SUIT_PATH[s]} transform={`translate(${x} ${y}) scale(${k}${flip ? ` ${-k}` : ''})`} />
)

const L = 84
const R = 166
const M = 125
const PIPS: Record<number, [number, number][]> = {
  2: [[M, 72], [M, 278]],
  3: [[M, 72], [M, 175], [M, 278]],
  4: [[L, 72], [R, 72], [L, 278], [R, 278]],
  5: [[L, 72], [R, 72], [M, 175], [L, 278], [R, 278]],
  6: [[L, 72], [R, 72], [L, 175], [R, 175], [L, 278], [R, 278]],
  7: [[L, 72], [R, 72], [M, 123], [L, 175], [R, 175], [L, 278], [R, 278]],
  8: [[L, 72], [R, 72], [M, 123], [L, 175], [R, 175], [M, 227], [L, 278], [R, 278]],
  9: [[L, 68], [R, 68], [L, 139], [R, 139], [M, 175], [L, 211], [R, 211], [L, 282], [R, 282]],
  10: [[L, 68], [R, 68], [M, 104], [L, 139], [R, 139], [L, 211], [R, 211], [M, 246], [L, 282], [R, 282]],
}

/* ---------- Court cards ---------- */

const INK = '#241a1c'
const SKIN = '#f3d9bd'
const GOLD = '#dfa73a'
const CREAM = '#fbf3e2'

interface Look {
  robe: string
  trim: string
  hair: string
}
const LOOKS: Record<string, Look> = {
  s: { robe: '#24355f', trim: '#a42334', hair: '#3a2a26' },
  c: { robe: '#24355f', trim: '#1f6b57', hair: '#7a4a26' },
  h: { robe: '#a42334', trim: '#24355f', hair: '#c98a3a' },
  d: { robe: '#a42334', trim: '#1f6b57', hair: '#5a3524' },
}

const face = (
  <>
    <path d="M102 74Q101 118 125 124 149 118 148 74Z" fill={SKIN} />
    <path d="M108 86q6-5 12 0M130 86q6-5 12 0" fill="none" strokeWidth="2.6" />
    <circle cx="114" cy="91" r="2.3" fill={INK} stroke="none" />
    <circle cx="136" cy="91" r="2.3" fill={INK} stroke="none" />
    <path d="M125 90v11l-4 1" fill="none" strokeWidth="1.8" />
  </>
)

/** Shoulders and chest, shared by all three, with a panel that tells them apart. */
const body = (l: Look, panel: ReactNode) => (
  <>
    <path d="M44 178V158Q50 134 92 126L125 138 158 126Q200 134 206 158V178Z" fill={l.robe} />
    <path d="M44 178V166L78 178ZM206 178V166L172 178Z" fill={l.trim} />
    <path d="M58 142 84 178M192 142 166 178M71 136 100 178M179 136 150 178" stroke={GOLD} strokeWidth="3" fill="none" />
    {panel}
  </>
)

function King({ l }: { l: Look }) {
  return (
    <>
      {/* sword behind the shoulder */}
      <path d="M181 32 188 44V138H174V44Z" fill={CREAM} />
      <path d="M181 46V134" strokeWidth="1.6" />
      <path d="M162 138H200V146H162Z" fill={GOLD} />
      <path d="M177 146H185V178H177Z" fill={l.trim} />
      {body(
        l,
        <>
          <path d="M106 126H144V178H106Z" fill={GOLD} />
          <path d="M125 140 135 153 125 166 115 153ZM125 166 135 179H115Z" fill={l.trim} strokeWidth="1.6" />
        </>,
      )}
      {/* long hair, then beard over the collar */}
      <path d="M97 66Q88 96 94 124L108 130 142 130 156 124Q162 96 153 66Z" fill={l.hair} />
      {face}
      <path d="M101 97Q99 140 125 158 151 140 149 97 141 104 136 107H114Q109 104 101 97Z" fill={l.hair} />
      <path d="M112 109Q119 103 125 108 131 103 138 109 131 115 125 112 119 115 112 109Z" fill={CREAM} strokeWidth="1.6" />
      <path d="M116 126 119 142M125 128V148M134 126 131 142" stroke={CREAM} strokeWidth="1.8" fill="none" />
      {/* crown */}
      <path d="M96 72 88 34 107 50 125 24 143 50 162 34 154 72Z" fill={GOLD} />
      <path d="M96 72Q125 62 154 72V80Q125 70 96 80Z" fill={l.trim} />
      <circle cx="88" cy="33" r="4.5" fill={CREAM} />
      <circle cx="125" cy="23" r="5" fill={CREAM} />
      <circle cx="162" cy="33" r="4.5" fill={CREAM} />
      <path d="M125 44 130 52 125 60 120 52Z" fill={l.robe} strokeWidth="1.6" />
    </>
  )
}

function Queen({ l }: { l: Look }) {
  return (
    <>
      {/* rose held up at the left */}
      <path d="M66 178Q74 140 68 92" fill="none" stroke="#1f6b57" strokeWidth="5" />
      <path d="M70 120Q54 116 50 104 66 104 70 120ZM71 136Q86 130 90 118 74 120 71 136Z" fill="#1f6b57" strokeWidth="1.6" />
      <circle cx="68" cy="78" r="17" fill={l.trim === '#a42334' ? '#a42334' : '#c23a4a'} />
      <path d="M58 76Q68 62 78 76 72 88 64 84 60 78 68 76" fill="none" stroke={CREAM} strokeWidth="2.4" />
      {body(
        l,
        <>
          <path d="M100 126 125 176 150 126Z" fill={CREAM} />
          <path d="M104 130 125 174 146 130" fill="none" stroke={l.trim} strokeWidth="4" />
        </>,
      )}
      {/* hair falls over both shoulders */}
      <path d="M125 48Q88 46 90 90 92 118 80 140 98 150 108 134L108 84H142L142 134Q152 150 170 140 158 118 160 90 162 46 125 48Z" fill={l.hair} />
      <path d="M96 84Q97 116 90 138M154 84Q153 116 160 138" fill="none" stroke={GOLD} strokeWidth="2" />
      <path d="M115 114H135V130Q125 138 115 130Z" fill={SKIN} strokeWidth="1.6" />
      {face}
      <path d="M118 108Q125 104 132 108 125 115 118 108Z" fill="#a42334" strokeWidth="1.4" />
      <path d="M108 130Q125 142 142 130" fill="none" stroke={GOLD} strokeWidth="4" />
      <circle cx="125" cy="138" r="4.5" fill={l.trim} strokeWidth="1.6" />
      {/* crown */}
      <path d="M98 64Q95 44 104 36 108 46 114 46 118 32 125 28 132 32 136 46 142 46 146 36 155 44 152 64 125 54 98 64Z" fill={GOLD} />
      <path d="M98 64Q125 52 152 64V71Q125 60 98 71Z" fill={CREAM} />
      <circle cx="104" cy="35" r="4" fill={CREAM} />
      <circle cx="125" cy="26" r="5" fill={l.trim} />
      <circle cx="146" cy="35" r="4" fill={CREAM} />
    </>
  )
}

function Jack({ l }: { l: Look }) {
  return (
    <>
      {/* halberd */}
      <path d="M64 40H71V178H64Z" fill="#8a5a34" />
      <path d="M67 26 75 48H59ZM71 54Q92 50 92 76 82 72 71 80ZM64 58 50 66 64 76Z" fill={CREAM} />
      {body(
        l,
        <>
          <path d="M100 126H150V178H100Z" fill={l.trim} />
          <path d="M112 128V178M125 134V178M138 128V178" stroke={GOLD} strokeWidth="4.5" fill="none" />
          <path d="M96 124Q125 146 154 124L150 136Q125 156 100 136Z" fill={CREAM} />
        </>,
      )}
      {/* bobbed hair */}
      <path d="M96 62Q86 92 92 116 102 124 110 116V84H140V116Q148 124 158 116 164 92 154 62Z" fill={l.hair} />
      <path d="M99 84V112M151 84V112" stroke={GOLD} strokeWidth="2" fill="none" />
      {face}
      <path d="M118 109Q125 113 132 109" fill="none" strokeWidth="2.4" />
      {/* cap and feather */}
      <path d="M90 74Q88 44 126 42 166 42 160 74 125 60 90 74Z" fill={l.robe} />
      <path d="M90 74Q125 58 160 74V82Q125 67 90 82Z" fill={GOLD} />
      <path d="M150 58Q168 20 198 34 190 62 156 66Z" fill={CREAM} />
      <path d="M156 60Q172 42 192 38M168 48 170 58M178 42 181 52" fill="none" strokeWidth="1.6" />
      <circle cx="152" cy="62" r="6" fill={l.trim} />
    </>
  )
}

const court = (rank: number, s: string): ReactElement => {
  const l = LOOKS[s]
  const Half = rank === 13 ? King : rank === 12 ? Queen : Jack
  const half = (
    <g clipPath="url(#cf-half)" stroke={INK} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round">
      <Half l={l} />
    </g>
  )
  return (
    <g transform="translate(125 175) scale(.9 1) translate(-125 -175)">
      <rect x="46" y="24" width="158" height="302" rx="8" fill="#f1e4c8" />
      {half}
      <g transform="rotate(180 125 175)">{half}</g>
      <path d="M46 175H204" stroke={GOLD} strokeWidth="5" />
      <path d="M46 175H204" stroke={INK} strokeWidth="1.2" />
      <rect x="46" y="24" width="158" height="302" rx="8" fill="none" stroke={INK} strokeWidth="2.4" />
    </g>
  )
}

/** Shared shapes the faces refer to. Placed once per page. */
export const CardDefs = () => (
  <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
    <defs>
      <clipPath id="cf-half">
        <rect x="47" y="25" width="156" height="150" />
      </clipPath>
    </defs>
  </svg>
)

const Rank = ({ r, x, y, size }: { r: string; x: number; y: number; size: number }) =>
  r === 'T' ? (
    <text x={x} y={y} fontSize={size} textLength={size * 0.98} lengthAdjust="spacingAndGlyphs">
      10
    </text>
  ) : (
    <text x={x} y={y} fontSize={size}>
      {r}
    </text>
  )

/**
 * `full` is a proper card with pips and court figures. `plain` has a very large corner and one large
 * suit, and is used wherever a card is too small on screen for the full design to be read.
 */
export const CardFace = memo(function CardFace({ card, plain, four }: { card: Card; plain?: boolean; four?: boolean }) {
  const r = card[0]
  const s = card[1]
  const n = rankOf(card)
  const ink = suitColour(s, !!four)
  if (plain) {
    return (
      <svg className="cf" viewBox="0 0 250 350" aria-hidden="true">
        <g fill={ink}>
          <g className="cf-rank" textAnchor="middle">
            <Rank r={r} x={r === 'T' ? 96 : 92} y={150} size={r === 'T' ? 150 : 180} />
          </g>
          <Suit s={s} x={158} y={250} k={2.25} />
        </g>
      </svg>
    )
  }
  const corner = (
    <g>
      <g className="cf-rank" textAnchor="middle">
        <Rank r={r} x={28} y={50} size={r === 'T' ? 40 : 46} />
      </g>
      <Suit s={s} x={28} y={76} k={0.5} />
    </g>
  )
  return (
    <svg className="cf" viewBox="0 0 250 350" aria-hidden="true">
      {n > 10 && n < 14 ? (
        court(n, s)
      ) : (
        <g fill={ink}>
          {n === 14 ? <Suit s={s} x={125} y={175} k={s === 's' ? 2.7 : 2} /> : PIPS[n].map(([x, y], i) => <Suit key={i} s={s} x={x} y={y} k={0.78} flip={y > 176} />)}
          {n === 14 && s === 's' && <path d="M125 128 141 175 125 222 109 175Z" fill="none" stroke="#f1e4c8" strokeWidth="3" />}
        </g>
      )}
      <g fill={ink}>
        {corner}
        <g transform="rotate(180 125 175)">{corner}</g>
      </g>
    </svg>
  )
})
