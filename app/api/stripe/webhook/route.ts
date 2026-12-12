import type Stripe from "stripe"
import { NextResponse } from "next/server"
import { getCustomDonationReceiptConfigStatus, isCustomReceiptSession } from "@/lib/donation-receipts"
import { sendDonationReceiptEmail } from "@/lib/email/send-donation-receipt"
import { readBoundedText } from "@/lib/request-security"
import { constructStripeEvent, getStripeClient } from "@/lib/stripe"

const MAX_WEBHOOK_BYTES = 512 * 1024

function ignored() {
  return NextResponse.json({ received: true, ignored: true })
}

export async function POST(request: Request): Promise<Response> {
  if (!getCustomDonationReceiptConfigStatus().ready) {
    return ignored()
  }

  const signature = request.headers.get("stripe-signature")
  if (!signature) {
    return NextResponse.json({ error: "Missing stripe-signature header" }, { status: 400 })
  }

  let event: Stripe.Event
  try {
    const payload = await readBoundedText(request, MAX_WEBHOOK_BYTES)
    event = constructStripeEvent(payload, signature)
  } catch {
    // Stripe verification errors can include the payload and signature.
    return NextResponse.json({ error: "Invalid webhook signature" }, { status: 400 })
  }

  if (event.type !== "checkout.session.completed" && event.type !== "checkout.session.async_payment_succeeded") {
    return ignored()
  }

  const session = event.data.object
  if (!isCustomReceiptSession(session) || session.livemode !== event.livemode) {
    return ignored()
  }

  try {
    const stripe = getStripeClient()
    const expandedSession = await stripe.checkout.sessions.retrieve(session.id, {
      expand: ["payment_intent.latest_charge"],
    })

    // Require the signed snapshot and the current Stripe record to agree.
    if (
      !isCustomReceiptSession(expandedSession) ||
      expandedSession.id !== session.id ||
      expandedSession.livemode !== session.livemode ||
      expandedSession.amount_total !== session.amount_total
    ) {
      return ignored()
    }

    const sent = await sendDonationReceiptEmail(expandedSession)
    return sent ? NextResponse.json({ received: true, handled: true }) : ignored()
  } catch {
    console.error("Stripe webhook receipt delivery failed.", { eventId: event.id })
    return NextResponse.json({ error: "Webhook handling failed" }, { status: 500 })
  }
}
