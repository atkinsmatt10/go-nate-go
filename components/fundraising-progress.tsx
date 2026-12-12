"use client"

import type { JSX } from "react"
import { useEffect, useRef, useState } from "react"
import type { Format } from "@number-flow/react"
import { useInView } from "motion/react"
import Image from "next/image"
import Link from "next/link"
import useSWR from "swr"

import { Button } from "@/components/ui/button"
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion"
import { type DonationProgressData } from "@/lib/donation-progress"

interface FundraisingProgressProps {
  initialData?: DonationProgressData
}

const RAISED_CLASS = "font-[family-name:var(--font-lilita-one)] text-[clamp(3.8rem,17vw,8rem)] leading-[0.85] tracking-[-0.035em] text-primary tabular-nums [--number-flow-mask-height:0.14em]"
const COUNT_FORMATTER = new Intl.NumberFormat("en-US")
const NUMBER_FORMAT: Format = {
  maximumFractionDigits: 0,
  useGrouping: true,
}
const CURRENCY_FORMATTER = new Intl.NumberFormat("en-US", {
  currency: "USD",
  maximumFractionDigits: 0,
  style: "currency",
})

async function fetchDonationProgress(url: string): Promise<DonationProgressData> {
  const response = await fetch(url, { signal: AbortSignal.timeout(8_000) })

  if (!response.ok) {
    throw new Error(`Donation API request failed with status ${response.status}`)
  }

  return response.json() as Promise<DonationProgressData>
}

function getProgressPercentage(raised: number, goal: number): number {
  if (goal <= 0) {
    return 0
  }

  return Math.min(Math.max((raised / goal) * 100, 0), 100)
}

function getDonationStatusMessage(hasError: boolean, isLoading: boolean, data?: DonationProgressData): string {
  if (!data) return "Live total temporarily unavailable. You can still donate directly to CHOP."
  if (hasError || data.stale) {
    const updated = new Intl.DateTimeFormat("en-US", {
      month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
      timeZone: "America/New_York", timeZoneName: "short",
    }).format(new Date(data.lastUpdated))
    return `Showing the last confirmed total from ${updated}. Live updates are temporarily unavailable.`
  }
  return isLoading ? "Updating fundraising total…" : "Fundraising total updated."
}

