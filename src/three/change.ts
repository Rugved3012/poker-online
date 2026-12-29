/** The chips in play, from small to large. */
export const VALUES = [1, 5, 25, 100, 500, 1000, 5000, 25000, 100000]

/**
 * Real chips for an amount. A dealer would hand out a few large chips; players keep a mix, so large
 * chips are changed into smaller ones until the stack has a good size.
 */
export function chipsFor(amount: number, wanted: number, smallest = 1): number[] {
  const count = new Map<number, number>()
  let left = Math.max(0, Math.floor(amount))
  for (let i = VALUES.length - 1; i >= 0; i--) {
    const n = Math.floor(left / VALUES[i])
    if (n) count.set(VALUES[i], n)
    left -= n * VALUES[i]
  }
  let total = [...count.values()].reduce((a, b) => a + b, 0)
  for (let guard = 0; guard < 60 && total < wanted; guard++) {
    let best = -1
    let most = 0
    for (let i = 1; i < VALUES.length; i++) {
      const n = count.get(VALUES[i]) ?? 0
      if (!n || VALUES[i - 1] < smallest || total - 1 + VALUES[i] / VALUES[i - 1] > wanted * 1.35) continue
      // Prefer to change where there are many, and leave one or two of each on top.
      const worth = n * Math.sqrt(VALUES[i])
      if (worth > most) {
        most = worth
        best = i
      }
    }
    if (best < 0) break
    count.set(VALUES[best], count.get(VALUES[best])! - 1)
    const parts = VALUES[best] / VALUES[best - 1]
    count.set(VALUES[best - 1], (count.get(VALUES[best - 1]) ?? 0) + parts)
    total += parts - 1
  }
  const out: number[] = []
  for (let i = VALUES.length - 1; i >= 0; i--) for (let k = 0; k < (count.get(VALUES[i]) ?? 0) && out.length < 80; k++) out.push(VALUES[i])
  return out
}
