import { createHmac, timingSafeEqual } from 'crypto'
import type { NextRequest } from 'next/server'
import { supabase } from '@/lib/supabase/client'
import { checkSupabase } from '@/lib/api/supabase-check'
import {
  APP_SLUG,
  SESSION_COOKIE,
  SESSION_SECONDS,
  VERIFIED_COOKIE,
  VERIFIED_SECONDS,
  issueAuthenticatorKey,
  issueSession,
  portalAppUrl,
} from '@/lib/portal/session'

export const dynamic = 'force-dynamic'

interface Ticket {
  aud: string
  sub: string
  jti: string
  exp: number
  mfa?: boolean // the sign-in passed the authenticator app
  admin?: boolean // open the admin area
}

/** The ticket's content when the signature, app and time are right; otherwise null. */
function readTicket(ticket: string, secret: string): Ticket | null {
  const [body, signature] = ticket.split('.')
  if (!body || !signature) return null
  const expected = createHmac('sha256', secret).update(body).digest()
  const given = Buffer.from(signature, 'base64url')
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null
  try {
    const data = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Ticket
    const seconds = Math.floor(Date.now() / 1000)
    if (data.aud !== APP_SLUG || !(data.exp > seconds) || data.exp > seconds + 120) return null
    return data
  } catch {
    return null
  }
}

function refuse(status: number, message: string) {
  return new Response(
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Family Memories</title><p>${message}</p><p><a href="${portalAppUrl()}">Open Family Memories from Trust Coat</a></p>`,
    { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }
  )
}

/** GET — Trust Coat sends a signed-in person here with a one-time ticket. */
export async function GET(request: NextRequest) {
  const secret = process.env.PORTAL_HANDOFF_SECRET
  if (!secret || secret.length < 32 || checkSupabase()) {
    console.error('[Portal] PORTAL_HANDOFF_SECRET (32+ characters) or the database is not configured')
    return refuse(503, 'Sign-in is not set up yet.')
  }

  const ticket = readTicket(request.nextUrl.searchParams.get('ticket') ?? '', secret)
  if (!ticket) return refuse(403, 'This sign-in link is not valid any more.')

  // Single use. In the database, because Cloud Run may run several copies of the app.
  const { error } = await supabase.from('portal_tickets').insert({ jti: ticket.jti })
  if (error) {
    if (error.code !== '23505') console.error('[Portal] Could not record the ticket:', error.message)
    return error.code === '23505'
      ? refuse(403, 'This sign-in link was already used.')
      : refuse(503, 'Sign-in is not available right now.')
  }

  const session = await issueSession(ticket.sub)
  if (!session) return refuse(503, 'Sign-in is not set up yet.')

  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : ''
  const cookie = (name: string, value: string, maxAge: number) =>
    `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`

  // A relative address: behind Cloud Run the app does not reliably know its own.
  const headers = new Headers({
    Location: ticket.admin === true ? '/admin' : '/',
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
  })
  headers.append('Set-Cookie', cookie(SESSION_COOKIE, session, SESSION_SECONDS))
  const verified = ticket.mfa === true ? await issueAuthenticatorKey(ticket.sub) : null
  if (verified) headers.append('Set-Cookie', cookie(VERIFIED_COOKIE, verified, VERIFIED_SECONDS))
  return new Response(null, { status: 303, headers })
}
