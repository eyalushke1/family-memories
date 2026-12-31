'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { PinDialog } from './pin-dialog'

interface AdminAuthGuardProps {
  children: React.ReactNode
}

/**
 * Shows the PIN dialog until the server says this browser is signed in.
 * The protection itself is in the middleware, which refuses the data.
 */
export function AdminAuthGuard({ children }: AdminAuthGuardProps) {
  const router = useRouter()
  const [signedIn, setSignedIn] = useState<boolean | null>(null)

  useEffect(() => {
    let cancelled = false
    fetch('/api/admin/pin', { cache: 'no-store' })
      .then((res) => !cancelled && setSignedIn(res.ok))
      .catch(() => !cancelled && setSignedIn(false))
    return () => {
      cancelled = true
    }
  }, [])

  if (signedIn === null) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg-primary">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-accent border-t-transparent" />
      </div>
    )
  }

  if (!signedIn) {
    return <PinDialog onSuccess={() => setSignedIn(true)} onCancel={() => router.push('/')} />
  }

  return <>{children}</>
}
