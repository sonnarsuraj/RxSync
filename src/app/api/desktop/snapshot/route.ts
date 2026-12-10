import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { getAccountAccessBlock } from "@/lib/auth/account-access";
import { todayKeyIST } from "@/lib/date-utils";

export const dynamic = "force-dynamic";

export async function GET() {
  const serverTime = new Date().toISOString();
  const profile = await getCurrentProfile(true);

  if (!profile || !profile.is_active || !profile.store_id) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const supabase = await createClient();
  const { data: store, error: storeErr } = await supabase
    .from("stores")
    .select(
      "id, name, phone, address, gstin, drug_license_no, invoice_title, invoice_footer_text, invoice_notes, upi_vpa, upi_payee_name, is_active, subscription_status, plan, trial_ends_at, paid_until",
    )
    .eq("id", profile.store_id)
    .maybeSingle();

  if (storeErr || !store) {
    return NextResponse.json({ error: "storeNotFound" }, { status: 404 });
  }

  const blockReason = getAccountAccessBlock(store);
  const canBill =
    blockReason === null &&
    (profile.role === "owner" || profile.role === "pharmacist" || profile.role === "staff");

  if (!canBill) {
    return NextResponse.json(
      { error: "billingBlocked", reason: blockReason ?? "role" },
      { status: 403 },
    );
  }

  const todayIst = todayKeyIST();

  const [medicinesRes, batchesRes, customersRes] = await Promise.all([
    fetchAllRows((from, to) =>
      supabase
        .from("medicines")
        .select(
          "id, name, generic_name, company, unit_label, pack_size, secondary_pack_size, secondary_unit_label, selling_price, gst_percent, hsn_code, drug_schedule, prescription_required, barcode, rack_location",
        )
        .eq("store_id", profile.store_id!)
        .eq("is_active", true)
        .order("id")
        .range(from, to),
    ),
    fetchAllRows((from, to) =>
      supabase
        .from("medicine_batches")
        .select("id, medicine_id, batch_no, expiry_date, mrp, purchase_price, quantity_on_hand")
        .eq("store_id", profile.store_id!)
        .gt("quantity_on_hand", 0)
        .gte("expiry_date", todayIst)
        .order("expiry_date", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to),
    ),
    supabase
      .from("customers")
      .select("id, name, phone, credit_balance, credit_limit")
      .eq("store_id", profile.store_id!)
      .eq("is_active", true)
      .order("id", { ascending: false })
      .limit(2000),
  ]);

  if (medicinesRes.error || batchesRes.error || customersRes.error) {
    return NextResponse.json({ error: "snapshotFailed" }, { status: 500 });
  }

  return NextResponse.json(
    {
      store: {
        id: store.id,
        name: store.name,
        phone: store.phone,
        address: store.address,
        gstin: store.gstin,
        drugLicenseNo: store.drug_license_no,
        invoiceTitle: store.invoice_title,
        invoiceFooterText: store.invoice_footer_text,
        invoiceNotes: store.invoice_notes,
        upiVpa: store.upi_vpa,
        upiPayeeName: store.upi_payee_name,
        stateCode: store.gstin ? store.gstin.slice(0, 2) : null,
      },
      medicines: medicinesRes.data ?? [],
      batches: batchesRes.data ?? [],
      customers: customersRes.data ?? [],
      user: {
        id: profile.id,
        name: profile.full_name,
        role: profile.role,
        canBill: true,
        canSellBelowCost: profile.role !== "staff",
      },
      account: {
        status: store.subscription_status,
        trialEndsAt: store.trial_ends_at,
        checkedAt: serverTime,
      },
      snapshotAt: serverTime,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
