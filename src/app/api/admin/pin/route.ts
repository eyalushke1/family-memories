import { NextRequest } from 'next/server'
import { timingSafeEqual, createHash } from 'crypto'
import { supabase } from '@/lib/supabase/client'
import { checkSupabase } from '@/lib/api/supabase-check'
import { successResponse, errorResponse } from '@/lib/api/response'
import { ADMIN_COOKIE_NAME, ADMIN_COOKIE_MAX_AGE, issueAdminKey } from '@/lib/admin/access'
import { adminState } from '@/lib/admin/gate'
import { clearFailures, minutesLocked, recordFailure } from '@/lib/admin/pin-lockout'

const PIN_RULE = /^\d{6,8}$/
// Published in this repository's history, so it can never open anything.
const RETIRED_DEFAULT_PIN = '2312'

async function getStoredPin(): Promise<string | null> {
  const { data, error } = await supabase.from('settings').select('value').eq('key', 'admin_pin').maybeSingle()
  if (error) throw new Error(`Could not read the PIN: ${error.message}`)
  const pin = data?.value
  return pin && pin !== RETIRED_DEFAULT_PIN ? pin : null
}

function samePin(a: string, b: string): boolean {
  const digest = (v: string) => createHash('sha256').update(v).digest()
  return timingSafeEqual(digest(a), digest(b))
}

/** Checks a PIN and counts wrong ones. Returns an error response, or null when it is right. */
async function refuseWrongPin(pin: unknown) {
  const locked = await minutesLocked()
  if (locked > 0) return errorResponse(`Too many wrong PINs. Try again in ${locked} minutes.`, 429)

  const stored = await getStoredPin()
  if (!stored) return errorResponse('No admin PIN is set yet. See "Admin PIN" in the README.', 503)

  if (typeof pin !== 'string' || !samePin(pin, stored)) {
    await recordFailure()
    console.warn('[Admin] Wrong PIN')
    return errorResponse('Incorrect PIN', 401)
  }
  await clearFailures()
  return null
}

/** Sign in: a correct PIN sets the administrator cookie */
export async function POST(request: NextRequest) {
  const err = checkSupabase()
  if (err) return err

  try {
    // The middleware refuses this too. Checked before the PIN, so a stranger cannot use up the attempts.
    const admin = await adminState(request)
    if (admin.state !== 'pin' && admin.state !== 'ok') return errorResponse('Confirm with your authenticator app first', 403)

    const { pin } = await request.json()
    if (!pin) return errorResponse('PIN is required', 400)

    const refused = await refuseWrongPin(pin)
    if (refused) return refused

    const key = await issueAdminKey(admin.userId)
    if (!key) {
      console.error('[Admin] No MEDIA_TOKEN_SECRET or TOKEN_ENCRYPTION_KEY set')
      return errorResponse('Admin sign-in is not configured', 503)
    }
    const response = successResponse({ valid: true })
    response.cookies.set(ADMIN_COOKIE_NAME, key, {
      httpOnly: true,
      sameSite: 'lax', // 'strict' would drop it on the way back from Google
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: ADMIN_COOKIE_MAX_AGE,
    })
    return response
  } catch (e) {
    console.error('[Admin] PIN check failed:', e)
    return errorResponse('Could not check the PIN', 500)
  }
}

/** Change the PIN. The middleware already requires the administrator cookie. */
export async function PUT(request: NextRequest) {
  const err = checkSupabase()
  if (err) return err

  try {
    const { currentPin, newPin } = await request.json()
    if (!currentPin || !newPin) return errorResponse('Current PIN and new PIN are required', 400)
    if (typeof newPin !== 'string' || !PIN_RULE.test(newPin)) return errorResponse('PIN must be 6-8 digits', 400)

    const refused = await refuseWrongPin(currentPin)
    if (refused) return refused

    const { error } = await supabase
      .from('settings')
      .upsert({ key: 'admin_pin', value: newPin, updated_at: new Date().toISOString() }, { onConflict: 'key' })
    if (error) throw new Error(error.message)
    return successResponse({ updated: true })
  } catch (e) {
    console.error('[Admin] PIN change failed:', e)
    return errorResponse('Failed to update PIN', 500)
  }
}

/** Is this browser signed in as administrator? The middleware answers 401 when the PIN is missing, 403 when the authenticator is. */
export async function GET() {
  return successResponse({ signedIn: true })
}

/** Sign out */
export async function DELETE() {
  const response = successResponse({ signedOut: true })
  response.cookies.delete(ADMIN_COOKIE_NAME)
  return response
}
