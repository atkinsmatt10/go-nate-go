import { expect, test } from "@playwright/test"
import { getSiteOrigin, limitStripeRequests, readBoundedText } from "../lib/request-security"

test("stream limits count bytes across chunks and preserve signed UTF-8", async () => {
  const message = "Donation 💙"
  const bytes = new TextEncoder().encode(message)
  function response() {
    return new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(bytes.slice(0, -1))
        controller.enqueue(bytes.slice(-1))
        controller.close()
      },
    }))
  }
  expect(await readBoundedText(response(), bytes.length)).toBe(message)
  await expect(readBoundedText(response(), bytes.length - 1)).rejects.toThrow()
  await expect(readBoundedText(new Response(Uint8Array.of(0xff)), 1)).rejects.toThrow()
})

test("only configured campaign and deployment origins can receive payment redirects", () => {
  const env = process.env
  try {
    process.env = { NODE_ENV: "production", VERCEL: "1", NEXT_PUBLIC_SITE_URL: "http://example.com" }
    expect(getSiteOrigin(new Request("https://example.com"))).toBe("https://gonatego.com")
    expect(getSiteOrigin(new Request("http://localhost:3000"))).toBe("https://gonatego.com")
    expect(getSiteOrigin(new Request("https://www.gonatego.com"))).toBe("https://www.gonatego.com")
    process.env.NEXT_PUBLIC_SITE_URL = "https://fund.example.org/"
    expect(getSiteOrigin()).toBe("https://fund.example.org")
    process.env.VERCEL_ENV = "preview"
    process.env.VERCEL_URL = "preview.example.org"
    expect(getSiteOrigin()).toBe("https://preview.example.org")
    expect(getSiteOrigin(new Request("https://unrelated.example.org"))).toBe("https://preview.example.org")
  } finally {
    process.env = env
  }
})

test("Stripe creation and reads have separate per-client Vercel budgets", () => {
  const env = process.env
  try {
    const first = new Headers({ "x-vercel-forwarded-for": "192.0.2.1" })
    process.env = { NODE_ENV: "test", VERCEL: "1" }
    for (let i = 0; i < 30; i++) expect(limitStripeRequests(first, "create")).toBeUndefined()
    const limited = limitStripeRequests(first, "create")
    expect(limited?.status).toBe(429)
    expect(Number(limited?.headers.get("retry-after"))).toBeGreaterThan(0)
    expect(limitStripeRequests(first, "read")).toBeUndefined()
    expect(limitStripeRequests(new Headers({ "x-vercel-forwarded-for": "192.0.2.2" }), "create")).toBeUndefined()
    delete process.env.VERCEL
    expect(limitStripeRequests(first, "create")).toBeUndefined()
  } finally {
    process.env = env
  }
})

test("payment endpoints enforce request and response policies before contacting Stripe", async ({ request, baseURL }) => {
  for (const path of ["/api/stripe/checkout-session", "/api/stripe/payment-intent"]) {
    const json = { "Content-Type": "application/json" }
    const untrusted = await request.post(path, { headers: { ...json, Origin: "https://example.org" }, data: {} })
    expect(untrusted.status()).toBe(403)
    expect(untrusted.headers()["cache-control"]).toContain("no-store")
    const sameOrigin = await request.post(path, { headers: { ...json, Origin: baseURL!, "Sec-Fetch-Site": "same-origin" }, data: {} })
    expect(sameOrigin.status()).toBe(400)
    const crossSite = await request.post(path, { headers: { ...json, "Sec-Fetch-Site": "cross-site" }, data: {} })
    expect(crossSite.status()).toBe(403)
    expect((await request.post(path, { headers: { "Content-Type": "text/plain" }, data: "{}" })).status()).toBe(415)
    expect((await request.post(path, { data: { ignored: "x".repeat(4096) } })).status()).toBe(413)
    const status = await request.get(path)
    expect(status.status()).toBe(400)
    expect(status.headers()["cache-control"]).toContain("no-store")
  }
})

test("Stripe redirects discard client secrets before rendering", async ({ request, baseURL }) => {
  for (const id of ["payment_intent=pi_Example", "session_id=cs_test_Example"]) {
    const response = await request.get(`/donate/return?${id}&payment_intent_client_secret=fixture`, { maxRedirects: 0 })
    expect(response.status()).toBe(303)
    expect(new URL(response.headers().location, baseURL).href).toBe(`${baseURL}/donate/return?${id}`)
    expect(response.headers()["referrer-policy"]).toBe("no-referrer")
    expect(response.headers()["cache-control"]).toContain("no-store")
  }
})

test("donation documents isolate payment scripts and return pages omit metrics", async ({ page }) => {
  const seen: string[] = []
  page.on("request", (request) => seen.push(request.url()))
  const result = await page.goto("/donate/return?session_id=invalid")
  await expect(page.getByRole("heading", { name: "Donation Status" })).toBeVisible()
  expect(seen.filter((url) => /\/_vercel\/|vercel-scripts\.com/.test(url))).toEqual([])
  const headers = result!.headers()
  expect(headers["cache-control"]).toContain("no-store")
  expect(headers["referrer-policy"]).toBe("no-referrer")
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'")
  expect(headers["content-security-policy"]).toContain("https://js.stripe.com")
  expect(headers["content-security-policy"]).not.toContain("twitter.com")
  expect(headers["x-content-type-options"]).toBe("nosniff")
  expect(headers["x-frame-options"]).toBe("DENY")
  expect(headers["x-powered-by"]).toBeUndefined()
  if (process.env.PLAYWRIGHT_USE_PRODUCTION) {
    expect(headers["content-security-policy"]).not.toContain("unsafe-eval")
    await expect(page.locator('script[integrity^="sha384-"]').first()).toBeAttached()
  }
  const [home] = await Promise.all([
    page.waitForResponse((response) => response.request().resourceType() === "document"),
    page.getByRole("link", { name: "Back Home" }).click(),
  ])
  expect(home.headers()["content-security-policy"]).toContain("https://platform.twitter.com")
  expect(home.headers()["content-security-policy"]).not.toContain("stripe.com")
})
