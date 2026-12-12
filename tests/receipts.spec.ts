import { mock } from "node:test"
import { expect, test } from "@playwright/test"
import Stripe from "stripe"
import { POST } from "../app/api/stripe/webhook/route"
import { getCustomDonationReceiptConfigStatus } from "../lib/donation-receipts"
import { getResendClient } from "../lib/resend"
import { getStripeClient } from "../lib/stripe"

const environment = process.env
const signingSecret = "whsec_receipt_fixture"
const metadata = {
  campaign: "nate-the-great",
  type: "donation",
  receipt_delivery: "resend",
  donation_currency: "usd",
  donation_amount_in_cents: "2500",
}
const paid = {
  object: "checkout.session",
  id: "cs_test_receiptFixture",
  mode: "payment",
  status: "complete",
  payment_status: "paid",
  livemode: false,
  currency: "usd",
  amount_total: 2500,
  created: 1_780_000_000,
  customer_email: "Donor@example.com",
  metadata,
}

test.beforeEach(() => {
  process.env = {
    NODE_ENV: "test",
    NEXT_PUBLIC_SITE_URL: "https://example.com",
    ENABLE_CUSTOM_DONATION_RECEIPTS: "true",
    STRIPE_SECRET_KEY: "sk_test_receipt_fixture",
    STRIPE_WEBHOOK_SECRET: signingSecret,
    RESEND_API_KEY: "re_receipt_fixture",
    RESEND_FROM_EMAIL: "receipts@example.com",
  }
})

test.afterEach(() => {
  mock.reset()
  process.env = environment
})

function mockProviders(current: unknown = paid) {
  const retrieve = mock.method(getStripeClient().checkout.sessions, "retrieve", async () => current)
  const send = mock.method(getResendClient().emails, "send", async () => ({ error: null }))
  return { retrieve, send }
}

function webhook(session: unknown = paid, type = "checkout.session.completed", secret = signingSecret) {
  const payload = JSON.stringify({ id: `evt_${type}`, type, livemode: false, data: { object: session } }, null, 2)
  const signature = Stripe.webhooks.generateTestHeaderString({ payload, secret })
  return POST(new Request("https://example.com/api/stripe/webhook", {
    method: "POST",
    headers: { "stripe-signature": signature, "content-type": "application/json" },
    body: payload,
  }))
}

test("custom receipts stay disabled without complete configuration", async () => {
  const { retrieve, send } = mockProviders()
  process.env.RESEND_API_KEY = " "
  expect(getCustomDonationReceiptConfigStatus().ready).toBe(false)
  expect(await (await webhook()).json()).toEqual({ received: true, ignored: true })
  expect(retrieve.mock.callCount()).toBe(0)
  expect(send.mock.callCount()).toBe(0)
})

test("signature and body checks run before any Stripe lookup or receipt delivery", async () => {
  const { retrieve, send } = mockProviders()
  const errors = mock.method(console, "error", () => {})
  expect((await webhook(paid, undefined, "whsec_other_fixture")).status).toBe(400)
  expect((await webhook({ ...paid, padding: "x".repeat(512 * 1024) })).status).toBe(400)
  expect(errors.mock.callCount()).toBe(0)
  expect(retrieve.mock.callCount()).toBe(0)
  expect(send.mock.callCount()).toBe(0)
})

test("only completed paid campaign donations marked for custom receipts are eligible", async () => {
  const { retrieve, send } = mockProviders()
  for (const session of [
    { ...paid, mode: "subscription" },
    { ...paid, livemode: true },
    { ...paid, status: "open" },
    { ...paid, payment_status: "unpaid" },
    { ...paid, currency: "cad" },
    { ...paid, amount_total: 2400 },
    { ...paid, metadata: null },
    { ...paid, metadata: { ...metadata, campaign: "other" } },
    { ...paid, metadata: { ...metadata, receipt_delivery: "stripe" } },
  ]) {
    expect(await (await webhook(session)).json()).toEqual({ received: true, ignored: true })
  }
  await webhook({ ...paid, payment_status: "unpaid" }, "checkout.session.async_payment_succeeded")
  await webhook(paid, "checkout.session.async_payment_failed")
  expect(retrieve.mock.callCount()).toBe(0)
  expect(send.mock.callCount()).toBe(0)
})

test("receipt requires current payment confirmation and a valid Stripe customer email", async () => {
  const { retrieve, send } = mockProviders()
  mock.method(console, "warn", () => {})
  for (const current of [
    { ...paid, id: "cs_test_otherSession" },
    { ...paid, payment_status: "unpaid" },
    { ...paid, metadata: { ...metadata, receipt_delivery: "stripe" } },
    { ...paid, customer_email: "invalid" },
    { ...paid, customer_email: null, metadata: { ...metadata, donor_email: "metadata@example.com" } },
  ]) {
    retrieve.mock.mockImplementationOnce(async () => current)
    expect(await (await webhook()).json()).toEqual({ received: true, ignored: true })
  }
  expect(send.mock.callCount()).toBe(0)
})

test("both Stripe success events use one Resend idempotency key per donation", async () => {
  const { retrieve, send } = mockProviders()
  for (const type of ["checkout.session.completed", "checkout.session.async_payment_succeeded"]) {
    expect(await (await webhook(paid, type)).json()).toEqual({ received: true, handled: true })
  }
  const anotherDonation = { ...paid, id: "cs_test_anotherDonation" }
  retrieve.mock.mockImplementationOnce(async () => anotherDonation)
  await webhook(anotherDonation)
  const messages = send.mock.calls.map((call) => call.arguments)
  expect(messages).toHaveLength(3)
  expect(messages[0][0]).toMatchObject({
    to: "donor@example.com",
    text: expect.stringContaining("$25.00"),
  })
  const keys = messages.map(([, options]) => options?.idempotencyKey)
  expect(keys[0]).toMatch(/^stripe-receipt:[a-f0-9]{64}$/)
  expect(keys[1]).toBe(keys[0])
  expect(keys[2]).not.toBe(keys[0])
})

test("provider errors permit retries without exposing donor or session data", async () => {
  const { send } = mockProviders()
  const errors = mock.method(console, "error", () => {})
  send.mock.mockImplementationOnce(async () => {
    throw new Error(`${paid.id} ${paid.customer_email}`)
  })
  const response = await webhook()
  expect(response.status).toBe(500)
  expect(await response.json()).toEqual({ error: "Webhook handling failed" })
  expect(errors.mock.calls[0].arguments).toEqual([
    "Stripe webhook receipt delivery failed.",
    { eventId: "evt_checkout.session.completed" },
  ])
})
