import { cn } from "@/lib/utils"

/** The logo mark in black, white and grey (same drawing as public/favicon.svg); follows light/dark mode and the base color. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("shrink-0", className)} aria-hidden>
      <rect width="32" height="32" rx="8" className="fill-primary" />
      <path d="M11.4 11.5V9.9a4.6 4.6 0 0 1 9.2 0v1.6" fill="none" strokeWidth="2.4" className="stroke-primary-foreground" />
      <path d="M8.1 11h15.8a2 2 0 0 1 2 1.86l.76 11.1a3.2 3.2 0 0 1-3.2 3.44H8.54a3.2 3.2 0 0 1-3.2-3.44l.76-11.1A2 2 0 0 1 8.1 11z" className="fill-primary-foreground" />
      <path d="M9 13.9h4.6L16 19.21 13.7 24.3z" fillOpacity="0.5" className="fill-primary" />
      <path d="M23 13.9h-4.6l-4.7 10.4h4.6z" className="fill-primary" />
    </svg>
  )
}
