import { supabase } from '@/lib/supabase/client'

/** A slideshow ready for the player. Null when the clip has none. */
export async function loadPresentation(
  clipId: string,
  mediaUrl: (storagePath: string) => string | Promise<string>
) {
  // Get presentation by clip ID
  const { data: presentation, error: presError } = await supabase
    .from('presentations')
    .select('*')
    .eq('clip_id', clipId)
    .single()

  if (presError || !presentation) {
    return null
  }

  // Get slides
  const { data: slides, error: slidesError } = await supabase
    .from('presentation_slides')
    .select('*')
    .eq('presentation_id', presentation.id)
    .order('sort_order', { ascending: true })

  if (slidesError) {
    console.error('Failed to fetch slides:', slidesError)
    throw new Error(`Failed to fetch slides: ${slidesError.message}`)
  }

  // Helper to detect media type from path if not stored
  const getMediaType = (slide: typeof slides[0]): 'image' | 'video' => {
    if ((slide as { media_type?: string }).media_type) {
      return (slide as { media_type: string }).media_type as 'image' | 'video'
    }
    // Fallback: detect from file extension
    const path = slide.image_path.toLowerCase()
    if (path.match(/\.(mp4|mov|avi|webm|mkv)$/)) return 'video'
    return 'image'
  }

  // Transform slides to include proxy URLs and media type
  const slidesWithUrls = await Promise.all(slides.map(async (slide) => ({
    id: slide.id,
    mediaUrl: await mediaUrl(slide.image_path),
    mediaType: getMediaType(slide),
    caption: slide.caption,
    durationMs: slide.duration_ms,
    sortOrder: slide.sort_order,
  })))

  // Build music URLs array from background_music_paths (prefer) or fall back to single path
  const musicPaths: string[] = presentation.background_music_paths && presentation.background_music_paths.length > 0
    ? presentation.background_music_paths
    : presentation.background_music_path ? [presentation.background_music_path] : []

  const backgroundMusicUrls = await Promise.all(musicPaths.map(mediaUrl))

  return {
    id: presentation.id,
    slideDurationMs: presentation.slide_duration_ms,
    transitionType: presentation.transition_type,
    transitionDurationMs: presentation.transition_duration_ms,
    // Keep single URL for backward compat
    backgroundMusicUrl: backgroundMusicUrls[0] || null,
    backgroundMusicUrls,
    musicFadeOutMs: presentation.music_fade_out_ms || 3000,
    muteVideoAudio: presentation.mute_video_audio ?? true,
    slides: slidesWithUrls,
  }
}
