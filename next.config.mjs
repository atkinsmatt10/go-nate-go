import { dirname } from "node:path"
import { fileURLToPath } from "node:url"

const repoRoot = dirname(fileURLToPath(import.meta.url))
const isDev = process.env.NODE_ENV === "development"

// Partial prerendering needs Next's inline bootstrap. Block attribute handlers and
// isolate the payment document from the campaign's social and video providers.
function contentPolicy(checkout) {
  const stripe = "https://js.stripe.com https://*.js.stripe.com https://checkout.stripe.com"
  const scripts = checkout ? stripe : "https://platform.twitter.com https://www.instagram.com"
  const frames = checkout
    ? `${stripe} https://hooks.stripe.com https://link.com https://*.link.com`
    : "https://platform.twitter.com https://syndication.twitter.com https://www.instagram.com https://www.linkedin.com"
  const connections = checkout
    ? "https://api.stripe.com https://checkout.stripe.com https://link.com https://*.link.com"
    : "https://*.mux.com https://*.litix.io https://syndication.twitter.com https://cdn.syndication.twimg.com https://www.instagram.com"
  return [
    "default-src 'self'",
    "base-uri 'none'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "script-src-attr 'none'",
    `script-src 'self' 'unsafe-inline' ${scripts}${isDev ? " 'unsafe-eval' https://va.vercel-scripts.com" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `frame-src ${frames}`,
    `connect-src 'self' ${connections}${isDev ? " ws: wss:" : ""}`,
    `img-src 'self' data: blob: ${checkout ? "https://*.stripe.com https://*.link.com" : "https://*.mux.com https://*.twimg.com https://*.cdninstagram.com"}`,
    "media-src 'self' blob: https://*.mux.com",
    "worker-src 'self' blob:",
  ].join("; ")
}

const privateHeaders = [
  { key: "Cache-Control", value: "private, no-store" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
]

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  cacheComponents: true,
  partialPrefetching: true,
  typedRoutes: true,
  experimental: { sri: { algorithm: "sha384" } },
  outputFileTracingRoot: repoRoot,
  turbopack: {
    root: repoRoot,
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: contentPolicy(false) },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
      {
        source: "/donate/:path*",
        headers: [
          { key: "Content-Security-Policy", value: contentPolicy(true) },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
      { source: "/donate/return", headers: privateHeaders },
      { source: "/api/stripe/:path*", headers: privateHeaders },
      {
        // The manual font script content-hashes every served font filename.
        source: "/fonts/:fontFile",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
    ]
  },
  images: {
    formats: ['image/webp', 'image/avif'],
    qualities: [75, 85],
    deviceSizes: [640, 750, 828, 960, 1080, 1200, 1440, 1920, 2048, 3840],
    imageSizes: [16, 32, 48, 64, 96, 128, 192, 256, 320, 384, 432, 512],
    localPatterns: [{ pathname: "/*", search: "" }, { pathname: "/_next/static/media/*", search: "" }],
    maximumRedirects: 0,
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'lh3.googleusercontent.com',
        port: '',
        pathname: '/d/*=w1600',
        search: '',
      },
    ],
  },
}

export default nextConfig
