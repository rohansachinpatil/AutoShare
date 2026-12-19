// After booking a seat on a scheduled auto, the rider gets a two-minute
// waiting window for the remaining seats to fill. It never runs past the
// driver's published departure time.
export const WAIT_MS = 2 * 60 * 1000

export function waitingSeconds(acceptedAt, leavesAt, now) {
  const bookedAt = Number.isFinite(acceptedAt) && acceptedAt > 0 ? acceptedAt : leavesAt - WAIT_MS
  const deadline = Math.min(bookedAt + WAIT_MS, leavesAt)
  return Math.max(0, Math.ceil((deadline - now) / 1000))
}

export function clockTime(seconds) {
  const value = Math.max(0, Math.floor(seconds))
  return Math.floor(value / 60) + ':' + String(value % 60).padStart(2, '0')
}
