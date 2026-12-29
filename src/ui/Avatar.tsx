import type { Avatar } from '../../shared/config'
import { BODY } from '../three/cast'

export const faceName = (id: Avatar) => BODY[id]?.label ?? 'Player'

/** The portrait of a character, made by art3d/portraits.mjs from the same person who sits at the table. */
export function Face({ id, size }: { id: Avatar; size?: number }) {
  return <img className="face" src={`/3d/faces/${id in BODY ? id : 'tweed'}.webp`} alt="" draggable={false} style={size ? { width: size, height: size } : undefined} />
}
