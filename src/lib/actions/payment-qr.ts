"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { sendEmail } from "@/lib/email";
import { getAppBaseUrl } from "@/lib/app-url";
import { emailShell, esc } from "@/lib/email-ui";
import { isValidVpa, parseUpiQr, upiFromVpa } from "@/lib/upi";

// Owner-only "Payment QR on invoice". The browser reads the QR; the server
// re-parses the code itself (never trusts the client's parse) and saves via
// set_store_payment_qr, which re-checks the owner role and audit-logs the
// old -> new UPI ID. Every change also emails the owner(s): this setting
// decides where customers' money goes.

type Result = { error?: string };

const saveSchema = z.object({
  mode: z.enum(["due", "always"]),
  // Exactly one of: the scanned code, a typed UPI ID, or a cropped image.
  payload: z.string().trim().max(1024).optional(),
  vpa: z.string().trim().max(300).optional(),
  payeeName: z.string().trim().max(100).optional(),
  image: z
    .string()
    .max(300_000)
    .regex(/^data:image\/(png|jpeg|webp);base64,/)
    .optional(),
});

async function requireOwner() {
  const profile = await getCurrentProfile(true);
  return profile?.role === "owner" && profile.store_id ? profile : null;
}

export async function savePaymentQr(input: z.infer<typeof saveSchema>): Promise<Result> {
  const owner = await requireOwner();
  if (!owner) return { error: "notOwner" };
  const parsed = saveSchema.safeParse(input);
  if (!parsed.success) return { error: "invalid" };
  const d = parsed.data;

  let vpa: string | null = null;
  let payee: string | null = null;
  let payload: string | null = null;
  let signed = false;
  let image: string | null = null;

  if (d.payload) {
    const upi = parseUpiQr(d.payload);
    if (!upi) return { error: "notUpi" };
    ({ vpa, payeeName: payee, payload, signed } = upi);
    if (!payee && d.payeeName) payee = d.payeeName;
  } else if (d.vpa) {
    if (!isValidVpa(d.vpa)) return { error: "badVpa" };
    const upi = upiFromVpa(d.vpa, d.payeeName ?? null);
    ({ vpa, payeeName: payee, payload } = upi);
  } else if (d.image) {
    image = d.image;
  } else {
    return { error: "invalid" };
  }

  return persist(owner.store_id as number, { vpa, payee, payload, signed, image, mode: d.mode });
}

export async function setPaymentQrMode(mode: "due" | "always"): Promise<Result> {
  const owner = await requireOwner();
  if (!owner) return { error: "notOwner" };
  if (mode !== "due" && mode !== "always") return { error: "invalid" };
  const supabase = await createClient();
  const { data: s } = await supabase
    .from("stores")
    .select("upi_vpa, upi_payee_name, upi_qr_payload, upi_qr_signed, upi_qr_image")
    .eq("id", owner.store_id as number)
    .single<{ upi_vpa: string | null; upi_payee_name: string | null; upi_qr_payload: string | null; upi_qr_signed: boolean; upi_qr_image: string | null }>();
  if (!s) return { error: "saveFailed" };
  return persist(
    owner.store_id as number,
    { vpa: s.upi_vpa, payee: s.upi_payee_name, payload: s.upi_qr_payload, signed: s.upi_qr_signed, image: s.upi_qr_image, mode },
    { silent: true },
  );
}

export async function removePaymentQr(): Promise<Result> {
  const owner = await requireOwner();
  if (!owner) return { error: "notOwner" };
  return persist(owner.store_id as number, { vpa: null, payee: null, payload: null, signed: false, image: null, mode: "always" });
}

async function persist(
  storeId: number,
  v: { vpa: string | null; payee: string | null; payload: string | null; signed: boolean; image: string | null; mode: "due" | "always" },
  opts: { silent?: boolean } = {},
): Promise<Result> {
  const supabase = await createClient();
  const { data: before } = await supabase.from("stores").select("name, upi_vpa, upi_qr_image").eq("id", storeId).single<{ name: string; upi_vpa: string | null; upi_qr_image: string | null }>();

  const { error } = await supabase.rpc("set_store_payment_qr", {
    p_vpa: v.vpa,
    p_payee_name: v.payee,
    p_payload: v.payload,
    p_signed: v.signed,
    p_image: v.image,
    p_mode: v.mode,
  });
  if (error) return { error: "saveFailed" };

  revalidatePath("/dashboard/settings");
  const changedPayee = before && (before.upi_vpa !== v.vpa || Boolean(before.upi_qr_image) !== Boolean(v.image) || (v.image && before.upi_qr_image !== v.image));
  if (!opts.silent && before && changedPayee) await alertOwners(storeId, before.name, before.upi_vpa, v.vpa, Boolean(v.image));
  return {};
}

// Best-effort security email; a failure here must never block the save.
async function alertOwners(storeId: number, storeName: string, oldVpa: string | null, newVpa: string | null, isImage: boolean) {
  try {
    const admin = createAdminClient();
    const { data: owners } = await admin.from("profiles").select("id").eq("store_id", storeId).eq("role", "owner").eq("is_active", true);
    const emails: string[] = [];
    for (const o of owners ?? []) {
      const { data } = await admin.auth.admin.getUserById(o.id);
      if (data.user?.email && !data.user.email.endsWith("@example.com")) emails.push(data.user.email);
    }
    if (emails.length === 0) return;

    const now = new Date().toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
    const what = newVpa ? `UPI ID ${newVpa}` : isImage ? "an uploaded QR image" : "nothing (QR removed)";
    const was = oldVpa ? `UPI ID ${oldVpa}` : "no UPI ID";
    const subject = `Payment QR on your RxSync bills was changed`;
    const lines = [
      `The payment QR printed on ${storeName}'s invoices and receipts was changed on ${now} IST.`,
      `Before: ${was}. Now: ${what}.`,
      `If you made this change, no action is needed. If you did not, open Settings → Pharmacy Store now and correct it, and change your password.`,
    ];
    const html = emailShell({
      lang: "en",
      title: subject,
      preheader: `Now: ${what}`,
      label: "Security alert",
      heading: storeName,
      subheading: "Payment QR changed",
      body: `<tr><td class="rx-pad" style="padding:22px 28px 8px">${lines.map((l) => `<p class="rx-ink" style="margin:0 0 12px;font:15px/1.6 'Segoe UI',Roboto,Arial,sans-serif;color:#0f172a">${esc(l)}</p>`).join("")}
        <p style="margin:8px 0 0"><a href="${esc(`${getAppBaseUrl()}/dashboard/settings?tab=payments`)}" style="color:#059669;font-weight:700">Open store settings →</a></p></td></tr>`,
      footer: "You receive this because you own this store on RxSync.",
    });
    await sendEmail({ to: emails, subject, html, text: lines.join("\n\n"), log: { kind: "security_alert", storeId, trigger: "payment_qr_changed" } });
  } catch {
    // ignore
  }
}
