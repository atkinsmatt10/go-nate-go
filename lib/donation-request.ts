import { z } from "zod"

const donationAmount = z.number().int().min(100).max(1_000_000)
export const donorEmailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email())

export const paymentIntentRequestSchema = z.object({ amountInCents: donationAmount })

export const checkoutSessionRequestSchema = paymentIntentRequestSchema.extend({
  email: donorEmailSchema,
})

export const donationMetadata = { campaign: "nate-the-great", type: "donation" } as const

// Receipt links carry object IDs. Never accept a Stripe client secret in their place.
export function isCheckoutSessionId(value: unknown): value is string {
  return typeof value === "string" && value.length <= 255 && /^cs_(?:test|live)_[a-zA-Z0-9]+$/.test(value)
}

export function isPaymentIntentId(value: unknown): value is string {
  return typeof value === "string" && value.length <= 255 && /^pi_[a-zA-Z0-9]+$/.test(value)
}

export function isCampaignDonation(payment: {
  currency: string | null
  metadata: Record<string, string> | null
}): boolean {
  return (
    payment.currency === "usd" &&
    payment.metadata?.campaign === donationMetadata.campaign &&
    payment.metadata.type === donationMetadata.type
  )
}

export function isMissingStripeResource(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (("code" in error && error.code === "resource_missing") ||
      ("statusCode" in error && error.statusCode === 404))
  )
}
