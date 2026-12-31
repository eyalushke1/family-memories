import { NextRequest } from 'next/server'
import { supabase } from '@/lib/supabase/client'
import { checkSupabase } from '@/lib/api/supabase-check'
import { successResponse, errorResponse } from '@/lib/api/response'
import { signMediaToken } from '@/lib/media/access'
import { loadPresentation } from '@/lib/presentations/load'
import { SHARE_EXPIRY_DAY_OPTIONS, parseExpiryDays } from '@/lib/shares/expiry'

/** GET — Validate share token and return clip data for playback */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ shareToken: string }> }
) {
  const err = checkSupabase()
  if (err) return err

  const { shareToken } = await params

  if (!shareToken || shareToken.length < 10) {
    return errorResponse('Invalid share token', 400)
  }

  // Look up the share
  const { data: share, error: shareError } = await supabase
    .from('shared_clips')
    .select('*')
    .eq('share_token', shareToken)
    .single()

  if (shareError || !share) {
    return errorResponse('Share link not found', 404)
  }

  if (!share.is_active) {
    return errorResponse('This share link has been revoked', 410)
  }

  // Check expiry. The expiry is baked into expires_at when the link is created
  // (or changed), so a NULL means "never expires" — the global default must not
  // be re-applied here, or changing it would retroactively kill existing links.
  if (share.expires_at && new Date(share.expires_at) < new Date()) {
    return errorResponse('This share link has expired', 410)
  }

  // Fetch the clip
  const { data: clip, error: clipError } = await supabase
    .from('clips')
    .select('id, title, description, video_path, thumbnail_path, duration_seconds, intro_clip_id')
    .eq('id', share.clip_id)
    .single()

  if (clipError || !clip) {
    return errorResponse('Clip no longer exists', 404)
  }

  // Fetch intro clip if exists
  let introClip = null
  if (clip.intro_clip_id) {
    const { data: intro } = await supabase
      .from('intro_clips')
      .select('id, video_path, duration_seconds')
      .eq('id', clip.intro_clip_id)
      .eq('is_active', true)
      .single()

    introClip = intro
  }

  // The visitor has no account: each file gets its own token, valid for 6 hours
  // and never longer than the link itself.
  const secondsLeft = share.expires_at
    ? Math.floor((new Date(share.expires_at).getTime() - Date.now()) / 1000)
    : undefined
  const mediaToken = (path: string | null) => (path ? signMediaToken(path, secondsLeft) : null)

  const presentation = clip.video_path === 'presentation'
    ? await loadPresentation(clip.id, async (path) => `/api/media/files/${path}?t=${await mediaToken(path)}`)
    : null

  // Update view count and last viewed
  await supabase
    .from('shared_clips')
    .update({
      view_count: (share.view_count || 0) + 1,
      last_viewed_at: new Date().toISOString(),
    })
    .eq('id', share.id)

  return successResponse({
    clip: {
      id: clip.id,
      title: clip.title,
      description: clip.description,
      videoPath: clip.video_path,
      videoToken: await mediaToken(clip.video_path),
      thumbnailPath: clip.thumbnail_path,
      durationSeconds: clip.duration_seconds,
    },
    introClip: introClip ? {
      id: introClip.id,
      videoPath: introClip.video_path,
      videoToken: await mediaToken(introClip.video_path),
      durationSeconds: introClip.duration_seconds,
    } : null,
    presentation,
  })
}

/** PATCH — Change how long an existing share link stays valid (keeps the same token) */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ shareToken: string }> }
) {
  const err = checkSupabase()
  if (err) return err

  const { shareToken } = await params

  if (!shareToken || shareToken.length < 10) {
    return errorResponse('Invalid share token', 400)
  }

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return errorResponse('Invalid JSON', 400)
  }

  const expiryDays = parseExpiryDays(body.expiryDays)

  if (expiryDays === null) {
    return errorResponse(
      `expiryDays must be one of: ${SHARE_EXPIRY_DAY_OPTIONS.join(', ')}`,
      400
    )
  }

  const expiresAt = new Date()
  expiresAt.setDate(expiresAt.getDate() + expiryDays)

  const { data, error } = await supabase
    .from('shared_clips')
    .update({ expires_at: expiresAt.toISOString() })
    .eq('share_token', shareToken)
    .select('id, share_token, expires_at')

  if (error) {
    console.error('[Shares] Failed to update expiry:', error)
    return errorResponse(`Failed to update expiry: ${error.message}`)
  }

  if (!data || data.length === 0) {
    return errorResponse('Share link not found', 404)
  }

  return successResponse({
    shareToken: data[0].share_token,
    expiresAt: data[0].expires_at,
  })
}

/** DELETE — Revoke a share link */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ shareToken: string }> }
) {
  const err = checkSupabase()
  if (err) return err

  const { shareToken } = await params

  const { error } = await supabase
    .from('shared_clips')
    .update({ is_active: false })
    .eq('share_token', shareToken)

  if (error) {
    console.error('[Shares] Failed to revoke share:', error)
    return errorResponse(`Failed to revoke share: ${error.message}`)
  }

  return successResponse({ revoked: true })
}
