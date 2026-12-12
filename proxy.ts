import { NextResponse, type NextRequest } from "next/server"
import { isCheckoutSessionId, isPaymentIntentId } from "@/lib/donation-request"
import { getSiteOrigin } from "@/lib/request-security"

// Stripe can append a client secret after additional authentication. Drop it
// before rendering, including from the URL serialized into the Next payload.
export function proxy(request: NextRequest) {
  const params = request.nextUrl.searchParams
  if (!params.has("payment_intent_client_secret") && !params.has("client_secret")) return

  const target = new URL("/donate/return", getSiteOrigin(request))
  const sessions = params.getAll("session_id")
  const intents = params.getAll("payment_intent")
  if (sessions.length === 1 && !intents.length && isCheckoutSessionId(sessions[0])) {
    target.searchParams.set("session_id", sessions[0])
  } else if (intents.length === 1 && !sessions.length && isPaymentIntentId(intents[0])) {
    target.searchParams.set("payment_intent", intents[0])
  }
  return NextResponse.redirect(target, {
    status: 303,
    headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" },
  })
}

export const config = { matcher: "/donate/return" }
