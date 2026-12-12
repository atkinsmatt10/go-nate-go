import { defineConfig } from "@playwright/test"

const port = Number(process.env.PLAYWRIGHT_PORT ?? "3100")
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid Playwright port")
const baseURL = `http://127.0.0.1:${port}`

export default defineConfig({
  testDir: "./tests",
  tsconfig: "./tsconfig.test.json",
  workers: 1,
  timeout: 30_000,
  use: {
    baseURL,
    channel: "chrome",
    headless: true,
    trace: "retain-on-failure",
  },
  webServer: {
    command: process.env.PLAYWRIGHT_USE_PRODUCTION
      ? `pnpm exec next start --hostname 127.0.0.1 --port ${port}`
      : `pnpm exec next dev --webpack --hostname 127.0.0.1 --port ${port}`,
    url: baseURL,
    timeout: 120_000,
    reuseExistingServer: false,
    env: {
      NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: "pk_test_site_review",
      STRIPE_SECRET_KEY: "",
      ENABLE_CUSTOM_DONATION_RECEIPTS: "false",
      RESEND_API_KEY: "",
    },
  },
})
