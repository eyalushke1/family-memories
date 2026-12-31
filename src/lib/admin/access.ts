/**
 * Administrator access, decided on the server.
 *
 * A correct PIN (POST /api/admin/pin) sets a signed, httpOnly cookie. The
 * middleware refuses every administrator endpoint without that cookie.
 * Uses Web Crypto because the middleware runs on the Edge runtime.
 */
import { sign, verify } from '@/lib/media/access'

export const ADMIN_COOKIE_NAME = 'fm-admin'
export const ADMIN_COOKIE_MAX_AGE = 12 * 60 * 60 // 12h

// Bound to the person: the PIN one person entered does not serve the next one on this browser.
const payload = (userId: string) => `admin:v2:${userId}`

/** Mint the cookie value. Null when no signing secret is configured. */
export function issueAdminKey(userId: string): Promise<string | null> {
  return sign(payload(userId), ADMIN_COOKIE_MAX_AGE)
}

export function verifyAdminKey(value: string | undefined, userId: string): Promise<boolean> {
  return verify(payload(userId), value)
}

const READ = new Set(['GET', 'HEAD', 'OPTIONS'])

/** The address as the router will see it: /api/%61dmin is /api/admin. Null when malformed. */
export function routerPath(pathname: string): string | null {
  try {
    return decodeURIComponent(pathname).replace(/\/{2,}/g, '/').replace(/\/+$/, '')
  } catch {
    return null
  }
}

/**
 * Which API calls are for the administrator only. Everything a viewer needs
 * (browse, watch, open or create a share link) is not listed.
 */
export function needsAdmin(method: string, pathname: string): boolean {
  const path = routerPath(pathname)
  if (path === null) return true // malformed address
  const read = READ.has(method)

  if (path === '/api/admin/pin' && method === 'POST') return false // signing in
  if (path === '/api/admin' || path.startsWith('/api/admin/')) return true

  // Connecting or disconnecting the Google account, including the way back
  if (path.startsWith('/api/auth/google')) return true

  // Viewers read profiles and save their own theme (checked in the route)
  if (path === '/api/profiles') return !read
  if (path.startsWith('/api/profiles/')) return !read && method !== 'PATCH'

  // Viewers create a link and open one; the full list and revoking are not theirs
  if (path === '/api/shares') return read
  // Sends from the owner's own WhatsApp account
  if (path === '/api/shares/send-whatsapp' || path === '/api/shares/whatsapp-status') return true
  if (path.startsWith('/api/shares/')) return method === 'DELETE'

  return false
}
