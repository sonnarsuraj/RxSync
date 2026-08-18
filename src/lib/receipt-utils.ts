/**
 * Utility functions for Receipt Vouchers / जमा पावती.
 */

export function getIndianFinancialYearPeriod(date: Date | string | number): string {
  const d = new Date(date);
  const month = d.getMonth() + 1; // 1-12 (April is 4)
  const year = d.getFullYear();
  const fyStart = month >= 4 ? year : year - 1;
  const fyEnd = fyStart + 1;
  return `01-04-${fyStart} - 31-03-${fyEnd}`;
}

export function formatVoucherDate(date: Date | string | number): string {
  const d = new Date(date);
  const day = String(d.getDate()).padStart(2, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const year = d.getFullYear();
  return `${day}-${month}-${year}`;
}

export function formatVoucherTime(date: Date | string | number): string {
  const d = new Date(date);
  const hours = String(d.getHours()).padStart(2, "0");
  const minutes = String(d.getMinutes()).padStart(2, "0");
  const seconds = String(d.getSeconds()).padStart(2, "0");
  return `${hours}:${minutes}:${seconds}`;
}

export function getDayName(date: Date | string | number): string {
  const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  return days[new Date(date).getDay()];
}

export function formatVoucherNumber(txId: number | string, date?: Date | string | number): string {
  if (date) {
    const d = new Date(date);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    return `RCP-${y}${m}-${String(txId).padStart(4, "0")}`;
  }
  return `RCP-${String(txId).padStart(6, "0")}`;
}
