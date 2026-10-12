"use client";

import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Store, User, ShieldCheck, CreditCard, Sliders, Users, Mail } from "lucide-react";
import { useTranslations } from "next-intl";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { ProfileForm } from "./profile-form";
import { PasswordForm } from "./password-form";
import { StoreForm } from "./store-form";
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

const TAB_TRIGGER_CLASS =
  // flex-none: the base trigger stretches (flex-1), which made a wrapped
  // tab span the whole second row.
  // xl: tabs become a vertical list, so they fill the column and left-align.
  "flex flex-none shrink-0 items-center gap-2 whitespace-nowrap px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-all data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-xs xl:w-full xl:justify-start xl:px-3.5 xl:py-2.5 xl:text-[0.8125rem]";

// Matches the `xl:` breakpoint used for the vertical layout below, so keyboard
// navigation (Up/Down vs Left/Right) follows what is actually on screen.
const DESKTOP_QUERY = "(min-width: 1280px)";
function subscribeDesktop(onChange: () => void) {
  const mql = window.matchMedia(DESKTOP_QUERY);
  mql.addEventListener("change", onChange);
  return () => mql.removeEventListener("change", onChange);
}
const getDesktopSnapshot = () => window.matchMedia(DESKTOP_QUERY).matches;
const getDesktopServerSnapshot = () => false;

export function SettingsTabs({
  profile,
  userEmail,
  store,
  teamMembers,
  subscriptionNode,
  emailReports,
  staffLoginsAllowed,
  devicesNode,
}: {
  profile: { full_name: string; phone: string | null; role: string };
  userEmail: string;
  store: StoreData;
  teamMembers: any[];
  subscriptionNode: React.ReactNode;
  emailReports: EmailReportSettings | null;
  /** False on the 6-month package: no staff / pharmacist / accountant logins. */
  staffLoginsAllowed: boolean;
  devicesNode: React.ReactNode;
}) {
  const tEmail = useTranslations("EmailReports");
  const router = useRouter();
  const searchParams = useSearchParams();
  const defaultTab = searchParams.get("tab") || (store ? "store" : "profile");
  const [currentTab, setCurrentTab] = useState(defaultTab);
  const tabStripRef = useRef<HTMLDivElement>(null);
  const isDesktop = useSyncExternalStore(subscribeDesktop, getDesktopSnapshot, getDesktopServerSnapshot);

  // Phones scroll the tab row sideways — bring the selected tab into view
  // (e.g. ?tab=subscription from the trial badge) instead of leaving it off-screen.
  useEffect(() => {
    const strip = tabStripRef.current;
    const active = strip?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    if (!strip || !active || strip.scrollWidth <= strip.clientWidth) return;
    strip.scrollTo({
      left: active.offsetLeft - (strip.clientWidth - active.offsetWidth) / 2,
      behavior: "smooth",
    });
  }, [currentTab]);

  const handleTabChange = (val: string) => {
    setCurrentTab(val);
    router.push(`/dashboard/settings?tab=${val}`, { scroll: false });
  };

  return (
    <Tabs
      value={currentTab}
      onValueChange={handleTabChange}
      orientation={isDesktop ? "vertical" : "horizontal"}
      className="w-full flex flex-col gap-6 xl:flex-row! xl:items-start xl:gap-8"
    >
      {/* Tab navigation.
          xl (1280px+): a sticky vertical list on the left, content on the right.
          Below that the dashboard sidebar already takes ~224px, so a side list
          would squeeze the forms: tablets/small laptops get the tabs wrapped
          onto extra lines so all stay visible (seven tabs overflowed as one
          scrolling strip), and phones get one swipeable row with the scrollbar
          hidden and the active tab kept in view. */}
      <div
        ref={tabStripRef}
        className="-mx-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none] sm:mx-0 sm:overflow-visible sm:px-0 xl:sticky xl:top-2 xl:w-[13.5rem] xl:shrink-0 xl:overflow-visible xl:p-0 [&::-webkit-scrollbar]:hidden"
      >
        <TabsList className="flex w-max items-center gap-1.5 rounded-2xl border border-border/50 bg-muted/60 p-1.5 sm:w-full sm:flex-wrap sm:justify-start xl:flex-col xl:flex-nowrap xl:items-stretch xl:gap-1 xl:p-2">
          {store && (
            <TabsTrigger
              value="store"
              className={TAB_TRIGGER_CLASS}
            >
              <Store className="w-4 h-4 shrink-0 opacity-90" />
              <span>Pharmacy Store</span>
            </TabsTrigger>
          )}

          {store && (
            <TabsTrigger
              value="team"
              className={TAB_TRIGGER_CLASS}
            >
              <Users className="w-4 h-4 shrink-0 opacity-90" />
              <span>Team &amp; Staff</span>
            </TabsTrigger>
          )}

          {store && emailReports && (
            <TabsTrigger
              value="emails"
              className={TAB_TRIGGER_CLASS}
            >
              <Mail className="w-4 h-4 shrink-0 opacity-90" />
              <span>{tEmail("tab")}</span>
            </TabsTrigger>
          )}

          <TabsTrigger
            value="profile"
            className={TAB_TRIGGER_CLASS}
          >
            <User className="w-4 h-4 shrink-0 opacity-90" />
            <span>Account Profile</span>
          </TabsTrigger>

          <TabsTrigger
            value="security"
            className={TAB_TRIGGER_CLASS}
          >
            <ShieldCheck className="w-4 h-4 shrink-0 opacity-90" />
            <span>Security &amp; Password</span>
          </TabsTrigger>

          {subscriptionNode && (
            <TabsTrigger
              value="subscription"
              className={TAB_TRIGGER_CLASS}
            >
              <CreditCard className="w-4 h-4 shrink-0 opacity-90" />
              <span>Plan &amp; Billing</span>
            </TabsTrigger>
          )}

          <TabsTrigger
            value="preferences"
            className={TAB_TRIGGER_CLASS}
          >
            <Sliders className="w-4 h-4 shrink-0 opacity-90" />
            <span>Preferences</span>
          </TabsTrigger>
        </TabsList>
      </div>

      {/* Tab Content Panes */}
      <div className="w-full min-w-0 xl:flex-1">
        {store && (
          <TabsContent value="store" className="mt-0 focus-visible:outline-none">
            <div className="flex flex-col gap-6">
              <StoreForm store={store} />
              <InvoiceBrandingCard
                initial={{
                  logo: store.logo_image ?? null,
                  signature: store.signature_image ?? store.signature_url ?? null,
                  watermark: store.invoice_watermark === "logo" || store.invoice_watermark === "none" ? store.invoice_watermark : "name",
                }}
              />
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
            </div>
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

        <TabsContent value="profile" className="mt-0 focus-visible:outline-none">
          <ProfileForm fullName={profile.full_name} phone={profile.phone} email={userEmail} />
        </TabsContent>

        <TabsContent value="security" className="mt-0 focus-visible:outline-none flex flex-col gap-6">
          <PasswordForm />
          {devicesNode}
        </TabsContent>

        {subscriptionNode && (
          <TabsContent value="subscription" className="mt-0 focus-visible:outline-none">
            {subscriptionNode}
          </TabsContent>
        )}

        <TabsContent value="preferences" className="mt-0 focus-visible:outline-none">
          <PreferencesForm />
        </TabsContent>
      </div>
    </Tabs>
  );
}
