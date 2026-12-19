import Image from "next/image"
import Link from "next/link"
import { headers } from "next/headers"
import { connection } from "next/server"
import { isCampaignDonation, isCheckoutSessionId, isMissingStripeResource, isPaymentIntentId } from "@/lib/donation-request"
import { limitStripeRequests } from "@/lib/request-security"
import { Suspense } from "react"
import { CheckCircle2, Clock3, LoaderCircle, ShieldAlert, XCircle } from "lucide-react"
import { PageTransition } from "@/components/page-transition"
import { Button } from "@/components/ui/button"
import { getStripeClient } from "@/lib/stripe"
import campaignLogo from "@/public/Nate-the-great-logo.png"
import nateShark from "@/public/nate shark.png"

interface DonateReturnPageProps {
  searchParams: Promise<{
    payment_intent?: string | string[]
    session_id?: string | string[]
  }>
}

interface ReturnPageState {
  title: string
  detail: string
  amountText: string
  iconVariant: "success" | "processing" | "warning" | "failure"
}

function formatAmount(amount: number, currency: string): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency.toUpperCase(),
  }).format(amount / 100)
}

function getDefaultReturnPageState(): ReturnPageState {
  return {
    title: "Donation Status",
    detail: "We couldn't confirm your payment status.",
    amountText: "",
    iconVariant: "warning",
  }
}

async function buildCheckoutSessionState(sessionId: string): Promise<ReturnPageState> {
  const stripe = getStripeClient()
  const checkoutSession = await stripe.checkout.sessions.retrieve(sessionId)
  if (checkoutSession.mode !== "payment" || !isCampaignDonation(checkoutSession)) return getDefaultReturnPageState()
  const amountText =
    checkoutSession.amount_total && checkoutSession.currency
      ? `Amount: ${formatAmount(checkoutSession.amount_total, checkoutSession.currency)}`
      : ""

  if (checkoutSession.status === "complete" && checkoutSession.payment_status === "paid") {
    return {
      title: "Donation Complete",
      detail: "Thank you for your donation. Your payment is complete.",
      amountText,
      iconVariant: "success",
    }
  }

  if (checkoutSession.status === "complete") {
    return {
      title: "Donation Processing",
      detail: "Your donation was submitted. Payment is still processing.",
      amountText,
      iconVariant: "processing",
    }
  }

  if (checkoutSession.status === "open") {
    return {
      title: "Donation Not Completed",
      detail: "Your payment has not been completed.",
      amountText,
      iconVariant: "failure",
    }
  }

  return {
    title: "Checkout Expired",
    detail: "Your checkout expired before payment was completed.",
    amountText,
    iconVariant: "failure",
  }
}

async function buildPaymentIntentState(paymentIntentId: string): Promise<ReturnPageState> {
  const stripe = getStripeClient()
  const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId)
  if (!isCampaignDonation(paymentIntent)) return getDefaultReturnPageState()
  const amountText = paymentIntent.amount
    ? `Amount: ${formatAmount(paymentIntent.amount, paymentIntent.currency)}`
    : ""

  if (paymentIntent.status === "succeeded") {
    return {
      title: "Donation Complete",
      detail: "Thank you for your donation. Your payment is complete.",
      amountText,
      iconVariant: "success",
    }
  }

  if (paymentIntent.status === "processing") {
    return {
      title: "Donation Processing",
      detail: "Your payment is still processing.",
      amountText,
      iconVariant: "processing",
    }
  }

  if (paymentIntent.status === "requires_action") {
    return {
      title: "Payment Verification Required",
      detail: "Your payment needs additional verification.",
      amountText,
      iconVariant: "warning",
    }
  }

  if (paymentIntent.status === "requires_payment_method") {
    return {
      title: "Payment Not Completed",
      detail: "A valid payment method is required to complete your donation.",
      amountText,
      iconVariant: "failure",
    }
  }

  if (paymentIntent.status === "canceled") {
    return {
      title: "Payment Canceled",
      detail: "Your payment was canceled.",
      amountText,
      iconVariant: "failure",
    }
  }

  return {
    title: "Donation Status",
    detail: "We couldn't confirm your payment status.",
    amountText,
    iconVariant: "warning",
  }
}

function DonateReturnLoading() {
  return (
    <main
      className="relative min-h-dvh overflow-hidden text-foreground"
      style={{
        background:
          "linear-gradient(140deg, #4bb8ba 0%, #345576 34%, #223b54 66%, #15283a 100%)",
      }}
    >
      <div className="relative mx-auto flex min-h-dvh w-full max-w-3xl items-center px-4 py-12 sm:px-6">
        <div
          className="w-full rounded-3xl border border-border bg-secondary p-6 shadow-2xl md:p-8"
          role="status"
        >
          <LoaderCircle
            aria-hidden="true"
            className="h-10 w-10 animate-spin text-primary motion-reduce:animate-none"
          />
          <h1 className="mt-6 text-3xl md:text-4xl">Checking Donation Status</h1>
          <p className="mt-3 text-base text-muted-foreground">
            Confirming your payment status with Stripe.
          </p>
        </div>
      </div>
    </main>
  )
}

