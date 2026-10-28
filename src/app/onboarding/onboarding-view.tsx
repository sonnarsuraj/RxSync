"use client";

import { useState } from "react";
import { Store } from "lucide-react";
import { signOut } from "@/lib/actions/auth";
import { OnboardingForm } from "./onboarding-form";
import {
  RegistrationMotionArt,
  type RegistrationActiveField,
} from "@/components/auth/registration-motion-art";

interface OnboardingViewProps {
  suggestedName?: string;
  userEmail?: string;
  welcomeGreeting: string;
  title: string;
  subtitle: string;
  signedInAsText: string;
  signOutText: string;
}

export function OnboardingView({
  suggestedName,
  userEmail,
  welcomeGreeting,
  title,
  subtitle,
  signedInAsText,
  signOutText,
}: OnboardingViewProps) {
  const [activeField, setActiveField] = useState<RegistrationActiveField>(null);
  const [storeName, setStoreName] = useState("");
  const [ownerFullName, setOwnerFullName] = useState(suggestedName ?? "");
  const [phone, setPhone] = useState("");

  const handleFieldChange = (
    field: "storeName" | "ownerFullName" | "phone",
    value: string,
  ) => {
    if (field === "storeName") setStoreName(value);
    else if (field === "ownerFullName") setOwnerFullName(value);
    else if (field === "phone") setPhone(value);
  };

  return (
    <div className="w-full max-w-6xl mx-auto my-auto z-20 pt-4 pb-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 xl:gap-14 items-center">
        {/* Left Side: Character Animation & Reactive Pharmacy Motion Art (Desktop Only) */}
        <div className="hidden lg:flex lg:col-span-7 flex-col justify-center items-center">
          <RegistrationMotionArt
            activeField={activeField}
            storeName={storeName}
            ownerName={ownerFullName}
            phone={phone}
            email={userEmail}
          />
        </div>

        {/* Right Side: Shifted Registration Form Card */}
        <div className="w-full max-w-[420px] mx-auto lg:max-w-none lg:col-span-5 flex flex-col gap-6">
          <div className="rounded-3xl border border-border/80 bg-card p-6 sm:p-8 shadow-xl shadow-primary/5 flex flex-col gap-5 backdrop-blur-md relative overflow-hidden">
            {/* Header / Welcome badge */}
            <div className="flex flex-col items-center gap-2 text-center border-b border-border/60 pb-4">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-[10px] font-bold text-primary uppercase tracking-wider">
                <Store className="h-3.5 w-3.5" />
                {welcomeGreeting}
              </div>
              <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground">
                {title}
              </h1>
              <p className="text-xs text-muted-foreground max-w-[300px]">
                {subtitle}
              </p>
            </div>

            {/* Reactive Onboarding Form */}
            <OnboardingForm
              suggestedName={suggestedName}
              onFieldFocus={setActiveField}
              onFieldChange={handleFieldChange}
            />

            {/* Signed-in identity & sign out */}
            <div className="pt-2 border-t border-border/60 text-center flex flex-col items-center gap-1">
              <p className="text-[11px] text-muted-foreground truncate max-w-full">
                {signedInAsText}
              </p>
              <form action={signOut}>
                <button
                  type="submit"
                  className="text-xs font-semibold text-primary hover:underline underline-offset-2 transition-colors cursor-pointer"
                >
                  {signOutText}
                </button>
              </form>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

