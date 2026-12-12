import type { MotionProps, Transition, Variants } from "motion/react"

const MOTION_EASE_OUT = [0.23, 1, 0.32, 1] as const

interface RevealOptions {
  delay?: number
  distance?: number
  duration?: number
  margin?: string
}

export function getRevealProps(
  prefersReducedMotion: boolean,
  options: RevealOptions = {}
): Pick<MotionProps, "initial" | "whileInView" | "viewport" | "transition"> & { "data-motion-reveal": true } {
  const { delay = 0, distance = 18, duration = 0.28, margin = "-72px" } = options

  return prefersReducedMotion
    ? {
        "data-motion-reveal": true,
        initial: { opacity: 0 },
        whileInView: { opacity: 1 },
        viewport: { once: true, margin },
        transition: { duration: 0.18, delay },
      }
    : {
        "data-motion-reveal": true,
        initial: { opacity: 0, transform: `translate3d(0, ${distance}px, 0)` },
        whileInView: { opacity: 1, transform: "translate3d(0, 0, 0)" },
        viewport: { once: true, margin },
        transition: { duration, delay, ease: MOTION_EASE_OUT },
      }
}

export function getCarouselSlideVariants(
  prefersReducedMotion: boolean,
  distance = 56
): Variants {
  if (prefersReducedMotion) {
    return {
      enter: { opacity: 0 },
      center: { zIndex: 1, opacity: 1 },
      exit: { zIndex: 0, opacity: 0 },
    }
  }

  return {
    enter: (direction: number) => ({
      opacity: 0,
      x: direction > 0 ? distance : -distance,
      scale: 0.98,
    }),
    center: {
      zIndex: 1,
      opacity: 1,
      x: 0,
      scale: 1,
    },
    exit: (direction: number) => ({
      zIndex: 0,
      opacity: 0,
      x: direction < 0 ? distance : -distance,
      scale: 0.98,
    }),
  }
}

export const CAROUSEL_TRANSITION: Transition = {
  duration: 0.22,
  ease: MOTION_EASE_OUT,
}
