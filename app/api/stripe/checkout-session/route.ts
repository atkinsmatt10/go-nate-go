import { NextResponse } from "next/server"
import {
  checkoutSessionRequestSchema,
  donationMetadata,
  isCampaignDonation,
  isCheckoutSessionId,
  isMissingStripeResource,
} from "@/lib/donation-request"
import { getCustomDonationReceiptConfigStatus } from "@/lib/donation-receipts"
import { getSiteOrigin, limitStripeRequests, readDonationJson } from "@/lib/request-security"
import { getStripeClient } from "@/lib/stripe"

const DONATION_DESCRIPTION =
  "Supports Team Nate the Great and CHOP childhood cancer care and research."
const RECEIPT_TEMPLATE_VERSION = "2026-03-21"

export async function POST(request: Request) {
  const body = await readDonationJson(request)
  if ("error" in body) return body.error

  const parsed = checkoutSessionRequestSchema.safeParse(body.data)
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Enter a donation between $1 and $10,000 and a valid email address." },
      { status: 400 },
    )
  }
  const { amountInCents, email: donorEmail } = parsed.data

  try {
    const stripe = getStripeClient()
    const siteOrigin = getSiteOrigin(request)
    const customDonationReceiptConfig = getCustomDonationReceiptConfigStatus()
    const metadata = {
      ...donationMetadata,
      donation_amount_in_cents: String(amountInCents),
      donation_currency: "usd",
      receipt_template_version: RECEIPT_TEMPLATE_VERSION,
      receipt_delivery: customDonationReceiptConfig.ready ? "resend" : "stripe",
    }

    if (customDonationReceiptConfig.enabled && !customDonationReceiptConfig.ready) {
      console.warn(
        "ENABLE_CUSTOM_DONATION_RECEIPTS is true, but required config is missing. Falling back to Stripe receipts.",
        {
          missingEnvKeys: customDonationReceiptConfig.missingEnvKeys,
        },
      )
    }

    const checkoutSession = await stripe.checkout.sessions.create({
      ui_mode: "custom",
      mode: "payment",
      billing_address_collection: "auto",
      currency: "usd",
      customer_creation: "if_required",
      customer_email: donorEmail,
      metadata,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            product_data: {
              name: "Donation to Team Nate the Great",
              description: DONATION_DESCRIPTION,
            },
            unit_amount: amountInCents,
          },
        },
      ],
      payment_intent_data: {
        description: "Donation to Team Nate the Great",
        metadata,
        receipt_email: customDonationReceiptConfig.ready ? undefined : donorEmail,
      },
      return_url: `${siteOrigin}/donate/return?session_id={CHECKOUT_SESSION_ID}`,
    })

    if (!checkoutSession.client_secret) {
      return NextResponse.json(
        { error: "Unable to create checkout session" },
        { status: 500 },
      )
    }

    return NextResponse.json({
      clientSecret: checkoutSession.client_secret,
      sessionId: checkoutSession.id,
    })
  } catch {
    console.error("Stripe checkout session creation failed.")
    return NextResponse.json(
      { error: "Unable to initialize donation checkout" },
      { status: 500 },
    )
  }
}

function sessionNotFound() {
  return NextResponse.json({ error: "Checkout session not found" }, { status: 404 })
}

export async function GET(request: Request) {
  const sessionIds = new URL(request.url).searchParams.getAll("session_id")
  const sessionId = sessionIds[0]

  if (sessionIds.length !== 1 || !isCheckoutSessionId(sessionId)) {
    return NextResponse.json({ error: "Invalid session_id" }, { status: 400 })
  }
  const limited = limitStripeRequests(request.headers, "read")
  if (limited) return limited

  try {
    const stripe = getStripeClient()
    const checkoutSession = await stripe.checkout.sessions.retrieve(sessionId)
    if (checkoutSession.mode !== "payment" || !isCampaignDonation(checkoutSession)) {
      return sessionNotFound()
    }

    return NextResponse.json({
      amountTotal: checkoutSession.amount_total,
      currency: checkoutSession.currency,
      id: checkoutSession.id,
      paymentStatus: checkoutSession.payment_status,
      status: checkoutSession.status,
    })
  } catch (error) {
    if (isMissingStripeResource(error)) return sessionNotFound()
    console.error("Stripe checkout session retrieval failed.")
    return NextResponse.json(
      { error: "Unable to retrieve checkout session" },
      { status: 500 },
    )
  }
}