export default function DonateReturnPage({ searchParams }: DonateReturnPageProps) {
  return (
    <PageTransition>
      <Suspense fallback={<DonateReturnLoading />}>
        <DonationReturnStatus searchParams={searchParams} />
      </Suspense>
    </PageTransition>
  )
}

async function DonationReturnStatus({ searchParams }: DonateReturnPageProps) {
  // The limiter and Stripe SDK read the clock. Skip runtime prerendering too.
  await connection()
  const { session_id: sessionId, payment_intent: paymentIntentId } = await searchParams
  let returnPageState = getDefaultReturnPageState()

  if (!sessionId && !paymentIntentId) {
    returnPageState.detail = "This link is missing the details needed to check your donation."
  } else if (limitStripeRequests(await headers(), "read")) {
    returnPageState.detail = "Please wait a minute before checking your donation again."
  } else {
    try {
      if (paymentIntentId === undefined && isCheckoutSessionId(sessionId)) {
        returnPageState = await buildCheckoutSessionState(sessionId)
      } else if (sessionId === undefined && isPaymentIntentId(paymentIntentId)) {
        returnPageState = await buildPaymentIntentState(paymentIntentId)
      }
    } catch (error) {
      if (!isMissingStripeResource(error)) returnPageState.detail = "Unable to load donation status from Stripe."
    }
  }

  const icon =
    returnPageState.iconVariant === "success" ? (
      <CheckCircle2 className="h-10 w-10 text-primary" />
    ) : returnPageState.iconVariant === "processing" ? (
      <Clock3 className="h-10 w-10 text-primary" />
    ) : returnPageState.iconVariant === "failure" ? (
      <XCircle className="h-10 w-10 text-destructive" />
    ) : (
      <ShieldAlert className="h-10 w-10 text-primary" />
    )

  return (
    <main
      className="relative min-h-dvh overflow-hidden text-foreground"
      style={{
        background:
          "linear-gradient(140deg, #4bb8ba 0%, #345576 34%, #223b54 66%, #15283a 100%)",
      }}
    >
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -left-24 top-0 h-72 w-72 rounded-full bg-primary/20 blur-3xl" />
        <div className="absolute -right-20 bottom-0 h-72 w-72 rounded-full bg-primary/15 blur-3xl" />
      </div>
      <div
        className="pointer-events-none absolute inset-0 opacity-45 mix-blend-soft-light"
        style={{
          backgroundImage:
            "radial-gradient(circle at 16% 10%, rgba(255,255,255,0.24), transparent 36%), radial-gradient(circle at 86% 4%, rgba(66,168,169,0.3), transparent 38%), repeating-radial-gradient(circle at 0 0, rgba(255,255,255,0.12) 0px, rgba(255,255,255,0.12) 1px, rgba(0,0,0,0.1) 1px, rgba(0,0,0,0.1) 2px, transparent 2px, transparent 4px)",
          backgroundSize: "auto, auto, 6px 6px",
        }}
      />

      <div className="relative mx-auto flex min-h-dvh w-full max-w-3xl items-center px-4 py-12 sm:px-6">
        <div className="w-full rounded-3xl border border-border bg-secondary p-6 shadow-2xl md:p-8">
          <div className="mb-6 flex items-start justify-between gap-4">
            <div className="space-y-3">
              <Image
                src={campaignLogo.src}
                alt="Nate the Great"
                width={5971}
                height={2238}
                sizes="(min-width: 640px) 165px, 130px"
                className="h-auto w-[130px] sm:w-[165px]"
              />
              {icon}
            </div>
            <Image
              src={nateShark.src}
              alt="Nate shark"
              width={5153}
              height={5020}
              sizes="(min-width: 640px) 64px, 56px"
              className="h-auto w-14 sm:w-16"
            />
          </div>

          <h1 className="text-3xl md:text-4xl">{returnPageState.title}</h1>
          <p className="mt-3 text-base text-muted-foreground">{returnPageState.detail}</p>
          {returnPageState.amountText ? (
            <p className="mt-2 text-lg text-foreground">{returnPageState.amountText}</p>
          ) : null}

          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Button
              asChild
              size="lg"
              className="h-11 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90"
            >
              <Link href="/donate" prefetch={false} transitionTypes={["nav-back"]}>
                Back to Donation Page
              </Link>
            </Button>
            <Button
              asChild
              size="lg"
              variant="outline"
              className="h-11 rounded-xl border-border bg-background/40 hover:bg-background/70"
            >
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- Reload to restore the campaign document’s media policy. */}
              <a href="/">Back Home</a>
            </Button>
          </div>
        </div>
      </div>
    </main>
  )
}
