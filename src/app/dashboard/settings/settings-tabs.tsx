"use client";

import React, { useState } from "react";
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
} | null;

export function SettingsTabs({
  profile,
  userEmail,
  store,
  teamMembers,
  subscriptionNode,
  emailReports,
}: {
  profile: { full_name: string; phone: string | null; role: string };
  userEmail: string;
  store: StoreData;
  teamMembers: any[];
  subscriptionNode: React.ReactNode;
  emailReports: EmailReportSettings | null;
}) {
  const tEmail = useTranslations("EmailReports");
  const router = useRouter();
  const searchParams = useSearchParams();
  const defaultTab = searchParams.get("tab") || (store ? "store" : "profile");
  const [currentTab, setCurrentTab] = useState(defaultTab);

  const handleTabChange = (val: string) => {
    setCurrentTab(val);
    router.push(`/dashboard/settings?tab=${val}`, { scroll: false });
  };

  return (
    <Tabs value={currentTab} onValueChange={handleTabChange} className="w-full flex flex-col gap-6">
      {/* Sleek Tab Navigation Header Bar */}
      <div className="overflow-x-auto pb-1">
        <TabsList className="flex items-center gap-1.5 bg-muted/60 p-1.5 rounded-2xl w-full sm:w-auto border border-border/50">
          {store && (
            <TabsTrigger
              value="store"
              className="flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-all data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-xs"
            >
              <Store className="w-4 h-4 shrink-0 opacity-90" />
              <span>Pharmacy Store</span>
            </TabsTrigger>
          )}

          {store && (
            <TabsTrigger
              value="team"
              className="flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-all data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-xs"
            >
              <Users className="w-4 h-4 shrink-0 opacity-90" />
              <span>Team &amp; Staff</span>
            </TabsTrigger>
          )}

          {store && emailReports && (
            <TabsTrigger
              value="emails"
              className="flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-all data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-xs"
            >
              <Mail className="w-4 h-4 shrink-0 opacity-90" />
              <span>{tEmail("tab")}</span>
            </TabsTrigger>
          )}

          <TabsTrigger
            value="profile"
            className="flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-all data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-xs"
          >
            <User className="w-4 h-4 shrink-0 opacity-90" />
            <span>Account Profile</span>
          </TabsTrigger>

          <TabsTrigger
            value="security"
            className="flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-all data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-xs"
          >
            <ShieldCheck className="w-4 h-4 shrink-0 opacity-90" />
            <span>Security &amp; Password</span>
          </TabsTrigger>

          {subscriptionNode && (
            <TabsTrigger
              value="subscription"
              className="flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-all data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-xs"
            >
              <CreditCard className="w-4 h-4 shrink-0 opacity-90" />
              <span>Plan &amp; Billing</span>
            </TabsTrigger>
          )}

          <TabsTrigger
            value="preferences"
            className="flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-all data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-xs"
          >
            <Sliders className="w-4 h-4 shrink-0 opacity-90" />
            <span>Preferences</span>
          </TabsTrigger>
        </TabsList>
      </div>

      {/* Tab Content Panes */}
      <div className="w-full">
        {store && (
          <TabsContent value="store" className="mt-0 focus-visible:outline-none">
            <StoreForm store={store} />
          </TabsContent>
        )}

        {store && (
          <TabsContent value="team" className="mt-0 focus-visible:outline-none">
            <TeamManagement members={teamMembers} currentRole={profile.role} />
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
