import { getTranslations } from "next-intl/server";
import { MessageCircle } from "lucide-react";
import { PageIntro } from "@/components/page-intro";
import { Button } from "@/components/ui/button";
import { getCurrentProfile, getCurrentStore } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { groupBirthdays, todayKeyIST, type BirthdayBucket } from "@/lib/birthdays";
import { buildWhatsAppShareUrl, isPlausiblePhone } from "@/lib/whatsapp";
import { cn } from "@/lib/utils";
import { CustomersPlusNav } from "../customers-plus-nav";

const dateLabel = (key: string) =>
  new Date(`${key}T00:00:00Z`).toLocaleDateString("en-IN", { timeZone: "UTC", day: "2-digit", month: "short" });

export default async function BirthdaysPage() {
  const t = await getTranslations("CustomersPlus");
  const profile = await getCurrentProfile();
  const store = await getCurrentStore();
  const storeName = store?.name ?? "RxSync Pharmacy";
  const today = todayKeyIST();
  let people: { id: number; name: string; phone: string | null; dob: string }[] = [];
  let failed = false;
  if (profile?.store_id) {
    const supabase = await createClient();
    const { data, error } = await fetchAllRows((from, to) =>
      supabase
        .from("customers")
        .select("id, name, phone, date_of_birth")
        .eq("store_id", profile.store_id!)
        .eq("is_active", true)
        .not("date_of_birth", "is", null)
        .order("id")
        .range(from, to),
    );
    failed = !!error;
    people = data.map((c) => ({ id: c.id, name: c.name, phone: c.phone, dob: c.date_of_birth as string }));
  }
  const groups = groupBirthdays(people, today);
  const order: BirthdayBucket[] = ["today", "week", "month"];
  const none = order.every((k) => groups[k].length === 0);

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-4">
      <PageIntro title={t("birthdaysTitle")} description={t("birthdaysDesc")} />
      <CustomersPlusNav />
      {failed ? <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">{t("loadFailed")}</p> : null}
      {people.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground">{t("birthdaysNoDob")}</p>
      ) : none ? (
        <p className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground">{t("birthdaysNone")}</p>
      ) : (
        order.map((bucket) =>
          groups[bucket].length === 0 ? null : (
            <section key={bucket} className="flex flex-col gap-2">
              <h2 className="text-sm font-semibold">
                {t(`bday_${bucket}`)} <span className="font-normal text-muted-foreground">({groups[bucket].length})</span>
              </h2>
              <ul className="flex flex-col gap-2">
                {groups[bucket].map((p) => {
                  const text = t("birthdayGreeting", { name: p.name, store: storeName });
                  const canWa = !!p.phone && isPlausiblePhone(p.phone);
                  return (
                    <li key={p.id} className={cn("flex items-center justify-between gap-3 rounded-lg border p-3", bucket === "today" ? "border-primary/40 bg-primary/5" : "border-border bg-card")}>
                      <div className="min-w-0">
                        <p className="truncate font-medium">{p.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {dateLabel(p.on)}
                          {p.age != null && p.age > 0 ? ` · ${t("turning", { age: p.age })}` : ""}
                          {bucket !== "today" ? ` · ${t("inDays", { count: p.days })}` : ""}
                        </p>
                      </div>
                      {canWa ? (
                        <Button
                          variant="outline"
                          className="h-10 shrink-0 gap-1.5 whitespace-nowrap border-[#25D366]/30 text-[#25D366] hover:bg-[#25D366]/10 hover:text-[#128C7E] sm:h-8"
                          render={<a href={buildWhatsAppShareUrl(p.phone!, text)} target="_blank" rel="noopener noreferrer" />}
                          nativeButton={false}
                        >
                          <MessageCircle className="h-4 w-4" />
                          {t("greet")}
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground">{t("noPhone")}</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ),
        )
      )}
    </div>
  );
}
