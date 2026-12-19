# Go Nate Go performance review

December 19, 2026 · Local production builds · Next.js 16.5.0, Webpack

## Result

The homepage kept its **100 mobile and 100 desktop** Lighthouse performance medians. Initial mobile transfer fell by 7,238 bytes (1.9%). The largest practical change for repeat visitors is that returning to unchanged campaign artwork no longer requires revalidation after four hours.

The baseline was `6c7dfba`, verified against the live Vercel deployment. The candidate was `f77dd3a`. All measurements below used local builds. Neither the production deployment nor the payment configuration changed.

| Homepage median | Mobile before | Mobile after | Desktop before | Desktop after |
|---|---:|---:|---:|---:|
| Performance | 100 | 100 | 100 | 100 |
| Accessibility / Best Practices / SEO | 100 / 96 / 100 | 100 / 96 / 100 | 100 / 96 / 100 | 100 / 96 / 100 |
| First contentful paint | 915 ms | 909 ms | 250 ms | 249 ms |
| Largest contentful paint | 1,440 ms | 1,434 ms | 370 ms | 369 ms |
| Total blocking time | 46.5 ms | 31.5 ms | 0 ms | 0 ms |
| Cumulative layout shift | 0 | 0 | 0 | 0 |
| Transferred bytes | 386,268 | 379,030 | 402,406 | 395,164 |
| Script transfer | 212,612 | 204,764 | 212,612 | 204,764 |

Three fresh Chrome sessions per profile per build, alternating the builds using Lighthouse 13.9.1 with the default mobile and desktop presets. The mobile baseline scores were 71, 100 and 100. The first run included 2.63 s of blocking while the machine was under load. All three candidate runs scored 100. Treat timing differences this small as inconclusive. The local Vercel analytics and Speed Insights requests returned 404 on both builds. Both paths returned 200 on the live domain. No scripts were disabled for Lighthouse.

## Changes and tradeoffs

- `dc6cb6b` resolves the fixed button styles on the server. The existing client primitive retains focus, links and haptics. The Tailwind class merger drops out of the homepage and payment return entry scripts. Homepage document transfer grows by 616 bytes on mobile, while script transfer falls by 7,848 bytes. This follows the [Next.js guidance on server and client boundaries](https://nextjs.org/docs/app/getting-started/server-and-client-components).
- `f77dd3a` uses [static image imports](https://nextjs.org/docs/app/api-reference/components/image#minimumcachettl) for five recurring graphics. Identical source files now generate versioned URLs. All 16 AVIF samples had matching SHA-256 hashes, dimensions and byte counts. Local responses went from `max-age=14400, must-revalidate` to `max-age=315360000, immutable`. The [Vercel image cache](https://vercel.com/docs/image-optimization) must be checked separately after a release. A fresh cache can avoid requests. An expired cache could previously have returned a small 304 response.

### Other routes

The following check sums the initial modern script files declared by the document, each compressed with gzip level 9. It excludes legacy polyfills, browser headers, scripts loaded on demand and third parties. This explains the difference from Lighthouse transfer totals.

| Route | Before | After | Change |
|---|---:|---:|---:|
| Home | 195,571 B | 187,739 B | −7,832 B |
| Donation | 172,061 B | 173,521 B | +1,460 B |
| Donation return | 159,454 B | 151,240 B | −8,214 B |
| Birthday | 169,828 B | 171,479 B | +1,651 B |
| 404 | 146,701 B | 147,135 B | +434 B |

The donation and birthday pages still need the class merger for dynamic controls and now load one more shared chunk. The added initial JavaScript is under 1% for each. Avoid changing checkout or carousel behavior to save those bytes. The next useful evidence would be repeat navigation on a hosted build.

## Verification

- Production build with a public test key, ESLint, TypeScript 7, TypeScript 6 compatibility and all 53 Playwright tests passed. Payment creation was intercepted. No real charge, session or receipt was made.
- Verified the CHOP and store destinations, video poster and player requests, keyboard and touch interaction, shark animation, social cards, carousel boundaries, no-script access and donation retry states. The donation endpoint still returned an ETag and `s-maxage=15, stale-while-revalidate=60`.
- Eleven full-page comparisons at 390 × 844 and 1440 × 900, plus 820 × 1180 for the home page, cover home, donation, return, birthday and 404. The largest difference was five pixels (0.00011%), below the 0.1% limit. These checks used reduced motion, the fallback birthday gallery and blocked external calls, including Stripe.js. Motion and simulated checkout were tested separately.

To repeat, install the frozen pnpm lockfile, set `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_site_review` for the build, run `pnpm build` and start with `pnpm start -H 127.0.0.1 -p 4403`. Run Lighthouse three times per profile on the homepage. Run `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm typecheck:compat` and `PLAYWRIGHT_USE_PRODUCTION=1 pnpm test` before release.
