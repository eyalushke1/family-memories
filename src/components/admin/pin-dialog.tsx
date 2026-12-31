'use client'

import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { Lock, X } from 'lucide-react'

interface PinDialogProps {
  onSuccess: () => void
  onCancel?: () => void
  title?: string
}

export function PinDialog({ onSuccess, onCancel, title = 'Enter Admin PIN' }: PinDialogProps) {
  const [pin, setPin] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [verifying, setVerifying] = useState(false)
  const [checking, setChecking] = useState(true)
  // Set when Trust Coat must ask for the authenticator first. The server decides, not this dialog.
  const [verifyUrl, setVerifyUrl] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    fetch('/api/admin/pin', { cache: 'no-store' })
      .then(async (res) => {
        if (res.status !== 403) return
        const data = await res.json()
        if (!cancelled) setVerifyUrl(data.verifyUrl ?? null)
      })
      .catch(() => {}) // the PIN form then shows the error
      .finally(() => !cancelled && setChecking(false))
    return () => {
      cancelled = true
    }
  }, [])

  const verifyPin = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!pin || verifying) return
    setVerifying(true)
    setError(null)

    try {
      const res = await fetch('/api/admin/pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin }),
      })
      const data = await res.json()
      if (res.ok && data.success) {
        onSuccess()
        return
      }
      if (res.status === 403 && data.verifyUrl) setVerifyUrl(data.verifyUrl)
      setError(data.error || 'Incorrect PIN')
      setPin('')
    } catch {
      setError('Failed to verify PIN')
    } finally {
      setVerifying(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80">
      <motion.div
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        className="relative bg-bg-secondary border border-border rounded-2xl p-8 w-full max-w-sm"
      >
        {onCancel && (
          <button
            onClick={onCancel}
            aria-label="Close"
            className="absolute top-4 right-4 p-1 text-text-muted hover:text-text-primary transition-colors"
          >
            <X size={20} />
          </button>
        )}

        {checking ? (
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-accent border-t-transparent" />
        ) : verifyUrl ? (
          <div className="flex flex-col items-center gap-6 text-center">
            <div className="w-16 h-16 rounded-full bg-accent/20 flex items-center justify-center">
              <Lock className="w-8 h-8 text-accent" />
            </div>
            <h2 className="text-xl font-semibold text-text-primary">Confirm it is you</h2>
            <p className="text-sm text-text-secondary">
              Managing needs a code from your authenticator app, and then the PIN. Trust Coat asks for the
              code and brings you back.
            </p>
            <a
              href={verifyUrl}
              className="flex w-full h-11 items-center justify-center rounded-lg bg-accent text-white font-medium"
            >
              Continue to Trust Coat
            </a>
          </div>
        ) : (
          <form onSubmit={verifyPin} className="flex flex-col items-center gap-6">
            <div className="w-16 h-16 rounded-full bg-accent/20 flex items-center justify-center">
              <Lock className="w-8 h-8 text-accent" />
            </div>

            <h2 className="text-xl font-semibold text-text-primary">{title}</h2>

            <input
              type="password"
              inputMode="numeric"
              autoComplete="off"
              aria-label="Admin PIN"
              maxLength={8}
              value={pin}
              onChange={(e) => {
                setPin(e.target.value.replace(/\D/g, ''))
                setError(null)
              }}
              onKeyDown={(e) => e.key === 'Escape' && onCancel?.()}
              disabled={verifying}
              autoFocus
              className="w-full h-14 text-center text-2xl font-bold tracking-widest bg-bg-card border border-border rounded-lg focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30 disabled:opacity-50"
            />

            <button
              type="submit"
              disabled={!pin || verifying}
              className="w-full h-11 rounded-lg bg-accent text-white font-medium disabled:opacity-50"
            >
              {verifying ? 'Checking...' : 'Continue'}
            </button>

            {error && <p role="alert" className="text-sm text-red-400 text-center">{error}</p>}
          </form>
        )}
      </motion.div>
    </div>
  )
}
