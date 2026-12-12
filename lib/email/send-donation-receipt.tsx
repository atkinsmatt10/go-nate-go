import "server-only"
import { createHash } from "node:crypto"
import type Stripe from "stripe"
import { DonationReceiptEmail } from "@/components/emails/donation-receipt-email"
import { donorEmailSchema } from "@/lib/donation-request"
import { getSiteOrigin } from "@/lib/request-security"
import { getResendClient, getResendFromEmail, getResendReplyToEmail } from "@/lib/resend"

const DONATION_LABEL = "Donation to Team Nate the Great"
const DONOR_SUPPORT_EMAIL = "donations@gonatego.com"

export async function sendDonationReceiptEmail(session: Stripe.Checkout.Session): Promise<boolean> {
  const recipient = donorEmailSchema.safeParse(session.customer_details?.email ?? session.customer_email)
  if (!recipient.success) {
    console.warn("Skipping donation receipt because Stripe did not provide a valid customer email.")
    return false
  }
  const recipientEmail = recipient.data

  const paymentIntent =
    typeof session.payment_intent === "string" || !session.payment_intent
      ? null
      : session.payment_intent
  const latestCharge =
    !paymentIntent || typeof paymentIntent.latest_charge === "string" || !paymentIntent.latest_charge
      ? null
      : paymentIntent.latest_charge

  const amountText = formatAmount(session.amount_total, session.currency)
  const receiptNumberText = formatReceiptNumber(latestCharge?.receipt_number)
  const paidAt = new Date((latestCharge?.created ?? session.created) * 1000)
  const { dateText: donationDateText, timeText: donationTimeText } = formatDateAndTime(paidAt)
  const paymentMethodText = formatPaymentMethod(latestCharge)
  const siteOrigin = getSiteOrigin()
  const statusPageUrl = `${siteOrigin}/donate/return?session_id=${encodeURIComponent(session.id)}`
  const replyToEmail = getReplyToEmail()
  const resend = getResendClient()
  const subjectPrefix = session.livemode ? "" : "[Test] "

  const { error } = await resend.emails.send(
    {
      from: getResendFromEmail(),
      to: recipientEmail,
      replyTo: replyToEmail,
      subject: `${subjectPrefix}Your Go Nate Go donation receipt`,
      react: (
        <DonationReceiptEmail
          amountText={amountText}
          donationDateText={donationDateText}
          donationLabel={DONATION_LABEL}
          paymentMethodText={paymentMethodText}
          receiptNumberText={receiptNumberText}
          recipientEmail={recipientEmail}
          siteOrigin={siteOrigin}
          supportEmail={DONOR_SUPPORT_EMAIL}
        />
      ),
      text: buildPlainTextReceipt({
        amountText,
        donationDateText,
        donationTimeText,
        donationLabel: DONATION_LABEL,
        paymentMethodText,
        receiptNumberText,
        recipientEmail,
        statusPageUrl,
        supportEmail: DONOR_SUPPORT_EMAIL,
      }),
      tags: [
        { name: "category", value: "donation_receipt" },
        { name: "campaign", value: "nate-the-great" },
      ],
    },
    {
      // A completed session and an async success may describe the same donation.
      idempotencyKey: `stripe-receipt:${createHash("sha256").update(session.id).digest("hex")}`,
    },
  )

  if (error) {
    throw new Error("Resend could not send the donation receipt")
  }
  return true
}

function getReplyToEmail(): string {
  return getResendReplyToEmail() || DONOR_SUPPORT_EMAIL
}

function formatAmount(amountInCents: number | null, currency: string | null): string {
  if (!amountInCents || !currency) {
    return "Amount unavailable"
  }

  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency.toUpperCase(),
  }).format(amountInCents / 100)
}

function formatDateAndTime(date: Date): { dateText: string; timeText: string } {
  return {
    dateText: new Intl.DateTimeFormat("en-US", {
      dateStyle: "medium",
      timeZone: "America/New_York",
    }).format(date),
    timeText: new Intl.DateTimeFormat("en-US", {
      timeStyle: "medium",
      timeZone: "America/New_York",
    }).format(date),
  }
}

function formatPaymentMethod(charge: Stripe.Charge | null): string {
  if (!charge?.payment_method_details) {
    return "Payment method unavailable"
  }

  const { payment_method_details: paymentMethodDetails } = charge
  if (paymentMethodDetails.type === "card") {
    const wallet = paymentMethodDetails.card?.wallet?.type

    return wallet ? `Paid with ${formatWallet(wallet)}` : "Paid with Card"
  }

  return `Paid with ${formatLabel(paymentMethodDetails.type)}`
}

function formatWallet(wallet: string): string {
  if (wallet === "apple_pay") {
    return "Apple Pay"
  }

  if (wallet === "google_pay") {
    return "Google Pay"
  }

  return formatLabel(wallet)
}

function formatLabel(value: string): string {
  return value
    .split("_")
    .filter(Boolean)
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join(" ")
}

function formatReceiptNumber(receiptNumber: string | null | undefined): string | undefined {
  if (!receiptNumber?.trim()) {
    return undefined
  }

  return receiptNumber.startsWith("#") ? receiptNumber : `#${receiptNumber}`
}

interface PlainTextReceiptParams {
  amountText: string
  donationDateText: string
  donationLabel: string
  donationTimeText: string
  paymentMethodText: string
  receiptNumberText?: string
  recipientEmail: string
  statusPageUrl: string
  supportEmail: string
}

function buildPlainTextReceipt({
  amountText,
  donationDateText,
  donationLabel,
  donationTimeText,
  paymentMethodText,
  receiptNumberText,
  recipientEmail,
  statusPageUrl,
  supportEmail,
}: PlainTextReceiptParams): string {
  const donationForText = donationLabel.replace(/^Donation to /, "").trim() || donationLabel

  return [
    `Thank You For Showing Up For Nate`,
    ``,
    `Your gift supports Nate's fundraiser for CHOP childhood cancer care and research.`,
    ``,
    `Amount paid: ${amountText}`,
    `Payment method: ${paymentMethodText}`,
    receiptNumberText ? `Receipt number: ${receiptNumberText}` : null,
    ``,
    `Receipt details`,
    `Date: ${donationDateText}`,
    `Time: ${donationTimeText}`,
    `Donation for: ${donationForText}`,
    `Sent to: ${recipientEmail}`,
    `Total: ${amountText}`,
    ``,
    `Every Dollar Counts`,
    `100% of your donation goes directly to CHOP's childhood cancer care and research programs. Thank you for being part of Team Nate.`,
    ``,
    `Rep Team Nate!`,
    `Shop Nate the Great merch: https://shop.gonatego.com`,
    `Featured merch: Tee ($35), Crew ($55), Hat ($25)`,
    ``,
    `Questions about your donation?`,
    `Contact Nate the Great: ${supportEmail}`,
    `View in your browser: ${statusPageUrl}`,
    ``,
    `You're receiving this email because you made a donation to Nate the Great, which partners with Stripe to provide invoicing and payment processing.`,
  ].filter((line): line is string => Boolean(line)).join("\n")
}
