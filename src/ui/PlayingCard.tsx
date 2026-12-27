import type { Card } from '../../shared/cards'
import { usePrefs } from '../prefs'
import { cardName, CardFace } from './CardFace'

interface Props {
  /** Leave out for a card that is face down. */
  card?: Card | null
  w: number
  className?: string
  style?: React.CSSProperties
  /** Below this width the simpler, larger design is used. */
  plainBelow?: number
  label?: boolean
}

/** A card with a front and a back. Turning over is a CSS flip, so it can start and stop anywhere. */
export function PlayingCard({ card, w, className = '', style, plainBelow = 74, label = true }: Props) {
  const { fourColour } = usePrefs()
  return (
    <span
      className={`card ${card ? 'up' : 'down'} ${className}`}
      style={{ width: w, height: w * 1.4, borderRadius: w * 0.08, ...style }}
      role={label ? 'img' : undefined}
      aria-label={label ? (card ? cardName(card) : 'Face-down card') : undefined}
      aria-hidden={label ? undefined : true}
    >
      <span className="card-turn">
        <span className="card-front">{card && <CardFace card={card} plain={w < plainBelow} four={fourColour} />}</span>
        <span className="card-back" />
      </span>
    </span>
  )
}
