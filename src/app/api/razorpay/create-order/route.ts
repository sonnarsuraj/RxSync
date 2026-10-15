import { z } from "zod";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { createAdminClient } from "@/lib/supabase/admin";
import { getRazorpay } from "@/lib/razorpay";
import { GST_PERCENT } from "@/lib/plans";
import { getBillingState, isBlocked } from "@/lib/billing-quote";

// The amount is NEVER taken from the browser: the client only names a package ("6m" | "12m") and the
// price, credit and period are worked out here by getBillingState (lib/billing-quote.ts).
const bodySchema = z.object({ planTerm: z.enum(["6m", "12m"]) });

const MAX_ORDERS_PER_HOUR = 10;

export async function POST(request: Request) {
  const profile = await getCurrentProfile(true);
  if (!profile) return Response.json({ error: "Please sign in again." }, { status: 401 });
  // Only the owner of a real store pays for it. (Platform admins record payments by hand.)
  if (profile.role !== "owner" || !profile.store_id) {
    return Response.json({ error: "Only the store owner can pay for the subscription." }, { status: 403 });
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Choose a valid package." }, { status: 400 });
  const { planTerm } = parsed.data;

  const state = await getBillingState(profile.store_id);
  if (!state) return Response.json({ error: "Store not found." }, { status: 404 });

  // An admin-closed store must be reopened by the admin, not by paying online.
  if (state.locked) {
    return Response.json(
      { error: "This account was suspended by RxSync. Please contact support.rxsync@gmail.com." },
      { status: 403 },
    );
  }
  const quote = state.quotes[planTerm];
  if (isBlocked(quote)) {
    return Response.json(
      {
        error:
          quote.reason === "downgrade"
            ? "You are already on the 12-month plan. Extend it with another 12 months instead."
            : "Your plan has no expiry date, so there is nothing to pay.",
        code: quote.reason,
      },
      { status: 409 },
    );
  }
  if (quote.amountPaise < 100) return Response.json({ error: "Amount is below the minimum of ₹1." }, { status: 400 });

  const razorpay = getRazorpay();
  if (!razorpay) return Response.json({ error: "Online payments are not set up yet." }, { status: 503 });

  const admin = createAdminClient();
  const since = new Date(Date.now() - 3_600_000).toISOString();
  const { count } = await admin
    .from("razorpay_orders")
    .select("id", { count: "exact", head: true })
    .eq("store_id", profile.store_id)
    .gte("created_at", since);
  if ((count ?? 0) >= MAX_ORDERS_PER_HOUR) {
    return Response.json({ error: "Too many attempts. Please try again in a while." }, { status: 429 });
  }

  let order: { id: string };
  try {
    order = await razorpay.instance.orders.create({
      amount: quote.amountPaise,
      currency: "INR",
      receipt: `rx_${profile.store_id}_${Date.now()}`.slice(0, 40),
      notes: { store_id: String(profile.store_id), plan_term: planTerm, kind: quote.kind },
    });
  } catch (error) {
    const status = (error as { statusCode?: number }).statusCode;
    console.error("Razorpay order create failed", error);
    if (status === 401) return Response.json({ error: "Payment gateway authentication failed." }, { status: 401 });
    return Response.json({ error: "Could not start the payment. Please try again." }, { status: 500 });
  }

  const { error: insertError } = await admin.from("razorpay_orders").insert({
    razorpay_order_id: order.id,
    store_id: profile.store_id,
    user_id: profile.id,
    plan_term: planTerm,
    amount_paise: quote.amountPaise,
    gst_percent: GST_PERCENT,
    kind: quote.kind,
    list_paise: quote.listPaise,
    credit_paise: quote.creditPaise,
  });
  if (insertError) {
    console.error("razorpay_orders insert failed", insertError);
    return Response.json({ error: "Could not start the payment. Please try again." }, { status: 500 });
  }

  return Response.json({
    order_id: order.id,
    amount: quote.amountPaise,
    currency: "INR",
    key_id: razorpay.keyId,
    store_name: profile.store?.name ?? null,
  });
}
