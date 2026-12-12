# Go Nate Go performance comparison

December 11, 2026 · Next.js 16.5.0 · local production builds

Both versions use the same dependencies and Webpack configuration for bundling. The baseline is `6c9ef1dd4ec3ac67f1bacbd9af9037f92361fd89` from main. Each result is the median of three fresh mobile Chrome sessions, before → after. [All 30 trials](performance-runs.csv) include rendering, timing and error details.

| Page | Total KB | JavaScript KB | Less JS | Largest paint (ms) | Load event (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Home | 536.7 → 360.9 | 347.5 → 195.6 | 43.7% | 1,472 → 1,308 | 2,429 → 2,257 |
| Donate | 331.6 → 256.8 | 232.6 → 172.1 | 26.0% | 948 → 928 | 2,280 → 2,048 |
| Donation return | 324.4 → 251.4 | 218.3 → 159.5 | 26.9% | 924 → 860 | 1,863 → 1,728 |
| Birthday | 532.6 → 333.0 | 214.1 → 169.8 | 20.7% | 2,912 → 1,220 | 3,186 → 2,111 |
| 404 | 318.4 → 217.5 | 232.6 → 146.7 | 36.9% | 2,088 → 1,200 | 1,688 → 1,581 |

Sizes use decimal KB. Total includes encoded document and completed same-origin resource bodies through four seconds after the load event. JavaScript is the encoded subset, including completed asynchronous downloads. Largest Contentful Paint (LCP) measures when the largest visible element appeared. The load event and LCP can occur in either order.

Homepage JavaScript fell by 151.9 KB. The largest visible content appeared 164 ms sooner on home and 1,692 ms sooner on birthday. All five routes had zero median initial layout shift. Treat the smaller paint changes as directional. Checkout LCP ranged from 948 to 1,060 ms before and 920 to 1,040 ms after. The return page ranged from 912 to 952 ms before and 848 to 1,032 ms after.

The sum of time over 50 ms in long tasks after first paint fell from 173 to 103 ms on home, rose from 59 to 90 ms on checkout and rose from 0 to 39 ms on the 404. The 404 paints about a second earlier, so this window includes more startup work. This metric depends on the paint time and is only a lab approximation. Median tap to the second animation frame was similar on the shop carousel (46.8 → 46.2 ms) and the checkout amount buttons (46.9 → 45.1 ms). These samples do not establish a change in field INP.

## What changed

- **Shared CSS.** [Tailwind sources](../app/globals.css) now include the site and two active shadcn components. The Webpack stylesheet output went from two files totaling 115,490 bytes to one 74,738-byte file. Gzipping the files individually with Node’s default settings yields 19,447 → 13,491 bytes. [The import test](../tests/tailwind-sources.spec.ts) checks the component list, including dependencies of the two active components.
- **Home.** The original idle ocean downloaded three JavaScript files totaling 144,781 encoded bytes. Hover, focus, pointer down or activation now requests the 3D scene. Static SVG waves remain until it is ready. A cold tap can wait for the download, shows loading feedback and plays once. A separate desktop Chrome check recorded 38 WebGL draw calls on the original idle scene and zero on the optimized page before interaction. On focus the scene issued four ordinary draws and one instanced draw for 18 bubbles.
- **Media.** The mobile logo request moved from 1080 to 828 pixels. The story poster gets high priority and the player reuses the responsive poster URL. The shirt and social images have size hints matching their slots. Instagram and X widgets start near the individual card. An unavailable X script no longer collapses three reserved cards by 248 pixels each.
- **Fundraiser.** The page streams formatted totals, then loads the optional animated digits as the section approaches. The fallback stays current when that download fails. The DonorDrive alias, 15-second cache, ETags, stale data handling and visibility-based polling are unchanged.
- **Checkout, return and 404.** CSS handles the card hover and error page entrance, respecting reduced motion. The 404 client boundary keeps home-only scripts out of checkout. Secondary links no longer preload unrelated routes, so navigation may fetch them on click. Stripe.js remains on checkout. Neither return nor 404 attempted to fetch it in the final lab. The payment APIs and both return paths are unchanged.
- **Birthday.** Chrome requested a 960-pixel illustration instead of 1920 pixels. The carousel preserves all slide wrappers and accessibility announcements while mounting images for the selected slide and its loop neighbors. The local gallery sample used 240,443 → 97,360 image bytes.

## Next.js 16.5 review

I tested the [16.5 production analyzer](https://nextjs.org/blog/next-16-5) in a separate copy with `pnpm exec next build --turbopack --analyze` and `pnpm exec next analyze export --route /`. The export places the 537,358 bytes of emitted Three.js modules in the asynchronous scene group. That number measures uncompressed Turbopack output. The network figures above come from Chrome running Webpack.

| Final source, compressed document scripts | Webpack | Turbopack |
| --- | ---: | ---: |
| Home | 194,872 B | 205,645 B |
| Donate | 171,399 B | 181,422 B |
| Birthday | 169,136 B | 178,963 B |

These totals sum unique modern script references from each generated HTML file, gzipped individually at level 9. Webpack kept the smaller initial payloads. Cache Components and Partial Prefetching were already enabled. There are no `navigation()` boundaries for the new per-link navigation mode to expand. The measured problem was speculative route work. I kept the donation cache in place to preserve its tested stale-response behavior. [Durable cross-deployment cache keys](https://nextjs.org/docs/app/api-reference/directives/use-cache-remote) require Turbopack for the new behavior. Request Insights is a development diagnostic. The [16.5.1 patch](https://github.com/vercel/next.js/releases/tag/v16.5.1) covers documentation, Go tooling and Ubuntu installation, so the comparison keeps the package versions fixed.

### Why the stylesheet stays cacheable

Before narrowing the Tailwind sources, the optimized checkout and return pages showed a small LCP regression. Four additional alternating pairs confirmed the direction. I tested [experimental inline CSS](https://nextjs.org/docs/app/api-reference/config/next-config-js/inlineCss) on that intermediate build. It reduced cold checkout LCP from 988 to 488 ms, but added 20–39 KB to cold visits and pushed home load time from 2,274 to 2,446 ms.

With a primed browser cache, three alternating repeats per version on home showed 26.9 KB transferred with external styles versus 86.1 KB inline, and median load times of 314 versus 604 ms. The checkout document was reused on repeat visits in both cases. The final build uses a smaller external stylesheet. The table compares the original site with this final version. The inline experiment is excluded from those results.

## Reproduce

Use the same final copy of [the mobile harness](../scripts/measure-modernization.mjs) on both checkouts. Point it at the checkout containing the matching production build. Run the following in each checkout, one server at a time.

```sh
pnpm install --frozen-lockfile
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_site_review NODE_OPTIONS=--import=./scripts/benchmark-fixtures.mjs pnpm exec next build --webpack
NODE_OPTIONS=--import=./scripts/benchmark-fixtures.mjs pnpm exec next start --hostname localhost --port 3194
```

In a second terminal in that checkout, set `label` to `before` or `scoped`. Use a separate output directory for repeated experiments.

```sh
label=repeat
pnpm exec node scripts/measure-modernization.mjs --routes all --runs 1 --label "$label-warm"
pnpm exec node scripts/measure-modernization.mjs --routes all --runs 3 --label "$label"
```

Each route gets an excluded warm-up to populate the server image cache. Chrome 158.0.8127.109 runs on an Apple M1 with a 390 × 844 viewport, DPR 3, touch, normal motion, 4× CPU slowdown, 150 ms latency and 1.6 Mbps download. Each timed cold trial disables browser cache and blocks external requests. Both versions use the same donation fixture, an empty birthday photo feed to exercise local images, and the missing-details return state. The CSV records the expected blocked Stripe.js requests as page errors. Checkout, return and the 404 attempted to load Stripe.js before the changes. Only checkout did afterward. No live charge, Vercel deployment or real-user measurement was performed.

## Verification

Lint, TypeScript 7, the TypeScript 6 compatibility check, production builds and `git diff --check` passed. All 33 Playwright cases passed across the full run and a focused rerun. During the two-worker pass, 32 passed and the desktop merchandise swipe failed once. The trace showed a pause between the final move and mouse release. That test passed three consecutive times with the default single worker. No swipe thresholds changed. The six [optional loading scenarios](../scripts/verify-motion-loading.mjs) passed, including a simulated total updating to $15,000 of $30,000 with the animation code blocked and access to the donation link during a stalled download. Desktop and mobile screenshots were reviewed. The local comparison and raw results are stored in `output/modernization/` and excluded from deployment.
