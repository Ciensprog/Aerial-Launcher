import type { ComponentPropsWithoutRef, ReactNode } from 'react'

import * as PopoverPrimitive from '@radix-ui/react-popover'
import { useEffect, useRef, useState } from 'react'

import { cn } from '../../../lib/utils'

/**
 * Small "?" button that shows an explanation on hover (or click).
 * The bubble is portaled to <body>, so it is never clipped by the main
 * scroll area and always sits above the sidebar.
 */
export function InfoTip({
  children,
  label,
  side = 'bottom',
  align = 'end',
  className,
  triggerClassName,
}: {
  children: ReactNode
  label: string
  side?: ComponentPropsWithoutRef<typeof PopoverPrimitive.Content>['side']
  align?: ComponentPropsWithoutRef<typeof PopoverPrimitive.Content>['align']
  className?: string
  triggerClassName?: string
}) {
  const [open, setOpen] = useState(false)
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const cancelClose = () => {
    if (closeTimer.current) {
      clearTimeout(closeTimer.current)
      closeTimer.current = null
    }
  }
  const show = () => {
    cancelClose()
    setOpen(true)
  }
  const hideSoon = () => {
    cancelClose()
    closeTimer.current = setTimeout(() => setOpen(false), 120)
  }

  useEffect(() => cancelClose, [])

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
      <PopoverPrimitive.Trigger asChild>
        <button
          type="button"
          aria-label={label}
          onMouseEnter={show}
          onMouseLeave={hideSoon}
          onClick={(event) => {
            // Hover already opened it: a click should keep it open, not
            // toggle it closed. Clicking outside still closes it.
            event.preventDefault()
            show()
          }}
          className={cn(
            'inline-flex items-center justify-center shrink-0 size-5 rounded-full border border-muted-foreground/50 text-[11px] font-bold text-muted-foreground hover:text-foreground hover:border-foreground transition-colors cursor-pointer',
            triggerClassName
          )}
        >
          ?
        </button>
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          side={side}
          align={align}
          sideOffset={6}
          collisionPadding={8}
          onOpenAutoFocus={(event) => event.preventDefault()}
          onMouseEnter={show}
          onMouseLeave={hideSoon}
          className={cn(
            'z-[100] w-72 rounded-lg border bg-popover p-3.5 text-popover-foreground shadow-xl text-xs leading-relaxed outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0',
            className
          )}
        >
          {children}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  )
}
