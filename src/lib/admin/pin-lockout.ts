/**
 * Slows down guessing the administrator PIN. Kept in the settings table, so it
 * holds across server instances and restarts.
 */
import { supabase } from '@/lib/supabase/client'

const KEY = 'admin_pin_failures'
const FREE_ATTEMPTS = 5
const FIRST_LOCK_MINUTES = 15
const LONGEST_LOCK_MINUTES = 24 * 60

interface Failures {
  count: number
  lockedUntil: string | null
}

/** Minutes to wait after this many wrong PINs in a row: 15, 30, 60 ... 24 hours. */
export function lockMinutes(count: number): number {
  if (count < FREE_ATTEMPTS) return 0
  return Math.min(FIRST_LOCK_MINUTES * 2 ** (count - FREE_ATTEMPTS), LONGEST_LOCK_MINUTES)
}

async function read(): Promise<Failures> {
  const { data, error } = await supabase.from('settings').select('value').eq('key', KEY).maybeSingle()
  if (error) throw new Error(`Could not read PIN attempts: ${error.message}`)
  if (!data?.value) return { count: 0, lockedUntil: null }
  try {
    const parsed = JSON.parse(data.value)
    return { count: Number(parsed.count) || 0, lockedUntil: parsed.lockedUntil ?? null }
  } catch {
    return { count: 0, lockedUntil: null }
  }
}

async function write(value: Failures): Promise<void> {
  const { error } = await supabase
    .from('settings')
    .upsert({ key: KEY, value: JSON.stringify(value), updated_at: new Date().toISOString() }, { onConflict: 'key' })
  if (error) throw new Error(`Could not save PIN attempts: ${error.message}`)
}

/** Minutes left on the current lock, 0 when a PIN may be tried. */
export async function minutesLocked(): Promise<number> {
  const { lockedUntil } = await read()
  const left = lockedUntil ? new Date(lockedUntil).getTime() - Date.now() : 0
  return left > 0 ? Math.ceil(left / 60_000) : 0
}

export async function recordFailure(): Promise<void> {
  const count = (await read()).count + 1
  const minutes = lockMinutes(count)
  await write({ count, lockedUntil: minutes ? new Date(Date.now() + minutes * 60_000).toISOString() : null })
}

export async function clearFailures(): Promise<void> {
  await write({ count: 0, lockedUntil: null })
}
