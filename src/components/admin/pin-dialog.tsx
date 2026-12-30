'use client'

import { useState } from 'react'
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
      </motion.div>
    </div>
  )
}
