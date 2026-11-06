"use client";

import { useState } from "react";
import Link from "next/link";
import { SignupForm } from "./signup-form";
import {
  RegistrationMotionArt,
  type RegistrationActiveField,
} from "@/components/auth/registration-motion-art";

interface SignupViewProps {
  heading: string;
  subheading: string;
  alreadyHaveAccount: string;
  logInLink: string;
}

export function SignupView({
  heading,
  subheading,
  alreadyHaveAccount,
  logInLink,
}: SignupViewProps) {
  const [activeField, setActiveField] = useState<RegistrationActiveField>(null);
  const [storeName, setStoreName] = useState("");
  const [ownerFullName, setOwnerFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");

  const handleFieldChange = (
    field: "storeName" | "ownerFullName" | "phone" | "ownerEmail",
    value: string,
  ) => {
    if (field === "storeName") setStoreName(value);
    else if (field === "ownerFullName") setOwnerFullName(value);
    else if (field === "phone") setPhone(value);
    else if (field === "ownerEmail") setOwnerEmail(value);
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
            email={ownerEmail}
          />
        </div>

        {/* Right Side: Registration Form Card */}
        <div className="w-full max-w-[460px] mx-auto lg:max-w-none lg:col-span-5 flex flex-col gap-4">
          {/* Mobile Trust Chip (visible < lg) */}
          <div className="lg:hidden flex flex-wrap items-center justify-center gap-2 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-3.5 py-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
            <span>14-day free trial</span>
            <span className="text-emerald-500/40">•</span>
            <span>No card needed</span>
          </div>

          <div className="rounded-3xl border border-border/80 bg-card p-6 sm:p-8 shadow-xl shadow-primary/5 flex flex-col gap-5 backdrop-blur-md relative overflow-hidden">
            {/* Top Brand Tagline */}
            <div className="flex flex-col items-center gap-2 text-center border-b border-border/60 pb-4">
              <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground">
                {heading}
              </h1>
              <p className="text-xs text-muted-foreground max-w-[320px]">
                {subheading}
              </p>
            </div>

            {/* Reactive Signup Form */}
            <SignupForm
              onFieldFocus={setActiveField}
              onFieldChange={handleFieldChange}
            />
          </div>

          {/* Footer Navigation Link */}
          <div className="flex flex-col items-center gap-2 text-center">
            <p className="text-xs text-muted-foreground">
              {alreadyHaveAccount}{" "}
              <Link
                href="/login"
                className="font-bold text-primary hover:underline underline-offset-2"
              >
                {logInLink}
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

