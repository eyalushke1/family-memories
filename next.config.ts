import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Content-Security-Policy', value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
        ],
      },
      // Not on media: a file of an unknown type must still play
      {
        source: '/((?!api/media|api/cast).*)',
        headers: [{ key: 'X-Content-Type-Options', value: 'nosniff' }],
      },
    ]
  },
  images: {
    unoptimized: true,
  },
  experimental: {
    // The admin check runs before API routes, and Next.js then passes on only 10 MB
    // of an upload by default, silently. Cloud Run itself accepts up to 32 MB.
    proxyClientMaxBodySize: '32mb',
    serverActions: {
      bodySizeLimit: '2gb',
    },
  },
}

export default nextConfig
