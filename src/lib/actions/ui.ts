"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";

export async function dismissOnboarding() {
  const cookieStore = await cookies();
  cookieStore.set("rxsync_skip_onboarding", "1", {
    path: "/",
    // Skip only pauses the setup checklist: a store that has not finished setting up sees it again after 3 days.
    maxAge: 60 * 60 * 24 * 3,
  });
  
  revalidatePath("/dashboard");
}
