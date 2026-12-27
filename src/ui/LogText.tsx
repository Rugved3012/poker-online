import { Fragment } from 'react'
import type { LogLine } from '../../shared/protocol'
import { usePrefs } from '../prefs'
import { cardName, suitColour } from './CardFace'

const SIGN: Record<string, string> = { s: '♠', h: '♥', d: '♦', c: '♣' }

/** Writes cards in a log line with suit signs. Names are left alone, even one like "Ad". */
export function LogText({ line }: { line: LogLine }) {
  const { fourColour } = usePrefs()
  const from = line.k === 'street' ? 0 : line.k === 'act' ? line.text.indexOf(' shows ') : -1
  if (from < 0) return <>{line.text}</>
  const parts = line.text.slice(from).split(/\b([2-9TJQKA][cdhs])\b/)
  return (
    <>
      {line.text.slice(0, from)}
      {parts.map((x, i) =>
        i % 2 ? (
          <span key={i} className="log-card" style={{ color: suitColour(x[1], fourColour) }} role="img" aria-label={cardName(x)}>
            {x[0] === 'T' ? '10' : x[0]}
            {SIGN[x[1]]}
          </span>
        ) : (
          <Fragment key={i}>{x}</Fragment>
        ),
      )}
    </>
  )
}
