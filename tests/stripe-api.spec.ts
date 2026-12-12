import { mock } from "node:test"
import { expect, test } from "@playwright/test"
import * as checkout from "../app/api/stripe/checkout-session/route"
import * as intent from "../app/api/stripe/payment-intent/route"
import { isCampaignDonation, isCheckoutSessionId, isPaymentIntentId } from "../lib/donation-request"
import { getStripeClient } from "../lib/stripe"

const campaign = { campaign: "nate-the-great", type: "donation" }
const sessionId = "cs_test_Example123"
const intentId = "pi_Example123"
const origin = "https://gonatego.com"
const originalEnv = process.env

test.beforeEach(() => {
  process.env = { ...originalEnv, STRIPE_SECRET_KEY: "fixture", ENABLE_CUSTOM_DONATION_RECEIPTS: "false" }
})

test.afterEach(() => {
  mock.reset()
  process.env = originalEnv
})

function postRequest(path: string, data: unknown) {
  return new Request(`${origin}/api/stripe/${path}`, {
    method: "POST",
    headers: { origin, "Content-Type": "application/json" },
    body: JSON.stringify(data),
  })
}

test("only individual Stripe object IDs and USD campaign donations qualify for status", () => {
  expect(isCheckoutSessionId("cs_live_Example123")).toBe(true)
  expect(isPaymentIntentId(intentId)).toBe(true)
  for (const value of [null, intentId, [sessionId], `${sessionId}_secret_test`, "cs_test_" + "a".repeat(256)]) {
    expect(isCheckoutSessionId(value)).toBe(false)
  }
  for (const value of [null, sessionId, [intentId], `${intentId}_secret_test`, "pi_" + "a".repeat(256)]) {
    expect(isPaymentIntentId(value)).toBe(false)
  }
  expect(isCampaignDonation({ currency: "usd", metadata: null })).toBe(false)
  expect(isCampaignDonation({ currency: "eur", metadata: campaign })).toBe(false)
  expect(isCampaignDonation({ currency: "usd", metadata: { ...campaign, type: "other" } })).toBe(false)
})

test("checkout uses the site return URL and keeps donor email out of Stripe metadata", async () => {
  const stripe = getStripeClient()
  const createSession = mock.method(stripe.checkout.sessions, "create", async () => ({
    id: sessionId, client_secret: "fixture",
  }))
  const createIntent = mock.method(stripe.paymentIntents, "create", async () => ({
    id: intentId, client_secret: "fixture",
  }))

  const result = await checkout.POST(postRequest("checkout-session", { amountInCents: 500, email: "Donor@example.com" }))
  expect(await result.json()).toEqual({ sessionId, clientSecret: "fixture" })
  const sessionParams = createSession.mock.calls[0].arguments[0]
  expect(sessionParams).toMatchObject({
    customer_email: "donor@example.com",
    return_url: `${origin}/donate/return?session_id={CHECKOUT_SESSION_ID}`,
    metadata: { ...campaign, receipt_delivery: "stripe", donation_amount_in_cents: "500" },
    payment_intent_data: { receipt_email: "donor@example.com", metadata: campaign },
  })
  expect(sessionParams).not.toHaveProperty("metadata.donor_email")
  expect(sessionParams).not.toHaveProperty("payment_intent_data.metadata.donor_email")

  const payment = await intent.POST(postRequest("payment-intent", { amountInCents: 500 }))
  expect(await payment.json()).toEqual({ paymentIntentId: intentId, clientSecret: "fixture" })
  expect(createIntent.mock.calls[0].arguments[0]).toMatchObject({ amount: 500, currency: "usd", metadata: campaign })
})

test("status routes hide unrelated records and return only public campaign fields", async () => {
  const stripe = getStripeClient()
  const payment = {
    currency: "usd", metadata: campaign, client_secret: "private", description: "private", customer_email: "private",
  }
  const session = { ...payment, id: sessionId, mode: "payment", status: "complete", amount_total: 500, payment_status: "paid" }
  const paymentIntent = { ...payment, id: intentId, status: "succeeded", amount: 500 }
  const readSession = () => checkout.GET(new Request(`${origin}/api/stripe/checkout-session?session_id=${sessionId}`))
  const readIntent = () => intent.GET(new Request(`${origin}/api/stripe/payment-intent?payment_intent=${intentId}`))
  mock.method(stripe.checkout.sessions, "retrieve", async () => session)
  mock.method(stripe.paymentIntents, "retrieve", async () => paymentIntent)

  expect(await (await readSession()).json()).toEqual({
    id: sessionId, currency: "usd", amountTotal: 500, paymentStatus: "paid", status: "complete",
  })
  expect(await (await readIntent()).json()).toEqual({
    id: intentId, currency: "usd", amount: 500, status: "succeeded", description: "Donation to Team Nate the Great",
  })

  session.mode = "subscription"
  expect((await readSession()).status).toBe(404)
  session.mode = "payment"
  session.metadata = { ...campaign, campaign: "other" }
  paymentIntent.metadata = session.metadata
  for (const read of [readSession, readIntent]) {
    const response = await read()
    expect(response.status).toBe(404)
    expect(await response.text()).not.toContain("private")
  }
})

test("provider errors never expose payment details in API responses or logs", async () => {
  const stripe = getStripeClient()
  const errors = mock.method(console, "error", () => {})
  const fail = async () => { throw new Error("private fixture data") }
  mock.method(stripe.checkout.sessions, "create", fail)
  mock.method(stripe.paymentIntents, "create", fail)
  const donor = { amountInCents: 500, email: "donor@example.com" }
  for (const response of [
    await checkout.POST(postRequest("checkout-session", donor)),
    await intent.POST(postRequest("payment-intent", donor)),
  ]) {
    expect(response.status).toBe(500)
    expect(await response.text()).not.toContain("private")
  }
  expect(errors.mock.callCount()).toBe(2)
  for (const call of errors.mock.calls) {
    expect(call.arguments).toEqual([expect.stringMatching(/^Stripe .* creation failed\.$/)])
  }
})
