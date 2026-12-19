"use client"

// Keep Link and Image behind the 404 boundary. Otherwise webpack also emits
// the homepage entry in the initial HTML of unrelated routes.
import Image from "next/image"
import Link from "next/link"
import { PageTransition } from "@/components/page-transition"
import nateShark from "@/public/nate shark.png"

export default function NotFound() {
  return (
    <PageTransition>
      <main className="flex min-h-dvh items-center justify-center bg-background text-foreground">
        <div className="container px-4 md:px-6">
          <div className="not-found-content mx-auto flex max-w-2xl flex-col items-center justify-center space-y-8 text-center">
            <h1 className="text-8xl font-bold text-primary md:text-9xl">404</h1>

            <Image
              src={nateShark.src}
              width={120}
              height={117}
              alt="Nate's shark mascot"
              className="h-auto drop-shadow-lg"
            />

            <h2 className="text-3xl font-bold text-foreground md:text-4xl">Page Not Found</h2>
            <p className="max-w-md text-lg leading-relaxed text-muted-foreground md:text-xl">
              Head home to follow Nate&apos;s story.
            </p>

            <div className="flex w-full max-w-sm flex-col gap-4">
              <Link
                href="/"
                prefetch={false}
                transitionTypes={["nav-back"]}
                className="inline-flex h-14 items-center justify-center rounded-lg bg-primary px-8 text-xl font-bold text-primary-foreground shadow-lg transition-[background-color,box-shadow,transform] duration-150 ease-snappy-out active:scale-[0.98] hover:bg-primary/90 hover:shadow-xl focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                Go Home
              </Link>

              {/* Open a fresh document with checkout-only script permissions. */}
              <a
                href="/donate"
                className="inline-flex h-14 items-center justify-center rounded-lg border-2 border-primary bg-transparent px-8 text-xl font-bold text-primary shadow-xs transition-[background-color,color,border-color,box-shadow,transform] duration-150 ease-snappy-out active:scale-[0.98] hover:bg-primary hover:text-primary-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                Donate
              </a>
            </div>

            <div className="flex flex-wrap justify-center gap-6 pt-4">
              <Link
                href="/#story"
                prefetch={false}
                className="text-primary hover:text-primary/80 transition-colors underline"
              >
                Read Nate&apos;s Story
              </Link>
              <Link
                href="/#shirt"
                prefetch={false}
                className="text-primary hover:text-primary/80 transition-colors underline"
              >
                Shop
              </Link>
            </div>
          </div>
        </div>
      </main>
    </PageTransition>
  )
}
