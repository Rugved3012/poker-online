import { memo } from 'react'

const VALUES = [100000, 25000, 5000, 1000, 500, 100, 25, 5, 1]

/** The fewest real chips that make up an amount, largest first. Very large sums are capped. */
export function breakdown(amount: number, cap = 14): number[] {
  const out: number[] = []
  let left = amount
  for (const v of VALUES) {
    while (left >= v && out.length < cap) {
      out.push(v)
      left -= v
    }
  }
  return out
}

/** One chip picture out of the sheet: a column per value and a row per rotation. */
export const Chip = ({ value, turn = 0, size, style }: { value: number | 'D'; turn?: number; size: number; style?: React.CSSProperties }) => {
  const col = value === 'D' ? 9 : VALUES.length - 1 - VALUES.indexOf(value)
  return <i className="chip" style={{ width: size, height: size * 0.8625, backgroundPosition: `${(col / 9) * 100}% ${turn * 50}%`, ...style }} />
}

const PLACES: [number, number][][] = [
  [[0, 0]],
  [[-0.53, 0], [0.53, 0]],
  [[0, -0.42], [-0.55, 0.12], [0.55, 0.12]],
  [[-0.53, -0.42], [0.53, -0.42], [-0.53, 0.16], [0.53, 0.16]],
]

/** An amount as stacks of chips, centred on its spot. */
export const ChipPile = memo(function ChipPile({ amount, size, tall = 5, stacks = 3 }: { amount: number; size: number; tall?: number; stacks?: number }) {
  const list = breakdown(amount, tall * stacks)
  const cols: number[][] = []
  for (let i = 0; i < list.length; i += tall) cols.push(list.slice(i, i + tall))
  const at = PLACES[Math.max(0, cols.length - 1)]
  return (
    <span className="pile" aria-hidden="true">
      {cols.map((col, c) => {
        const [x, y] = at[c]
        return (
          <span key={c} className="pile-col" style={{ transform: `translate(${x * size}px, ${y * size}px)`, zIndex: Math.round(y * 10) + 10 }}>
            <i className="pile-shadow" style={{ width: size * 1.12, height: size * 0.86 }} />
            {col.map((v, i) => (
              <Chip key={i} value={v} size={size} turn={i === col.length - 1 ? 0 : (i * 2 + c + 1) % 3} style={{ transform: `translate(calc(-50% + ${((i * 7) % 3) - 1}px), calc(-50% - ${i * size * 0.082}px))` }} />
            ))}
          </span>
        )
      })}
    </span>
  )
})
