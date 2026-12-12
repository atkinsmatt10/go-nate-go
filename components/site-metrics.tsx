"use client"

import { Analytics } from "@vercel/analytics/next"
import { SpeedInsights } from "@vercel/speed-insights/next"
import { usePathname } from "next/navigation"

function publicEvent<T extends { url: string }>(event: T): T | null {
  const url = new URL(event.url, window.location.origin)
  if (url.pathname.startsWith("/donate/")) return null
  for (const key of ["session_id", "payment_intent", "payment_intent_client_secret", "client_secret"]) {
    url.searchParams.delete(key)
  }
  url.hash = ""
  return { ...event, url: url.href }
}

export function SiteMetrics() {
  const path = usePathname()
  if (path.startsWith("/donate/")) return null
  return (
    <>
      <SpeedInsights beforeSend={publicEvent} />
      <Analytics beforeSend={publicEvent} />
    </>
  )
}
