"use client"

import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { type HapticIntent, useHapticFeedback } from "@/hooks/use-haptic-feedback"

export interface ButtonPrimitiveProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  asChild?: boolean
  haptic?: HapticIntent | false
}

export const ButtonPrimitive = React.forwardRef<HTMLButtonElement, ButtonPrimitiveProps>(
  (
    { asChild = false, haptic = "medium", onClick, disabled, children, ...props },
    ref
  ) => {
    const { trigger } = useHapticFeedback()
    const Comp = asChild ? Slot : "button"
    // Flight may wrap a single server-provided child in a lazy boundary. Slot
    // needs its resolved element; leave invalid and multiple children to Slot.
    const slotChild = asChild && !React.isValidElement(children) && React.Children.count(children) === 1
      ? React.Children.toArray(children)[0]
      : children

    const handleClick = React.useCallback<React.MouseEventHandler<HTMLButtonElement>>(
      (event) => {
        if (!disabled && haptic !== false) {
          trigger(haptic)
        }

        onClick?.(event)
      },
      [disabled, haptic, onClick, trigger]
    )

    return (
      <Comp
        ref={ref}
        {...props}
        {...(!asChild ? { disabled } : {})}
        onClick={handleClick}
      >
        {slotChild}
      </Comp>
    )
  }
)
ButtonPrimitive.displayName = "ButtonPrimitive"
