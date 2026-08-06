"use client";

import Link from "next/link";
import {
  LayoutDashboard,
  Package,
  Receipt,
  BarChart3,
  ArrowLeft,
  SearchX,
  Pill,
  Activity,
  HeartPulse,
} from "lucide-react";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-background px-4 py-12 text-foreground">
      {/* Background Animated Glowing Orbs */}
      <div
        className="pointer-events-none absolute -top-24 left-1/2 -z-10 h-[450px] w-[450px] -translate-x-1/2 rounded-full bg-gradient-to-tr from-primary/20 via-warning/15 to-accent/30 blur-3xl opacity-70 animate-pulse"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-24 -left-20 -z-10 h-[350px] w-[350px] rounded-full bg-gradient-to-br from-primary/15 via-emerald-500/10 to-transparent blur-3xl opacity-60"
        aria-hidden="true"
      />

      {/* Floating Decorative Medical Icons with Animations */}
      <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        <div className="absolute top-[15%] left-[10%] text-primary/20 animate-[bounce_4s_infinite_ease-in-out]">
          <Pill className="h-10 w-10 -rotate-45" />
        </div>
        <div className="absolute top-[25%] right-[12%] text-warning/25 animate-[bounce_5s_infinite_ease-in-out_1s]">
          <HeartPulse className="h-12 w-12" />
        </div>
        <div className="absolute bottom-[20%] left-[15%] text-accent-foreground/20 animate-[bounce_4.5s_infinite_ease-in-out_0.5s]">
          <Activity className="h-11 w-11" />
        </div>
        <div className="absolute bottom-[25%] right-[10%] text-primary/20 animate-[bounce_6s_infinite_ease-in-out_1.5s]">
          <SearchX className="h-10 w-10 rotate-12" />
        </div>
      </div>

      {/* Main Glassmorphism Content Card */}
      <div className="relative mx-auto w-full max-w-xl text-center">
        {/* Brand Pill Badge */}
        <div className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-4 py-1.5 text-xs font-semibold text-primary shadow-sm backdrop-blur-md mb-6">
          <div className="flex h-5 w-5 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground">
            Rx
          </div>
          <span>RxSync Pharmacy SaaS</span>
        </div>

        {/* 404 Number & Graphic Badge */}
        <div className="relative my-4 inline-flex items-center justify-center">
          <span className="font-heading text-8xl font-black tracking-tight text-primary/15 sm:text-9xl">
            404
          </span>
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="flex h-24 w-24 items-center justify-center rounded-3xl border border-border bg-card/90 shadow-xl backdrop-blur-xl sm:h-28 sm:w-28 transition-transform hover:scale-105">
              <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-primary to-primary-shadow text-primary-foreground shadow-lg">
                <SearchX className="h-8 w-8 animate-pulse" />
                <span className="absolute -top-1 -right-1 flex h-4 w-4">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-destructive opacity-75"></span>
                  <span className="relative inline-flex h-4 w-4 rounded-full bg-destructive"></span>
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Headlines */}
        <h1 className="mt-4 font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          Prescription Not Found!
        </h1>
        <p className="mx-auto mt-2.5 max-w-md text-sm text-muted-foreground sm:text-base leading-relaxed">
          The page or record you are searching for seems to have expired, been moved to another shelf, or was never stocked in the inventory.
        </p>

        {/* Primary Action Buttons */}
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Button
            type="button"
            onClick={() => window.history.back()}
            variant="outline"
            className="gap-2 font-semibold cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            Go Back
          </Button>

          <Button
            render={<Link href="/dashboard" />}
            className="btn-tactile gap-2 font-semibold bg-primary text-primary-foreground hover:bg-primary/90 cursor-pointer"
          >
            <LayoutDashboard className="h-4 w-4" />
            Return to Dashboard
          </Button>
        </div>

        {/* Quick Shortcut Navigation */}
        <div className="mt-10 rounded-2xl border border-border/80 bg-card/60 p-5 shadow-sm backdrop-blur-md">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3">
            Quick Navigation Shortcuts
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <Link
              href="/dashboard"
              className="flex flex-col items-center gap-1.5 rounded-xl border border-border/50 bg-background/50 p-3 text-xs font-medium text-foreground transition-all hover:bg-accent hover:border-primary/30 active:scale-95"
            >
              <LayoutDashboard className="h-5 w-5 text-primary" />
              <span>Dashboard</span>
            </Link>
            <Link
              href="/dashboard/inventory"
              className="flex flex-col items-center gap-1.5 rounded-xl border border-border/50 bg-background/50 p-3 text-xs font-medium text-foreground transition-all hover:bg-accent hover:border-primary/30 active:scale-95"
            >
              <Package className="h-5 w-5 text-primary" />
              <span>Inventory</span>
            </Link>
            <Link
              href="/dashboard/billing"
              className="flex flex-col items-center gap-1.5 rounded-xl border border-border/50 bg-background/50 p-3 text-xs font-medium text-foreground transition-all hover:bg-accent hover:border-primary/30 active:scale-95"
            >
              <Receipt className="h-5 w-5 text-primary" />
              <span>Billing / POS</span>
            </Link>
            <Link
              href="/dashboard/reports"
              className="flex flex-col items-center gap-1.5 rounded-xl border border-border/50 bg-background/50 p-3 text-xs font-medium text-foreground transition-all hover:bg-accent hover:border-primary/30 active:scale-95"
            >
              <BarChart3 className="h-5 w-5 text-primary" />
              <span>Reports</span>
            </Link>
          </div>
        </div>

        {/* Footer Note */}
        <p className="mt-8 text-xs text-muted-foreground">
          Need help? Contact support at{" "}
          <a
            href="mailto:support.rxsync@gmail.com"
            className="font-medium text-primary underline underline-offset-2 hover:text-primary/80"
          >
            support.rxsync@gmail.com
          </a>
        </p>
      </div>
    </div>
  );
}
