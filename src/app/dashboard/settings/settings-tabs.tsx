"use client";

import React, { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ChevronLeft,
  ChevronRight,
  CreditCard,
  FileText,
  History,
  Mail,
  QrCode,
  ShieldCheck,
  Sliders,
  Store,
  User,
  Users,
  type LucideIcon, CircleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { ProfileForm } from "./profile-form";
import { PasswordForm } from "./password-form";
import { StoreForm } from "./store-form";
import { InvoiceTextForm } from "./invoice-text-form";
import { PreferencesForm } from "./preferences-form";
import { TeamManagement } from "./team-management";
import { EmailReportsForm, type EmailReportSettings } from "./email-reports-form";
import { PaymentQrCard } from "./payment-qr-card";
import { InvoiceBrandingCard } from "./invoice-branding-card";

type StoreData = {
  id: number;
  name: string;
  gstin: string | null;
  phone: string | null;
  address: string | null;
  invoice_title: string | null;
  invoice_footer_text: string | null;
  invoice_notes: string | null;
  signature_url: string | null;
  bank_details: string | null;
  drug_license_no?: string | null;
  logo_image?: string | null;
  signature_image?: string | null;
  invoice_watermark?: string;
  upi_vpa?: string | null;
  upi_payee_name?: string | null;
  upi_qr_payload?: string | null;
  upi_qr_signed?: boolean;
  upi_qr_image?: string | null;
  upi_qr_mode?: string;
} | null;

// One row of the settings menu. Below xl it is a full-width list row (the menu
// is its own screen on phones/tablets); from xl up it is a compact sidebar item
// with the selected section filled in.
const ROW_CLASS =
  "flex w-full flex-none items-center justify-start gap-3 rounded-xl px-3 py-3 text-sm font-semibold text-foreground transition-all xl:gap-2 xl:py-2.5 xl:text-[0.8125rem] xl:text-muted-foreground";
const TAB_ROW_CLASS = `${ROW_CLASS} cursor-pointer data-active:bg-transparent data-active:text-foreground xl:data-active:bg-primary xl:data-active:text-primary-foreground xl:data-active:shadow-xs`;
const LINK_ROW_CLASS = `${ROW_CLASS} hover:bg-card/70 xl:hover:text-foreground`;
// Inner tabs (Details / Invoice / Payments, Profile / Security / Preferences).
const SUB_TAB_CLASS =
  "w-auto! flex-none shrink-0 cursor-pointer justify-center! gap-1.5 rounded-lg px-4 py-2 text-[0.8125rem] font-semibold data-active:shadow-xs";

// Matches the `xl:` breakpoint used for the side-by-side layout, so keyboard
// navigation (Up/Down vs Left/Right) follows what is actually on screen.
const DESKTOP_QUERY = "(min-width: 1280px)";
function subscribeDesktop(onChange: () => void) {
  const mql = window.matchMedia(DESKTOP_QUERY);
  mql.addEventListener("change", onChange);
  return () => mql.removeEventListener("change", onChange);
}
const getDesktopSnapshot = () => window.matchMedia(DESKTOP_QUERY).matches;
const getDesktopServerSnapshot = () => false;

type Child = { value: string; icon: LucideIcon; label: string; warn?: boolean };
type Section = {
  value: string;
  icon: LucideIcon;
  label: string;
  show: boolean;
  warn?: boolean;
  /** Inner tabs. Sections with a single page have none. */
  children?: Child[];
  /** A menu row that opens another page instead of a panel here. */
  href?: string;
};

function WarnDot({ label }: { label: string }) {
  return (
    <span className="inline-flex shrink-0 items-center" title={label}>
      <CircleAlert className="size-3.5 text-amber-500" aria-hidden />
      <span className="sr-only">{label}</span>
    </span>
  );
}

export function SettingsTabs({
  profile,
  userEmail,
  store,
  teamMembers,
  subscriptionNode,
  emailReports,
  staffLoginsAllowed,
  devicesNode,
  showActivityLog,
  incomplete,
}: {
  profile: { full_name: string; phone: string | null; role: string };
  userEmail: string;
  store: StoreData;
  teamMembers: React.ComponentProps<typeof TeamManagement>["members"];
  subscriptionNode: React.ReactNode;
  emailReports: EmailReportSettings | null;
  /** False on the 6-month package: no staff / pharmacist / accountant logins. */
  staffLoginsAllowed: boolean;
  devicesNode: React.ReactNode;
  showActivityLog: boolean;
  /** Pages with something missing that shows up on bills or payments. */
  incomplete: { store: boolean; payments: boolean };
}) {
  const t = useTranslations("Settings");
  const tEmail = useTranslations("EmailReports");
  const router = useRouter();
  const searchParams = useSearchParams();
  const isDesktop = useSyncExternalStore(subscribeDesktop, getDesktopSnapshot, getDesktopServerSnapshot);

  const hasStore = Boolean(store);

  // Left list = sections. Only Store and My account have several pages, so only
  // they get inner tabs; everything else is a single page (no extra click).
  const sections: Section[] = [
    {
      value: "store",
      icon: Store,
      label: t("navStore"),
      show: hasStore,
      warn: incomplete.store || incomplete.payments,
      children: [
        { value: "details", icon: Store, label: t("navDetails"), warn: incomplete.store },
        { value: "invoice", icon: FileText, label: t("navInvoice") },
        { value: "payments", icon: QrCode, label: t("navPayments"), warn: incomplete.payments },
      ],
    },
    { value: "team", icon: Users, label: t("navTeam"), show: hasStore },
    { value: "emails", icon: Mail, label: tEmail("tab"), show: hasStore && Boolean(emailReports) },
    { value: "activity", icon: History, label: t("navActivity"), show: showActivityLog, href: "/dashboard/activity" },
    {
      value: "account",
      icon: User,
      label: t("navAccount"),
      show: true,
      children: [
        { value: "profile", icon: User, label: t("navProfile") },
        { value: "security", icon: ShieldCheck, label: t("navSecurity") },
        { value: "preferences", icon: Sliders, label: t("navPreferences") },
      ],
    },
    { value: "subscription", icon: CreditCard, label: t("navPlan"), show: Boolean(subscriptionNode) },
  ].filter((s) => s.show);

  const pages = sections.filter((s) => !s.href);

  // ?tab=<section>&sub=<inner tab>. Older links used one flat id (?tab=profile,
  // ?tab=payments, ...), so a bare inner-tab id resolves to its section too.
  function resolve(tab: string | null, sub: string | null): { section: string; sub: string | null } | null {
    if (!tab) return null;
    for (const s of pages) {
      if (s.value === tab) {
        return { section: s.value, sub: s.children ? (s.children.find((c) => c.value === sub)?.value ?? s.children[0].value) : null };
      }
    }
    for (const s of pages) {
      if (s.children?.some((c) => c.value === tab)) return { section: s.value, sub: tab };
    }
    return null;
  }

  // Local state so switching is instant; re-synced whenever the URL changes
  // (browser back/forward, or a link such as ?tab=subscription from the trial badge).
  const urlTab = searchParams.get("tab");
  const urlSub = searchParams.get("sub");
  const urlKey = `${urlTab}|${urlSub}`;
  const [seenUrlKey, setSeenUrlKey] = useState(urlKey);
  const [openTab, setOpenTab] = useState<string | null>(urlTab);
  const [openSub, setOpenSub] = useState<string | null>(urlSub);
  if (urlKey !== seenUrlKey) {
    setSeenUrlKey(urlKey);
    setOpenTab(urlTab);
    setOpenSub(urlSub);
  }

  const resolved = resolve(openTab, openSub);
  const hasTab = resolved !== null;
  const currentSection = resolved?.section ?? (hasStore ? "store" : "account");
  const subFor = (s: Section) => (resolved?.section === s.value ? resolved.sub : null) ?? s.children?.[0].value ?? "";

  // Wired to each row's onClick (not Tabs' onValueChange): while nothing is open
  // the first section is only the *default* selection, and onValueChange does
  // not fire when you tap the tab that is already selected — so on phones the
  // first row would have done nothing.
  const go = (section: string, sub?: string) => {
    const target = resolve(section, sub ?? null);
    if (!target) return;
    if (resolved && resolved.section === target.section && resolved.sub === target.sub) return;
    setOpenTab(target.section);
    setOpenSub(target.sub);
    router.push(`/dashboard/settings?tab=${target.section}${target.sub ? `&sub=${target.sub}` : ""}`, { scroll: false });
  };
  const handleBack = () => {
    setOpenTab(null);
    setOpenSub(null);
    router.push("/dashboard/settings", { scroll: false });
  };

  // Inner tabs for a section with several pages.
  const renderInner = (section: Section, panels: Record<string, React.ReactNode>) => {
    const children = section.children ?? [];
    return (
      <Tabs value={subFor(section)} className="flex flex-col gap-5">
        {/* flex-row!: the shared TabsList stacks vertically whenever ANY ancestor
            Tabs is vertical (`group-data-vertical/tabs`), and the outer menu is
            vertical on desktop — so the inner tabs must force a horizontal row. */}
        <TabsList className="flex w-full flex-row! items-center justify-start gap-2 overflow-x-auto rounded-xl border border-border/50 bg-muted/60 p-1.5 [scrollbar-width:none] sm:w-fit [&::-webkit-scrollbar]:hidden">
          {children.map((c) => {
            const Icon = c.icon;
            return (
              <TabsTrigger key={c.value} value={c.value} onClick={() => go(section.value, c.value)} className={SUB_TAB_CLASS}>
                <Icon className="size-4 shrink-0 opacity-90" aria-hidden />
                <span>{c.label}</span>
                {c.warn ? <WarnDot label={t("navIncomplete")} /> : null}
              </TabsTrigger>
            );
          })}
        </TabsList>
        {children.map((c) => (
          <TabsContent key={c.value} value={c.value} className="mt-0 focus-visible:outline-none">
            {panels[c.value]}
          </TabsContent>
        ))}
      </Tabs>
    );
  };

  const storeSection = sections.find((s) => s.value === "store");
  const accountSection = sections.find((s) => s.value === "account");

  return (
    <Tabs
      value={currentSection}
      orientation={isDesktop ? "vertical" : "horizontal"}
      className="w-full flex flex-col gap-4 xl:flex-row! xl:items-start xl:gap-8"
    >
      {/* Settings menu.
          xl (1280px+): a sticky list on the left, the selected section on the right.
          Below that the dashboard sidebar already takes ~224px, so the menu is
          its own screen: tap a row to open a section, "All settings" to come back
          (like a phone's Settings app). Staff only see "My account". */}
      <div className={`${hasTab ? "hidden xl:block" : ""} w-full max-w-xl xl:sticky xl:top-2 xl:w-[13.5rem] xl:max-w-none xl:shrink-0`}>
        <TabsList className="flex w-full flex-col items-stretch gap-0.5 rounded-2xl border border-border/50 bg-muted/60 p-2">
          {sections.map((s) => {
            const Icon = s.icon;
            if (s.href) {
              return (
                <Link key={s.value} href={s.href} className={LINK_ROW_CLASS}>
                  <Icon className="size-4 shrink-0 opacity-90" aria-hidden />
                  <span className="flex-1 truncate text-left">{s.label}</span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                </Link>
              );
            }
            return (
              <TabsTrigger
                key={s.value}
                value={s.value}
                onClick={() => {
                  if (resolved?.section !== s.value) go(s.value);
                }}
                className={TAB_ROW_CLASS}
              >
                <Icon className="size-4 shrink-0 opacity-90" aria-hidden />
                <span className="flex-1 truncate text-left">{s.label}</span>
                {s.warn ? <WarnDot label={t("navIncomplete")} /> : null}
                <ChevronRight className="size-4 shrink-0 text-muted-foreground xl:hidden" aria-hidden />
              </TabsTrigger>
            );
          })}
        </TabsList>
      </div>

      {/* Selected section */}
      <div className={`${hasTab ? "" : "hidden xl:block"} w-full min-w-0 xl:flex-1`}>
        <button
          type="button"
          onClick={handleBack}
          className="mb-4 inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm font-semibold text-primary transition-colors hover:bg-muted xl:hidden"
        >
          <ChevronLeft className="size-4" aria-hidden />
          {t("navBack")}
        </button>

        {store && storeSection && (
          <TabsContent value="store" className="mt-0 focus-visible:outline-none">
            {renderInner(storeSection, {
              details: <StoreForm store={store} />,
              invoice: (
                <div className="flex flex-col gap-6">
                  <InvoiceTextForm store={store} />
                  <InvoiceBrandingCard
                    initial={{
                      logo: store.logo_image ?? null,
                      signature: store.signature_image ?? store.signature_url ?? null,
                      watermark: store.invoice_watermark === "logo" || store.invoice_watermark === "none" ? store.invoice_watermark : "name",
                    }}
                  />
                </div>
              ),
              payments: (
                <PaymentQrCard
                  storeName={store.name}
                  saved={{
                    vpa: store.upi_vpa ?? null,
                    payeeName: store.upi_payee_name ?? null,
                    payload: store.upi_qr_payload ?? null,
                    signed: Boolean(store.upi_qr_signed),
                    image: store.upi_qr_image ?? null,
                    mode: store.upi_qr_mode === "due" ? "due" : "always",
                  }}
                />
              ),
            })}
          </TabsContent>
        )}

        {store && (
          <TabsContent value="team" className="mt-0 focus-visible:outline-none">
            <TeamManagement members={teamMembers} currentRole={profile.role} staffLoginsAllowed={staffLoginsAllowed} />
          </TabsContent>
        )}

        {store && emailReports && (
          <TabsContent value="emails" className="mt-0 focus-visible:outline-none">
            <EmailReportsForm ownerEmail={userEmail} initial={emailReports} />
          </TabsContent>
        )}

        {accountSection && (
          <TabsContent value="account" className="mt-0 focus-visible:outline-none">
            {renderInner(accountSection, {
              profile: <ProfileForm fullName={profile.full_name} phone={profile.phone} email={userEmail} />,
              security: (
                <div className="flex flex-col gap-6">
                  <PasswordForm />
                  {devicesNode}
                </div>
              ),
              preferences: <PreferencesForm />,
            })}
          </TabsContent>
        )}

        {subscriptionNode && (
          <TabsContent value="subscription" className="mt-0 focus-visible:outline-none">
            {subscriptionNode}
          </TabsContent>
        )}
      </div>
    </Tabs>
  );
}
