import { NextRequest } from 'next/server'
import { supabase } from '@/lib/supabase/client'
import { checkSupabase } from '@/lib/api/supabase-check'
import { successResponse, errorResponse } from '@/lib/api/response'
import type { UpdateProfile } from '@/types/database'
import { ADMIN_COOKIE_NAME, verifyAdminKey } from '@/lib/admin/access'

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const err = checkSupabase()
  if (err) return err

  const { id } = await params

  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', id)
    .single()

  if (error) {
    console.error('Failed to fetch profile:', error)
    return errorResponse('Profile not found', 404)
  }

  return successResponse(data)
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const err = checkSupabase()
  if (err) return err

  const { id } = await params
  const body: UpdateProfile = await request.json()

  // A viewer may save the theme. Anything else is for the administrator.
  const themeOnly = Object.keys(body).every((key) => key === 'theme')
  if (!themeOnly && !(await verifyAdminKey(request.cookies.get(ADMIN_COOKIE_NAME)?.value))) {
    return errorResponse('Administrator sign-in required', 401)
  }

  const { data, error } = await supabase
    .from('profiles')
    .update({ ...body, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select('*')
    .single()

  if (error) {
    console.error('Failed to update profile:', error)
    return errorResponse(`Failed to update profile: ${error.message}`)
  }

  return successResponse(data)
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const err = checkSupabase()
  if (err) return err

  const { id } = await params

  // Delete related records first (foreign key constraints)
  await supabase.from('clip_profiles').delete().eq('profile_id', id)

  const { error } = await supabase
    .from('profiles')
    .delete()
    .eq('id', id)

  if (error) {
    console.error('Failed to delete profile:', error)
    return errorResponse(`Failed to delete profile: ${error.message}`)
  }

  return successResponse({ deleted: true })
}
