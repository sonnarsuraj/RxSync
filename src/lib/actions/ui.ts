"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";

export async function dismissOnboarding() {
  const cookieStore = await cookies();
  cookieStore.set("rxsync_skip_onboarding", "1", {
    path: "/",
    maxAge: 60 * 60 * 24 * 365, // 1 year
  });
  
  revalidatePath("/dashboard");
}
