import { NextResponse } from "next/server"
import {
  donationMetadata,
  isCampaignDonation,
  isMissingStripeResource,
  isPaymentIntentId,
  paymentIntentRequestSchema,
} from "@/lib/donation-request"
import { limitStripeRequests, readDonationJson } from "@/lib/request-security"
import { getStripeClient } from "@/lib/stripe"

const DONATION_LABEL = "Donation to Team Nate the Great"

export async function POST(request: Request) {
  const body = await readDonationJson(request)
  if ("error" in body) return body.error

  const parsed = paymentIntentRequestSchema.safeParse(body.data)
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Enter a donation between $1 and $10,000." },
      { status: 400 },
    )
  }
  const { amountInCents } = parsed.data

  try {
    const stripe = getStripeClient()
    const paymentIntent = await stripe.paymentIntents.create({
      amount: amountInCents,
      currency: "usd",
      description: DONATION_LABEL,
      automatic_payment_methods: {
        enabled: true,
      },
      excluded_payment_method_types: ["amazon_pay"],
      metadata: donationMetadata,
    })

    if (!paymentIntent.client_secret) {
      return NextResponse.json(
        { error: "Unable to create payment intent" },
        { status: 500 },
      )
    }

    return NextResponse.json({
      clientSecret: paymentIntent.client_secret,
      paymentIntentId: paymentIntent.id,
    })
  } catch {
    console.error("Stripe payment intent creation failed.")
    return NextResponse.json(
      { error: "Unable to initialize donation payment" },
      { status: 500 },
    )
  }
}

function intentNotFound() {
  return NextResponse.json({ error: "Payment intent not found" }, { status: 404 })
}

export async function GET(request: Request) {
  const paymentIntentIds = new URL(request.url).searchParams.getAll("payment_intent")
  const paymentIntentId = paymentIntentIds[0]

  if (paymentIntentIds.length !== 1 || !isPaymentIntentId(paymentIntentId)) {
    return NextResponse.json({ error: "Invalid payment_intent" }, { status: 400 })
  }
  const limited = limitStripeRequests(request.headers, "read")
  if (limited) return limited

  try {
    const stripe = getStripeClient()
    const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId)
    if (!isCampaignDonation(paymentIntent)) return intentNotFound()

    return NextResponse.json({
      id: paymentIntent.id,
      status: paymentIntent.status,
      amount: paymentIntent.amount,
      currency: paymentIntent.currency,
      description: DONATION_LABEL,
    })
  } catch (error) {
    if (isMissingStripeResource(error)) return intentNotFound()
    console.error("Stripe payment intent retrieval failed.")
    return NextResponse.json(
      { error: "Unable to retrieve payment intent" },
      { status: 500 },
    )
  }
}
