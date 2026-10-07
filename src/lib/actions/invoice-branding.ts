"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentProfile } from "@/lib/auth/get-profile";

// Owner-only invoice branding: logo, signature, watermark. Same pattern as
// updateStoreDetails (stores has no owner-scoped UPDATE path for these via
// the app's client; the owner check here stands in for it). `undefined`
// leaves a field unchanged, `null` removes it.

const dataUrl = (types: string, max: number) =>
  z.string().max(max).regex(new RegExp(`^data:image/(${types});base64,`));

const brandingSchema = z.object({
  logo: dataUrl("png|jpeg|webp", 300_000).nullable().optional(),
  signature: dataUrl("png|webp", 200_000).nullable().optional(),
  watermark: z.enum(["name", "logo", "none"]).optional(),
});

export async function saveInvoiceBranding(input: z.infer<typeof brandingSchema>): Promise<{ error?: string }> {
  const profile = await getCurrentProfile(true);
  if (!profile || profile.role !== "owner" || !profile.store_id) return { error: "notOwner" };
  const parsed = brandingSchema.safeParse(input);
  if (!parsed.success) return { error: "tooLarge" };

  const patch: Record<string, string | null> = {};
  if (parsed.data.logo !== undefined) patch.logo_image = parsed.data.logo;
  if (parsed.data.signature !== undefined) {
    patch.signature_image = parsed.data.signature;
    // Removing the signature also clears any old pasted signature link.
    if (parsed.data.signature === null) patch.signature_url = null;
  }
  if (parsed.data.watermark !== undefined) patch.invoice_watermark = parsed.data.watermark;
  if (Object.keys(patch).length === 0) return {};

  const admin = createAdminClient();
  const { error } = await admin.from("stores").update(patch).eq("id", profile.store_id);
  if (error) return { error: "saveFailed" };
  // A logo watermark with no logo left falls back to the store name (a
  // "none" choice is kept as is).
  if (parsed.data.logo === null) {
    await admin.from("stores").update({ invoice_watermark: "name" }).eq("id", profile.store_id).eq("invoice_watermark", "logo");
  }
  revalidatePath("/dashboard/settings");
  return {};
}
