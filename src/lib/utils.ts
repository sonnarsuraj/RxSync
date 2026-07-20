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

const shortDateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "2-digit",
  year: "2-digit",
})

const shortDateTimeFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "2-digit",
  year: "2-digit",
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

export function numberToWords(num: number): string {
  if (num === 0) return "Zero";
  
  const a = [
    "", "One ", "Two ", "Three ", "Four ", "Five ", "Six ", "Seven ", "Eight ", "Nine ", "Ten ", 
    "Eleven ", "Twelve ", "Thirteen ", "Fourteen ", "Fifteen ", "Sixteen ", "Seventeen ", "Eighteen ", "Nineteen "
  ];
  const b = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  
  const inWords = (n: number): string => {
    let str = "";
    if (n > 99) {
      str += a[Math.floor(n / 100)] + "Hundred ";
      n = n % 100;
    }
    if (n > 19) {
      str += b[Math.floor(n / 10)] + " ";
      n = n % 10;
    }
    if (n > 0) {
      str += a[n];
    }
    return str;
  };

  let word = "";
  const integerPart = Math.floor(num);
  let temp = integerPart;

  if (temp > 9999999) {
    word += inWords(Math.floor(temp / 10000000)) + "Crore ";
    temp = temp % 10000000;
  }
  if (temp > 99999) {
    word += inWords(Math.floor(temp / 100000)) + "Lakh ";
    temp = temp % 100000;
  }
  if (temp > 999) {
    word += inWords(Math.floor(temp / 1000)) + "Thousand ";
    temp = temp % 1000;
  }
  word += inWords(temp);

  return "Rs. " + word.trim() + " only";
}
