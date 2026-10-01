// Shape returned by the public.daily_summary_data() RPC. Numeric columns come
// back as JSON numbers; the renderer still coerces with Number() defensively.

export type SummaryLocale = "en" | "hi" | "mr";

export type CountTotal = { count: number; total: number };

export type DailySummaryData = {
  sales: { count: number; total: number; paid: number; udhaar: number; discount: number; gst: number };
  items: { units: number; free_units: number; taxable: number; cost: number; profit: number };
  modes: { mode: string; count: number; total: number }[];
  top: { name: string; qty: number; free: number; amount: number }[];
  team: { name: string; count: number; total: number }[];
  peak: { hour: number; count: number; total: number } | null;
  biggest: { number: string; total: number; customer: string | null } | null;
  customers: { unique: number; walk_in: number; new: number };
  prev_day: CountTotal;
  prev_week: CountTotal;
  month: CountTotal;
  collected: number;
  returns: CountTotal;
  cancelled: CountTotal;
  expenses: number;
  low_stock: { count: number; items: { name: string; qty: number; reorder: number }[] };
  expiring: { count: number; items: { name: string; batch: string; expiry: string; qty: number }[] };
  expired_count: number;
};

// Everything needed to re-render an email later (stored as the log payload).
export type DailySummaryPayload = {
  data: DailySummaryData;
  meta: {
    storeName: string;
    reportDate: string; // YYYY-MM-DD (IST)
    periodStart: string; // ISO
    periodEnd: string; // ISO
    locale: SummaryLocale;
    isSample?: boolean;
  };
};
