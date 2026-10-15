/**
 * Paid packages and what each one allows. Single source of truth for the landing
 * page, the admin payment dialog, the settings screens and the server-side checks —
 * the matching rules in SQL are `public.claim_session` (device caps) and the
 * `plan_term = '6m'` checks in migration 20261012120000.
 *
 * Both packages include every feature (billing, stock, GST, Udhaar, WhatsApp bills,
 * daily email...). Only two things differ: how many devices the OWNER login can use
 * at once, and whether staff/accountant logins can be created.
 */
export type PlanTerm = "6m" | "12m";

export const PLAN_TERMS: PlanTerm[] = ["6m", "12m"];

export const PLAN_MONTHS: Record<PlanTerm, number> = { "6m": 6, "12m": 12 };

/** Whole rupees. Prices end in 99 on purpose. While GST_PERCENT is 0 this is exactly what the customer pays. */
export const PLAN_PRICE: Record<PlanTerm, number> = { "6m": 3999, "12m": 5999 };

/**
 * GST on a subscription, in percent. Package prices above are BEFORE this. 0 while RxSync has no GST
 * registration (a business below the turnover threshold must not charge GST). Once registered, set it
 * to 18: checkout, receipts, admin dialog all follow. Re-check the landing/FAQ copy mentioning GST.
 */
export const GST_PERCENT = 0;

/** Package price plus GST, rounded to the nearest rupee: what the customer actually pays. */
export const withGst = (amount: number) => Math.round(amount * (1 + GST_PERCENT / 100));

/**
 * The least (in paise) a paid package may ever be activated for: its full price, or for the 12-month
 * package the full price minus the credit of a whole 6-month package (the biggest legitimate upgrade
 * credit). Enforced when a payment is activated, so no order, whatever created it, can buy a plan for ₹1.
 */
export const minimumChargePaise = (term: PlanTerm) =>
  withGst(PLAN_PRICE[term]) * 100 - (term === "12m" ? withGst(PLAN_PRICE["6m"]) * 100 : 0);

/** What the owner saves by taking the year instead of two 6-month packs. */
export const YEARLY_SAVING = PLAN_PRICE["6m"] * 2 - PLAN_PRICE["12m"];

/** Rough monthly revenue of one paying store, for admin dashboard estimates. */
export const MRR_PER_PRO = Math.round(PLAN_PRICE["12m"] / 12);

export const inr = (amount: number) => `₹${amount.toLocaleString("en-IN")}`;

export function isPlanTerm(value: unknown): value is PlanTerm {
  return value === "6m" || value === "12m";
}

export type PlanLimits = {
  /** Which package these limits come from: null = trial / manually granted / legacy (full access). */
  term: PlanTerm | null;
  /** Can the owner create staff / pharmacist / accountant logins? */
  staffLogins: boolean;
  /** Simultaneous sessions for the owner login, per device type. */
  ownerDesktop: number;
  ownerMobile: number;
  /** Every non-owner login (staff, pharmacist, accountant) gets exactly one session, any device. */
  memberSessions: 1;
};

type PlanStore = {
  plan: string;
  subscription_status: string;
  plan_term?: string | null;
};

/**
 * Only a paying store on an explicit 6-month package is restricted. Trials, Free,
 * manually granted Pro and every store that predates packages (plan_term NULL) keep
 * full access — nobody who already had more gets something taken away.
 */
export function getPlanLimits(store: PlanStore | null | undefined): PlanLimits {
  const sixMonth =
    !!store && store.subscription_status === "active" && store.plan === "pro" && store.plan_term === "6m";
  return {
    term: sixMonth ? "6m" : store && isPlanTerm(store.plan_term) ? store.plan_term : null,
    staffLogins: !sixMonth,
    ownerDesktop: sixMonth ? 1 : 2,
    ownerMobile: 1,
    memberSessions: 1,
  };
}

/** Total simultaneous owner logins: 2 on the 6-month package, 3 otherwise. */
export function ownerSessionTotal(limits: PlanLimits) {
  return limits.ownerDesktop + limits.ownerMobile;
}
