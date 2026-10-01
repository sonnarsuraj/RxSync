"use client";

import { useState, useTransition } from "react";
import { MoreHorizontal, Edit, Key, CalendarClock, Crown, Power, MessageCircle, IndianRupee, Download, Archive, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator as Separator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { EditStoreDialog, type StoreData } from "./edit-store-dialog";
import { ResetPasswordDialog } from "./reset-password-dialog";
import { ExtendTrialDialog } from "./extend-trial-dialog";
import { quickUpdateStorePlan, quickToggleStoreActive } from "@/lib/actions/admin-stores";
import { WhatsAppShareButton } from "@/components/whatsapp-share-button";
import { ConfirmByNameDialog } from "./confirm-by-name-dialog";
import { RecordSubscriptionPaymentDialog } from "./record-subscription-payment-dialog";
import { closeStore, reopenStore, deleteStorePermanently } from "@/lib/actions/admin-billing";

const DELETE_AFTER_CLOSED_DAYS = 30;

// Mirrors private.is_test_store (the RPC re-checks): disposable test stores
// can be deleted straight away instead of waiting out the 30-day window.
// Deliberately not name-based — an owner can rename their own store.
function looksLikeTestStore(store: StoreData) {
  return !!store.owner_email?.toLowerCase().endsWith("@example.com");
}

export function StoreRowActions({ store }: { store: StoreData }) {
  const t = useTranslations("Admin");
  const [editOpen, setEditOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [extendTrialOpen, setExtendTrialOpen] = useState(false);
  const [welcomeKitOpen, setWelcomeKitOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [paymentOpen, setPaymentOpen] = useState(false);
  // One typed-name confirm dialog, reused for every whole-store action.
  const [confirm, setConfirm] = useState<null | "plan" | "suspend" | "close" | "delete">(null);

  const nextPlan: "pro" | "free" = store.plan === "pro" ? "free" : "pro";
  const isTest = looksLikeTestStore(store);
  // Captured once per mount: render must stay pure, and day-granularity
  // doesn't need a live clock.
  const [now] = useState(() => Date.now());
  const closedDays = store.closed_at
    ? Math.floor((now - new Date(store.closed_at).getTime()) / 86_400_000)
    : null;
  const canDelete = isTest || (closedDays !== null && closedDays >= DELETE_AFTER_CLOSED_DAYS);

  const handleQuickStatusToggle = (nextActive: boolean) => {
    startTransition(async () => {
      const res = await quickToggleStoreActive(Number(store.id), nextActive);
      if (res.error) {
        toast.error("Failed to update store status");
      } else {
        toast.success(nextActive ? "Store reactivated" : "Store suspended");
      }
    });
  };

  const handleReopen = () => {
    startTransition(async () => {
      const res = await reopenStore(Number(store.id));
      if (res.error) toast.error(res.error);
      else toast.success("Store reopened");
    });
  };

  const confirmConfig = {
    plan: {
      title: nextPlan === "pro" ? "Activate Pro plan" : "Switch to Free plan",
      description:
        nextPlan === "pro"
          ? "Grants Pro without a recorded payment (no paid-until date). Prefer \"Record payment\" for paying customers."
          : "The store moves to the Free plan immediately.",
      confirmLabel: nextPlan === "pro" ? "Activate Pro" : "Switch to Free",
      destructive: nextPlan === "free",
      requireReason: false,
      run: async () => {
        const res = await quickUpdateStorePlan(Number(store.id), nextPlan);
        if (res.error) return { error: "Failed to update store plan" };
        toast.success(`Store plan updated to ${nextPlan.toUpperCase()}`);
      },
    },
    suspend: {
      title: "Suspend store",
      description: "Every login of this store is locked out immediately until you reactivate it.",
      confirmLabel: "Suspend",
      destructive: true,
      requireReason: false,
      run: async () => {
        const res = await quickToggleStoreActive(Number(store.id), false);
        if (res.error) return { error: "Failed to suspend store" };
        toast.success("Store suspended");
      },
    },
    close: {
      title: "Close store",
      description: `Suspends the store and starts the ${DELETE_AFTER_CLOSED_DAYS}-day window before its data can be permanently deleted. Export its data first if the owner wants a copy. Can be reopened any time.`,
      confirmLabel: "Close store",
      destructive: true,
      requireReason: true,
      run: async ({ confirmName, reason }: { confirmName: string; reason: string }) => {
        const res = await closeStore(Number(store.id), reason, confirmName);
        if (res.error) return { error: res.error };
        toast.success("Store closed");
      },
    },
    delete: {
      title: "Delete store permanently",
      description:
        "Deletes every bill, purchase, medicine, customer and login of this store. This cannot be undone. Subscription payment records and the audit trail are kept.",
      confirmLabel: "Delete forever",
      destructive: true,
      requireReason: false,
      run: async ({ confirmName }: { confirmName: string; reason: string }) => {
        const res = await deleteStorePermanently(Number(store.id), confirmName);
        if (res.error) return { error: res.error };
        toast.success("Store deleted");
      },
    },
  } as const;
  const active = confirm ? confirmConfig[confirm] : null;

  const welcomeKitMessage = `Namaste! Welcome to RxSync Pharmacy Management.\n\nStore Name: ${store.name}\nLogin Portal: https://rxsync.vercel.app/login\n\nYour login email and password were shared separately — reply here if you need them resent or have any onboarding questions. We're happy to help 24/7!`;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button variant="ghost" className="h-8 w-8 p-0" disabled={isPending}>
              <span className="sr-only">{t("openMenu")}</span>
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          }
        />
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuItem onClick={() => setEditOpen(true)}>
            <Edit className="mr-2 h-4 w-4" />
            {t("editStore")}
          </DropdownMenuItem>

          <DropdownMenuItem onClick={() => setExtendTrialOpen(true)}>
            <CalendarClock className="mr-2 h-4 w-4" />
            Extend trial
          </DropdownMenuItem>

          {store.phone ? (
            <DropdownMenuItem onClick={() => setWelcomeKitOpen(true)} className="text-emerald-600 font-medium">
              <MessageCircle className="mr-2 h-4 w-4 text-emerald-600" />
              WhatsApp Welcome Kit
            </DropdownMenuItem>
          ) : null}

          <DropdownMenuItem onClick={() => setPaymentOpen(true)} className="font-medium">
            <IndianRupee className="mr-2 h-4 w-4 text-emerald-600" />
            Record payment
          </DropdownMenuItem>

          <DropdownMenuItem onClick={() => window.open(`/admin/stores/${store.id}/export`, "_blank")}>
            <Download className="mr-2 h-4 w-4" />
            Export store data
          </DropdownMenuItem>

          <Separator />

          {store.plan === "pro" ? (
            <DropdownMenuItem onClick={() => setConfirm("plan")}>
              <Crown className="mr-2 h-4 w-4 text-amber-500" />
              Switch to Free Plan
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem onClick={() => setConfirm("plan")}>
              <Crown className="mr-2 h-4 w-4 text-emerald-600" />
              Activate Pro Plan
            </DropdownMenuItem>
          )}

          {store.is_active ? (
            <DropdownMenuItem onClick={() => setConfirm("suspend")} className="text-destructive focus:text-destructive">
              <Power className="mr-2 h-4 w-4" />
              Suspend Store
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem onClick={() => handleQuickStatusToggle(true)} className="text-emerald-600 focus:text-emerald-600">
              <Power className="mr-2 h-4 w-4" />
              Reactivate Store
            </DropdownMenuItem>
          )}

          <Separator />

          <DropdownMenuItem onClick={() => setResetOpen(true)} className="text-destructive focus:text-destructive">
            <Key className="mr-2 h-4 w-4" />
            {t("resetOwnerPassword")}
          </DropdownMenuItem>

          {store.closed_at ? (
            <DropdownMenuItem onClick={handleReopen}>
              <RotateCcw className="mr-2 h-4 w-4" />
              Reopen store
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem onClick={() => setConfirm("close")} className="text-destructive focus:text-destructive">
              <Archive className="mr-2 h-4 w-4" />
              Close store
            </DropdownMenuItem>
          )}

          {canDelete ? (
            <DropdownMenuItem onClick={() => setConfirm("delete")} className="text-destructive focus:text-destructive">
              <Trash2 className="mr-2 h-4 w-4" />
              {isTest ? "Delete test store" : "Delete permanently"}
            </DropdownMenuItem>
          ) : store.closed_at ? (
            <DropdownMenuItem disabled>
              <Trash2 className="mr-2 h-4 w-4" />
              Delete unlocks in {DELETE_AFTER_CLOSED_DAYS - (closedDays ?? 0)}d
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>

      <EditStoreDialog
        key={`edit-${store.id}-${editOpen}`}
        store={store}
        open={editOpen}
        onOpenChange={setEditOpen}
      />
      <ResetPasswordDialog
        key={`reset-${store.id}-${resetOpen}`}
        storeId={store.id}
        storeName={store.name}
        open={resetOpen}
        onOpenChange={setResetOpen}
      />
      <ExtendTrialDialog
        key={`trial-${store.id}-${extendTrialOpen}`}
        storeId={String(store.id)}
        storeName={store.name}
        currentTrialEndsAt={store.trial_ends_at ?? null}
        open={extendTrialOpen}
        onOpenChange={setExtendTrialOpen}
      />
      <RecordSubscriptionPaymentDialog
        key={`pay-${store.id}-${paymentOpen}`}
        storeId={Number(store.id)}
        storeName={store.name}
        paidUntil={store.paid_until ?? null}
        open={paymentOpen}
        onOpenChange={setPaymentOpen}
      />
      {active ? (
        <ConfirmByNameDialog
          open={confirm !== null}
          onOpenChange={(next) => {
            if (!next) setConfirm(null);
          }}
          storeName={store.name}
          title={active.title}
          description={active.description}
          confirmLabel={active.confirmLabel}
          destructive={active.destructive}
          requireReason={active.requireReason}
          onConfirm={active.run}
        />
      ) : null}
      <WhatsAppShareButton
        message={welcomeKitMessage}
        defaultPhone={store.phone}
        open={welcomeKitOpen}
        onOpenChange={setWelcomeKitOpen}
      />
    </>
  );
}
