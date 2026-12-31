/**
 * Who may administer: someone signed in through Trust Coat, whose sign-in there
 * passed the authenticator app, and who then entered the PIN. A password or a
 * Google account alone is never enough, whatever VIEWER_GATE says.
 */
import type { NextRequest } from 'next/server'
import { ADMIN_COOKIE_NAME, verifyAdminKey } from './access'
import { SESSION_COOKIE, VERIFIED_COOKIE, checkSession, verifyAuthenticatorKey, type SessionResult } from '@/lib/portal/session'

export type AdminState =
  | { state: 'ok'; userId: string }
  | { state: 'pin'; userId: string } // everything but the PIN
  | { state: 'authenticator' }
  | { state: 'unavailable' }

export async function adminState(request: NextRequest, known?: SessionResult): Promise<AdminState> {
  const cookie = (name: string) => request.cookies.get(name)?.value
  let userId: string

  if (process.env.NODE_ENV !== 'production') {
    userId = 'local-development' // there is no Trust Coat on a developer's machine
  } else {
    const session = known ?? (await checkSession(cookie(SESSION_COOKIE)))
    if (session.state === 'unavailable') return { state: 'unavailable' }
    if (session.state === 'none') return { state: 'authenticator' }
    userId = session.userId
    if (!(await verifyAuthenticatorKey(cookie(VERIFIED_COOKIE), userId))) return { state: 'authenticator' }
  }

  return { state: (await verifyAdminKey(cookie(ADMIN_COOKIE_NAME), userId)) ? 'ok' : 'pin', userId }
}
