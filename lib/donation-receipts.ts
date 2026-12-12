import "server-only"

import type Stripe from "stripe"
import { isCampaignDonation, isCheckoutSessionId, paymentIntentRequestSchema } from "@/lib/donation-request"

const REQUIRED_CUSTOM_DONATION_RECEIPT_ENV_KEYS = [
  "RESEND_API_KEY",
  "RESEND_FROM_EMAIL",
  "STRIPE_WEBHOOK_SECRET",
] as const

interface CustomDonationReceiptConfigStatus {
  enabled: boolean
  missingEnvKeys: string[]
  ready: boolean
}

export function getCustomDonationReceiptConfigStatus(): CustomDonationReceiptConfigStatus {
  const enabled = process.env.ENABLE_CUSTOM_DONATION_RECEIPTS === "true"
  const missingEnvKeys = REQUIRED_CUSTOM_DONATION_RECEIPT_ENV_KEYS.filter((key) => !process.env[key]?.trim())

  return {
    enabled,
    missingEnvKeys,
    ready: enabled && missingEnvKeys.length === 0,
  }
}

export function isCustomReceiptSession(session: Stripe.Checkout.Session): boolean {
  return (
    session?.object === "checkout.session" &&
    isCheckoutSessionId(session.id) &&
    session.mode === "payment" &&
    session.status === "complete" &&
    session.payment_status === "paid" &&
    isCampaignDonation(session) &&
    session.metadata?.receipt_delivery === "resend" &&
    session.metadata.donation_currency === session.currency &&
    session.metadata.donation_amount_in_cents === String(session.amount_total) &&
    paymentIntentRequestSchema.safeParse({ amountInCents: session.amount_total }).success
  )
}
