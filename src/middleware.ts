import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import {
  MEDIA_COOKIE_NAME,
  MEDIA_COOKIE_MAX_AGE,
  issueMediaKey,
  verifyMediaKey,
} from '@/lib/media/access'
import { needsAdmin, routerPath } from '@/lib/admin/access'
import { adminState } from '@/lib/admin/gate'
import {
  SESSION_COOKIE,
  acceptsMediaToken,
  checkSession,
  gateMode,
  isPublic,
  portalAdminUrl,
  type SessionResult,
} from '@/lib/portal/session'

/**
 * Issues the short-lived `fm-media-key` cookie on page loads. The media routes
 * require it, which stops anonymous callers from fetching storage paths
 * directly. Browsers send it automatically on <video>/<img> requests, so no
 * client code needs to change.
 *
 * Administrator endpoints are refused here without the authenticator step in
 * Trust Coat and the PIN (see lib/admin/gate.ts). AdminAuthGuard only shows
 * the PIN dialog; it protects nothing by itself.
 */
export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl
  const isApi = /^\/+(api|%)/i.test(pathname)

  const path = routerPath(pathname)
  let session: SessionResult | undefined

  // Entering the PIN needs the authenticator first; everything else for administrators needs both.
  const admin = isApi && needsAdmin(request.method, pathname)
  if (admin || path === '/api/admin/pin') {
    session = await checkSession(request.cookies.get(SESSION_COOKIE)?.value)
    const { state } = await adminState(request, session)
    if (state === 'unavailable') return unavailable()
    if (state === 'authenticator') {
      return NextResponse.json(
        { success: false, error: 'Confirm with your authenticator app first', verifyUrl: portalAdminUrl() },
        { status: 403 }
      )
    }
    if (admin && state !== 'ok') {
      return NextResponse.json({ success: false, error: 'Administrator sign-in required' }, { status: 401 })
    }
  }

  // Viewers sign in through Trust Coat (see lib/portal/session.ts)
  const mode = gateMode()
  if (mode === 'off' || (path !== null && isPublic(request.method, path))) {
    // A share visitor gets no media cookie once the gate is on: only the files of that link.
    return isApi || mode === 'on' ? NextResponse.next() : withMediaCookie(request)
  }

  session ??= await checkSession(request.cookies.get(SESSION_COOKIE)?.value)

  if (session.state !== 'ok') {
    if (path !== null && acceptsMediaToken(request.method, path) && request.nextUrl.searchParams.has('t')) {
      // The route checks the token. Without cookies, an old media cookie cannot open anything.
      const headers = new Headers(request.headers)
      if (mode === 'on') headers.delete('cookie')
      return NextResponse.next({ request: { headers } })
    }
    if (mode === 'log') {
      console.warn(`[Gate] would refuse ${request.method} ${isApi ? 'api' : 'page'} (${session.state})`)
      return isApi ? NextResponse.next() : withMediaCookie(request)
    }
    if (session.state === 'unavailable') return unavailable()
    if (isApi) return NextResponse.json({ success: false, error: 'Sign in through Trust Coat' }, { status: 401 })
    // Show the sign-in page in place of the page asked for
    const signIn = request.nextUrl.clone()
    signIn.pathname = '/signin'
    signIn.search = ''
    return NextResponse.rewrite(signIn)
  }

  const response = isApi ? NextResponse.next() : await withMediaCookie(request)
  if (session.renewed) {
    response.cookies.set(SESSION_COOKIE, session.renewed.value, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: session.renewed.maxAge,
    })
  }
  return response
}

const unavailable = () =>
  NextResponse.json({ success: false, error: 'Sign-in check unavailable, try again' }, { status: 503 })

/** Continue, and make sure the browser holds a valid media cookie. */
async function withMediaCookie(request: NextRequest): Promise<NextResponse> {
  const existing = request.cookies.get(MEDIA_COOKIE_NAME)?.value

  // Re-issue only when missing or no longer valid, so we aren't signing on
  // every navigation.
  if (await verifyMediaKey(existing)) {
    return NextResponse.next()
  }

  const key = await issueMediaKey()
  const response = NextResponse.next()

  if (key) {
    response.cookies.set(MEDIA_COOKIE_NAME, key, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: MEDIA_COOKIE_MAX_AGE,
    })
  } else {
    console.error(
      '[Media] No MEDIA_TOKEN_SECRET or TOKEN_ENCRYPTION_KEY set — media requests will be rejected'
    )
  }

  return response
}

export const config = {
  // Pages (issue the media cookie before any media loads) and API routes
  // (administrator check). Static assets are excluded.
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
}
