/**
 * Viewer sign-in through Trust Coat.
 *
 * Trust Coat checks the person (account, access, second step) and sends them
 * to /auth/portal with a one-time ticket. This app then keeps its own signed,
 * httpOnly cookie, because a cookie of trust-coat.vercel.app never reaches a
 * *.run.app address.
 *
 * The cookie says who the person is and when access was last checked. After
 * RECHECK_SECONDS the middleware asks the database again, so removing someone
 * in Trust Coat takes effect here within minutes.
 */
import { sign, verify } from '@/lib/media/access'

export const APP_SLUG = 'familymemories'
export const SESSION_COOKIE = 'fm-session'
export const SESSION_SECONDS = 30 * 24 * 60 * 60 // long, so a TV signs in rarely
const RECHECK_SECONDS = 5 * 60
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type GateMode = 'off' | 'log' | 'on'

/** off: as before. log: only write who would be refused. on: refuse. */
export function gateMode(): GateMode {
  const value = process.env.VIEWER_GATE ?? 'off'
  if (value === 'off' || value === 'log' || value === 'on') return value
  console.error('[Gate] VIEWER_GATE must be off, log or on; treating it as on')
  return 'on'
}

const portalUrl = () => (process.env.PORTAL_URL ?? 'https://trust-coat.vercel.app').replace(/\/+$/, '')

/** Opens this app through Trust Coat: sign in, ask for access, or straight in. */
export const portalAppUrl = () => `${portalUrl()}/apps/${APP_SLUG}`

/** The same, starting with Google at once. Someone already signed in goes straight on. */
export const portalGoogleUrl = () =>
  `${portalUrl()}/auth/login?returnTo=${encodeURIComponent(`/apps/${APP_SLUG}`)}&with=google`

const now = () => Math.floor(Date.now() / 1000)

/**
 * Proof that this person's Trust Coat sign-in passed the authenticator app.
 * Needed for the admin PIN (lib/admin/gate.ts), never for watching.
 */
export const VERIFIED_COOKIE = 'fm-verified'
export const VERIFIED_SECONDS = 12 * 60 * 60
export const issueAuthenticatorKey = (userId: string) => sign(`authenticator:v1:${userId}`, VERIFIED_SECONDS)
export const verifyAuthenticatorKey = (value: string | undefined, userId: string) =>
  verify(`authenticator:v1:${userId}`, value)

/** Asks for the authenticator in Trust Coat, then opens the admin area. */
export const portalAdminUrl = () => `${portalAppUrl()}?admin=1`

/** Cookie value: <person>.<last check>.<expiry>.<signature> */
export async function issueSession(userId: string, ttlSeconds = SESSION_SECONDS): Promise<string | null> {
  const checked = now()
  const signed = await sign(`session:v1:${userId}:${checked}`, ttlSeconds)
  return signed && `${userId}.${checked}.${signed}`
}

export type SessionResult =
  | { state: 'ok'; userId: string; renewed?: { value: string; maxAge: number } }
  | { state: 'none' }
  | { state: 'unavailable' }

export async function checkSession(cookie: string | undefined): Promise<SessionResult> {
  const [userId, checked, exp, sig] = (cookie ?? '').split('.')
  if (!sig || !UUID_RE.test(userId)) return { state: 'none' }
  if (!(await verify(`session:v1:${userId}:${checked}`, `${exp}.${sig}`))) return { state: 'none' }
  if (now() - Number(checked) < RECHECK_SECONDS) return { state: 'ok', userId }

  const allowed = await hasAccess(userId)
  if (allowed === null) return { state: 'unavailable' }
  if (!allowed) return { state: 'none' }

  // Same end date as before: a renewal never makes the sign-in longer.
  const maxAge = Number(exp) - now()
  const value = await issueSession(userId, maxAge)
  return value ? { state: 'ok', userId, renewed: { value, maxAge } } : { state: 'none' }
}

/** Trust Coat's own rule: active account, app switched on, unexpired access. Null: no answer. */
async function hasAccess(userId: string): Promise<boolean | null> {
  try {
    const key = process.env.SUPABASE_KEY ?? ''
    const response = await fetch(`${process.env.SUPABASE_URL}/rest/v1/rpc/user_has_app_access`, {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        'Content-Profile': 'src',
      },
      body: JSON.stringify({ p_user_id: userId, p_app_slug: APP_SLUG }),
      signal: AbortSignal.timeout(5000),
    })
    if (!response.ok) throw new Error(`status ${response.status}`)
    return (await response.json()) === true
  } catch (err) {
    console.error('[Gate] Access check failed:', err instanceof Error ? err.message : err)
    return null
  }
}

/** What anyone may open without signing in. Each of these has its own check. */
export function isPublic(method: string, path: string): boolean {
  const read = method === 'GET' || method === 'HEAD'
  if (path === '/auth/portal') return true // checks the ticket
  if (path === '/signin') return read
  if (path.startsWith('/api/cron/')) return true // checks CRON_SECRET
  if (path === '/api/health') return read
  // A share link: the page, and the data behind that one link
  if (/^\/share\/[^/]+$/.test(path)) return read
  if (/^\/api\/shares\/[^/]+$/.test(path)) return read
  return false
}

/** Media a share visitor may load, only with a `?t=` token for that exact file. */
export function acceptsMediaToken(method: string, path: string): boolean {
  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') return false
  return /^\/api\/(media\/(files|signed-url)|cast\/media)\//.test(path)
}
