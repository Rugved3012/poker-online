import { BLINDS, MAX_SEATS, STACKS_IN_BB, TURN_SECS, type TableConfig } from '../../shared/config'
import { chips } from '../format'

export const Row = <T extends string | number>({ name, title, options, value, show, onPick }: { name: string; title: string; options: readonly T[]; value: T; show: (v: T) => string; onPick: (v: T) => void }) => (
  <fieldset className="opts">
    <legend>{title}</legend>
    <div>
      {options.map((o) => (
        <label key={o}>
          <input type="radio" name={name} checked={o === value} onChange={() => onPick(o)} />
          <span>{show(o)}</span>
        </label>
      ))}
    </div>
  </fieldset>
)

/** The choices that make up a table. Seats are fixed once a table is open. */
export function TableOptions({ cfg, onChange, seats, clock = true }: { cfg: TableConfig; onChange: (c: TableConfig) => void; seats: boolean; clock?: boolean }) {
  const inBB = cfg.buyIn / cfg.bb
  return (
    <>
      <Row
        name="blinds"
        title="Blinds"
        options={BLINDS.map((b) => b[1])}
        value={cfg.bb}
        show={(bb) => BLINDS.find((b) => b[1] === bb)!.map((x) => chips(x)).join(' / ')}
        onPick={(bb) => onChange({ ...cfg, sb: BLINDS.find((b) => b[1] === bb)![0], bb, buyIn: inBB * bb })}
      />
      <Row name="stack" title="Starting chips" options={STACKS_IN_BB} value={inBB} show={(n) => chips(n * cfg.bb)} onPick={(n) => onChange({ ...cfg, buyIn: n * cfg.bb })} />
      {clock && <Row name="secs" title="Seconds to act" options={TURN_SECS} value={cfg.turnSecs} show={String} onPick={(turnSecs) => onChange({ ...cfg, turnSecs })} />}
      {seats && <Row name="seats" title="Seats" options={Array.from({ length: MAX_SEATS - 1 }, (_, i) => i + 2)} value={cfg.seats} show={String} onPick={(n) => onChange({ ...cfg, seats: n })} />}
    </>
  )
}
