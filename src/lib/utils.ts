import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
})

const shortDateFormatter = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
})

const shortDateTimeFormatter = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
})

export function formatCurrency(value: number) {
  return inrFormatter.format(value)
}

export function formatDate(value: Date | string | number) {
  return shortDateFormatter.format(new Date(value))
}

export function formatDateTime(value: Date | string | number) {
  return shortDateTimeFormatter.format(new Date(value))
}

export function formatOptionalText(value: string | null | undefined, fallback = "—") {
  const normalized = value?.trim()
  return normalized ? normalized : fallback
}
