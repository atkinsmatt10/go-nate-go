import { Suspense, type JSX } from "react"
import type { Viewport } from "next"
import { connection } from "next/server"
import Link from "next/link"

import { CampaignMarquee } from "@/components/campaign-marquee"
import { HeroSection } from "@/components/hero-section"
import { NatesStory } from "@/components/nates-story"
import { FundraisingProgress } from "@/components/fundraising-progress"
import { SharingNatesStory } from "@/components/sharing-nates-story"
import { ShirtSection } from "@/components/shirt-section"
import { Footer } from "@/components/footer"
import { PageTransition } from "@/components/page-transition"
import { MotionProvider } from "@/components/motion-provider"
import { Button } from "@/components/ui/button"
import { getDonationProgress } from "@/lib/donations"

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: "#102f4a",
}

const donateLink = (
  <Button
    asChild
    size="lg"
    className="mt-10 h-16 rounded-[18px] px-10 text-lg font-bold shadow-[0_16px_32px_rgb(20_43_64_/_20%)] transition-[box-shadow,transform] duration-150 ease-snappy-out hover:shadow-[0_20px_38px_rgb(20_43_64_/_28%)] active:scale-[0.98] sm:text-xl"
  >
    <Link href="https://chop.donordrive.com/teams/nate-the-great/donate" prefetch={false}>Donate to CHOP</Link>
  </Button>
)

const shopLink = (
  <Button
    asChild
    size="lg"
    className="h-14 text-xl font-bold shadow-lg transition-[box-shadow,transform] duration-150 ease-snappy-out hover:shadow-xl"
  >
    <a
      href="https://shop.gonatego.com"
      target="_blank"
      rel="noopener noreferrer"
    >
      Shop Natey Shark
    </a>
  </Button>
)

async function LiveFundraisingProgress(): Promise<JSX.Element> {
  await connection()
  const initialData = await getDonationProgress()
  return <FundraisingProgress initialData={initialData} donateLink={donateLink} />
}

export default function Component(): JSX.Element {
  return (
    <PageTransition>
      <div className="home-page flex min-h-dvh flex-col bg-background text-foreground">
        <main className="flex-1">
          <HeroSection />
          <CampaignMarquee />
          <NatesStory />
          <MotionProvider>
            <Suspense fallback={<FundraisingProgress donateLink={donateLink} />}>
              <LiveFundraisingProgress />
            </Suspense>
            <ShirtSection shopLink={shopLink} />
            <SharingNatesStory />
          </MotionProvider>
        </main>
        <Footer />
      </div>
    </PageTransition>
  )
}
