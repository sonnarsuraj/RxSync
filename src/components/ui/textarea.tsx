import * as React from "react"

import { cn } from "@/lib/utils"

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        // Deliberately no field-sizing-content: it sizes the box to the
        // content's unwrapped (max-content) width, which ignores
        // break-words/max-width entirely for a long unbroken token (e.g. a
        // signed URL's JWT) — live-verified this blows out the textarea to
        // 2000px+ regardless of w-full/max-w-full. Plain fixed-width
        // textareas (each caller already sets rows) wrap correctly and
        // scroll internally instead.
        "flex min-h-16 w-full max-w-full rounded-xl border border-input bg-muted/60 px-3 py-2.5 text-base break-words transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40",
        className
      )}
      {...props}
    />
  )
}

export { Textarea }
