import { NextRequest } from 'next/server'
import { checkSupabase } from '@/lib/api/supabase-check'
import { successResponse, errorResponse } from '@/lib/api/response'
import { loadPresentation } from '@/lib/presentations/load'

// GET - Get presentation data for playback
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ clipId: string }> }
) {
  const err = checkSupabase()
  if (err) return err

  const { clipId } = await params

  try {
    const presentation = await loadPresentation(clipId, (path) => `/api/media/files/${path}`)
    return presentation ? successResponse(presentation) : errorResponse('Presentation not found', 404)
  } catch (error) {
    return errorResponse(error instanceof Error ? error.message : 'Failed to load presentation')
  }
}
