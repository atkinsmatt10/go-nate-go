import { isIP } from "node:net"

const campaignOrigin = "https://gonatego.com"
const maxDonationBytes = 4096

function configuredOrigin(value?: string): string | undefined {
  if (!value) return
  try {
    const url = new URL(value.includes("://") ? value : `https://${value}`)
    if (url.protocol === "https:" && !url.username && !url.password && url.pathname === "/" && !url.search && !url.hash) {
      return url.origin
    }
  } catch {
    // A malformed deployment setting must never become a payment or email link.
  }
}

export function getSiteOrigin(request?: Request): string {
  const configured = configuredOrigin(process.env.NEXT_PUBLIC_SITE_URL)
  const preview = process.env.VERCEL_ENV === "preview" ? configuredOrigin(process.env.VERCEL_URL) : undefined
  const fallback = preview ?? configured ?? campaignOrigin
  if (!request) return fallback

  const url = new URL(request.url)
  const trusted = [campaignOrigin, "https://www.gonatego.com", configured, preview]
  if (preview) trusted.push(configuredOrigin(process.env.VERCEL_BRANCH_URL))
  if (trusted.includes(url.origin)) return url.origin
  // An internal Next URL can differ from the browser-facing campaign host.
  const host = request.headers.get("host")
  if (host && trusted.includes(`https://${host}`)) return `https://${host}`
  const localTest = process.env.NODE_ENV !== "production" ||
    process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.startsWith("pk_test_")
  const loopback = ["localhost", "127.0.0.1", "[::1]"]
  if (!process.env.VERCEL && localTest && loopback.includes(url.hostname) && ["http:", "https:"].includes(url.protocol)) {
    // Next normalizes loopback IPs to localhost. Preserve the actual browser host
    // only when it is also a loopback address on this server's exact port.
    const port = url.port ? `:${url.port}` : ""
    const local = loopback.find((name) => host === name + port)
    if (local) url.hostname = local
    return url.origin
  }
  return fallback
}

class BodyTooLarge extends Error {}

// Content-Length is optional and may describe compressed bytes. Bound the stream itself.
export async function readBoundedText(message: Request | Response, maxBytes: number): Promise<string> {
  if (Number(message.headers.get("content-length")) > maxBytes) {
    void message.body?.cancel().catch(() => {})
    throw new BodyTooLarge()
  }
  if (!message.body) return ""
  const reader = message.body.getReader()
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true })
  let bytes = 0
  let text = ""
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) return text + decoder.decode()
      bytes += value.byteLength
      if (bytes > maxBytes) throw new BodyTooLarge()
      text += decoder.decode(value, { stream: true })
    }
  } catch (error) {
    void reader.cancel().catch(() => {})
    throw error
  } finally {
    reader.releaseLock()
  }
}

// Per-instance backstop only. Trust Vercel's overwritten header on Vercel, never a raw client header elsewhere.
const requests = new Map<string, number>()
let windowEnds = 0

export function limitStripeRequests(headers: Pick<Headers, "get">, action: "create" | "read"): Response | undefined {
  if (process.env.VERCEL !== "1") return
  const ip = headers.get("x-vercel-forwarded-for")
  if (!ip || !isIP(ip)) return
  const now = Date.now()
  if (now >= windowEnds) {
    requests.clear()
    windowEnds = now + 60_000
  }
  const key = `${action}:${ip}`
  const count = requests.get(key) ?? 0
  if (count >= (action === "create" ? 30 : 90)) {
    return Response.json({ error: "Please wait a minute and try again." }, {
      status: 429,
      headers: { "Retry-After": String(Math.ceil((windowEnds - now) / 1000)) },
    })
  }
  if (count || requests.size < 4096) requests.set(key, count + 1)
}

export async function readDonationJson(request: Request): Promise<{ data: unknown } | { error: Response }> {
  const origin = request.headers.get("origin")
  const site = request.headers.get("sec-fetch-site")
  if ((site !== null && site !== "same-origin") || (origin !== null && origin !== getSiteOrigin(request))) {
    return { error: Response.json({ error: "Untrusted request origin" }, { status: 403 }) }
  }
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return { error: Response.json({ error: "Expected a JSON request" }, { status: 415 }) }
  }
  const limited = limitStripeRequests(request.headers, "create")
  if (limited) return { error: limited }
  try {
    return { data: JSON.parse(await readBoundedText(request, maxDonationBytes)) }
  } catch (error) {
    return { error: Response.json({ error: "Invalid request body" }, { status: error instanceof BodyTooLarge ? 413 : 400 }) }
  }
}
