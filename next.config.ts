import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  output: 'standalone',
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
