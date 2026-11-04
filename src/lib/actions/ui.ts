"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { getCurrentProfile } from "@/lib/auth/get-profile";

/** The cookie that remembers "skip the setup checklist" is per STORE: a browser that skipped it for one store must still show it for the next. */
const skipOnboardingCookie = (storeId: number | string) => `rxsync_skip_onboarding_${storeId}`;

export async function dismissOnboarding() {
  const profile = await getCurrentProfile();
  if (!profile?.store_id) return;
  const cookieStore = await cookies();
  cookieStore.set(skipOnboardingCookie(profile.store_id), "1", {
    path: "/",
    // Skip only pauses the setup checklist: a store that has not finished setting up sees it again after 3 days.
    maxAge: 60 * 60 * 24 * 3,
  });
  
  revalidatePath("/dashboard");
}

/** "Not now" on the add-your-payment-QR banner: hidden for 14 days for this store in this browser. */
export async function dismissQrPrompt() {
  const profile = await getCurrentProfile();
  if (!profile?.store_id) return;
  const cookieStore = await cookies();
  cookieStore.set(`rxsync_qr_prompt_${profile.store_id}`, "1", { path: "/", maxAge: 60 * 60 * 24 * 14 });
  revalidatePath("/dashboard");
}

/** "Not now" on the complete-your-bill banner: hidden for 7 days for this store in this browser. */
export async function dismissBillPrompt() {
  const profile = await getCurrentProfile();
  if (!profile?.store_id) return;
  const cookieStore = await cookies();
  cookieStore.set(`rxsync_bill_prompt_${profile.store_id}`, "1", { path: "/", maxAge: 60 * 60 * 24 * 7 });
  revalidatePath("/dashboard");
}
