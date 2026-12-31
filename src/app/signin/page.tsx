import type { Metadata } from 'next'
import { portalAppUrl, portalGoogleUrl } from '@/lib/portal/session'

export const metadata: Metadata = { title: 'Sign in — Family Memories' }
export const dynamic = 'force-dynamic' // the Trust Coat address is read when the page is opened

/** Shown to anyone who is not signed in. Both ways lead through Trust Coat, which decides who gets in. */
export default function SignInPage() {
  return (
    <main className="min-h-screen flex items-center justify-center bg-bg-primary p-6">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-bg-secondary p-8 text-center">
        <h1 className="text-2xl font-bold text-text-primary">Family Memories</h1>
        <p className="mt-2 text-text-secondary">This is a private family site. Sign in to watch.</p>

        <a
          href={portalGoogleUrl()}
          className="mt-8 flex w-full items-center justify-center rounded-lg bg-accent px-4 py-3 font-medium text-white transition-colors hover:bg-accent-hover"
        >
          Continue with Google
        </a>
        <a
          href={portalAppUrl()}
          className="mt-3 flex w-full items-center justify-center rounded-lg border border-border px-4 py-3 font-medium text-text-primary transition-colors hover:bg-bg-card-hover"
        >
          Use email and password
        </a>

        <p className="mt-6 text-sm text-text-secondary">
          First time here? Sign in the same way and ask for access. You can watch once the
          administrator approves you.
        </p>
      </div>
    </main>
  )
}