export function FundraisingProgress({ initialData }: FundraisingProgressProps = {}): JSX.Element {
  const sectionRef = useRef<HTMLElement | null>(null)
  const isInView = useInView(sectionRef, { amount: 0.25 })
  const prefersReducedMotion = usePrefersReducedMotion()
  const nearViewport = useInView(sectionRef, { once: true, margin: "200px 0px" })
  const [NumberFlow, setNumberFlow] = useState<typeof import("@number-flow/react").default>()

  // The streamed totals are immediately readable without the optional digit animation.
  useEffect(() => {
    if (!nearViewport || prefersReducedMotion || NumberFlow) return
    let active = true
    void import("@number-flow/react").then(({ default: component }) => {
      if (active) setNumberFlow(() => component)
    }).catch(() => {
      // Keep rendering the formatted values, including subsequent SWR updates.
    })
    return () => { active = false }
  }, [nearViewport, prefersReducedMotion, NumberFlow])

  const { data, error, isLoading, mutate } = useSWR<DonationProgressData, Error>(
    "/api/donations",
    fetchDonationProgress,
    {
      fallbackData: initialData,
      refreshInterval: isInView ? 15_000 : 0,
      revalidateOnMount: false,
      isPaused: () => !isInView,
      errorRetryCount: 2,
      errorRetryInterval: 15_000,
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
    },
  )

  useEffect(() => {
    if (isInView) void mutate()
  }, [isInView, mutate])

  const raised = Math.max(Math.round(data?.total ?? 0), 0)
  const goal = Math.max(Math.round(data?.goal ?? 30_000), 0)
  const numDonations = Math.max(Math.round(data?.numDonations ?? 0), 0)
  const raisedText = CURRENCY_FORMATTER.format(raised)
  const hasError = error !== undefined
  const progressPercentage = getProgressPercentage(raised, goal)
  const sharkPosition = `clamp(var(--shark-half-size), ${progressPercentage}%, calc(100% - var(--shark-half-size)))`
  const progressTransition = {
    transitionDuration: prefersReducedMotion ? "0ms" : "900ms",
    transitionTimingFunction: "cubic-bezier(0.23, 1, 0.32, 1)",
  }
  const donationStatusMessage = getDonationStatusMessage(hasError, isLoading, data)

  return (
    <section ref={sectionRef} id="donate" className="w-full bg-background py-24 sm:py-28 lg:py-36">
      <div className="container px-4 md:px-6">
        <div className="mx-auto flex max-w-5xl flex-col items-center text-center">
          <header>
            <p className="text-sm font-bold uppercase tracking-[0.24em] text-primary">
              Fundraising for CHOP
            </p>
            <h2 className="mt-5 text-5xl leading-[0.95] tracking-tight text-foreground sm:text-6xl lg:text-7xl">
              For the Next Child
            </h2>
            <p className="mx-auto mt-7 max-w-4xl text-lg leading-8 text-muted-foreground md:text-xl md:leading-9">
              CHOP saved Nate&apos;s life. We&apos;re raising money for childhood cancer care and research
              so more families can share our hope.
            </p>
          </header>

          <div className="mt-14 flex w-full flex-col items-center justify-center gap-4 lg:mt-16 lg:flex-row lg:items-end lg:gap-8">
            {!data ? (
              <span className="text-7xl text-primary" aria-label="Total unavailable">—</span>
            ) : NumberFlow ? (
              <NumberFlow
                aria-label={`${raisedText} raised`}
                className={RAISED_CLASS}
                locales="en-US"
                format={NUMBER_FORMAT}
                isolate
                opacityTiming={{ duration: 220, easing: "ease-out" }}
                prefix="$"
                spinTiming={{ duration: 700, easing: "cubic-bezier(0.23, 1, 0.32, 1)" }}
                transformTiming={{ duration: 700, easing: "cubic-bezier(0.23, 1, 0.32, 1)" }}
                value={raised}
                animated={!prefersReducedMotion}
              />
            ) : (
              <span role="img" aria-label={`${raisedText} raised`} className={RAISED_CLASS}>{raisedText}</span>
            )}
            <p className="text-xl font-bold text-foreground sm:text-2xl lg:pb-3 lg:text-3xl">
              raised of {CURRENCY_FORMATTER.format(goal)}
            </p>
          </div>

          <div className="mt-12 w-full max-w-4xl sm:mt-14">
            <div className="relative pt-16 sm:pt-20">
              <div
                aria-hidden="true"
                className="absolute top-0 z-10 h-20 w-20 -translate-x-1/2 [--shark-half-size:2.5rem] drop-shadow-[0_12px_18px_rgb(20_43_64_/_28%)] sm:h-24 sm:w-24 sm:[--shark-half-size:3rem]"
                style={{ left: sharkPosition, transitionProperty: "left", ...progressTransition }}
              >
                <Image src="/nate shark.png" alt="" fill className="object-contain object-bottom" sizes="96px" />
              </div>

              <div
                role="progressbar"
                aria-label="Fundraising progress"
                aria-valuemax={goal}
                aria-valuemin={0}
                aria-valuenow={data ? Math.min(raised, goal) : undefined}
                aria-valuetext={data ? `${raisedText} raised of ${CURRENCY_FORMATTER.format(goal)}` : "Total temporarily unavailable"}
                className="relative h-6 overflow-hidden rounded-full border border-white/25 bg-secondary/65 shadow-inner"
              >
                <div
                  className="h-full rounded-full bg-primary"
                  style={{
                    width: `${progressPercentage}%`,
                    transitionProperty: "width",
                    ...progressTransition,
                    backgroundImage:
                      "repeating-linear-gradient(130deg, rgb(255 255 255 / 0.03) 0 18px, rgb(255 255 255 / 0.15) 18px 36px)",
                  }}
                />
              </div>
            </div>

            <div className="mt-3 flex justify-between text-sm font-bold text-foreground sm:text-base">
              <span>$0</span>
              <span>{CURRENCY_FORMATTER.format(goal)}</span>
            </div>
          </div>

          <div className="mt-10 inline-flex flex-wrap items-baseline justify-center gap-x-2 rounded-full border border-white/20 bg-background/20 px-6 py-3 text-base text-muted-foreground shadow-[0_12px_30px_rgb(20_43_64_/_10%)] sm:text-lg">
            <span className="font-bold text-primary">
              {!data ? "— " : NumberFlow ? (
                <NumberFlow
                  aria-label={`${numDonations} donations`}
                  locales="en-US"
                  format={NUMBER_FORMAT}
                  value={numDonations}
                  animated={!prefersReducedMotion}
                />
              ) : (
                <span role="img" aria-label={`${numDonations} donations`}>{COUNT_FORMATTER.format(numDonations)}</span>
              )}
              <span aria-hidden="true"> donations</span>
            </span>
          </div>

          <p className={hasError || data?.stale || !data ? "mt-4 text-sm text-muted-foreground" : "sr-only"} role="status">
            {donationStatusMessage}
          </p>

          <Button
            asChild
            size="lg"
            className="mt-10 h-16 rounded-[18px] px-10 text-lg font-bold shadow-[0_16px_32px_rgb(20_43_64_/_20%)] transition-[box-shadow,transform] duration-150 ease-snappy-out hover:shadow-[0_20px_38px_rgb(20_43_64_/_28%)] active:scale-[0.98] sm:text-xl"
          >
            <Link href="https://chop.donordrive.com/teams/nate-the-great/donate" prefetch={false}>Donate to CHOP</Link>
          </Button>
        </div>
      </div>
    </section>
  )
}
