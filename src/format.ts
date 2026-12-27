/** 1240 becomes "1,240"; very large amounts are shortened so they fit beside a seat. */
export function chips(n: number, short = false): string {
  if (short && n >= 1_000_000) return `${trim(n / 1_000_000)}M`
  if (short && n >= 100_000) return `${trim(n / 1000)}K`
  return n.toLocaleString('en-US')
}
const trim = (x: number) => (x >= 100 ? Math.floor(x).toString() : (Math.floor(x * 10) / 10).toString())

/** The code in two halves is easier to read out loud. */
export const spaced = (code: string) => `${code.slice(0, 3)} ${code.slice(3)}`
