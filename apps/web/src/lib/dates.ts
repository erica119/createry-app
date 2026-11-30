// Week dates are stored as plain calendar days ("YYYY-MM-DD"), and a week starts on Sunday.
// Build them from the user's local calendar, never from toISOString(): that converts to UTC,
// which turns Sunday evening in the Americas into Monday and points at the wrong week.

/** The local calendar day of `date`, as YYYY-MM-DD. */
export function toLocalDateKey(date: Date): string {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-')
}

/** The Sunday that starts the local week containing `from`, as YYYY-MM-DD. */
export function getLocalWeekStartKey(from: Date = new Date()): string {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate())
  d.setDate(d.getDate() - d.getDay())
  return toLocalDateKey(d)
}

/** Adds whole days to a YYYY-MM-DD key. Pure calendar math, unaffected by time zones or daylight saving. */
export function addDaysToKey(key: string, days: number): string {
  const [y, m, d] = key.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d + days))
  return date.toISOString().slice(0, 10)
}
