"use client";

import { useState, useTransition } from "react";
import { MoreHorizontal, Edit, Key, CalendarClock, Crown, Power, MessageCircle } from "lucide-react";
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

export function StoreRowActions({ store }: { store: StoreData }) {
  const t = useTranslations("Admin");
  const [editOpen, setEditOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [extendTrialOpen, setExtendTrialOpen] = useState(false);
  const [welcomeKitOpen, setWelcomeKitOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  const handleQuickPlanChange = (nextPlan: "pro" | "free") => {
    startTransition(async () => {
      const res = await quickUpdateStorePlan(Number(store.id), nextPlan);
      if (res.error) {
        toast.error("Failed to update store plan");
      } else {
        toast.success(`Store plan updated to ${nextPlan.toUpperCase()}`);
      }
    });
  };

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

          <Separator />

          {store.plan === "pro" ? (
            <DropdownMenuItem onClick={() => handleQuickPlanChange("free")}>
              <Crown className="mr-2 h-4 w-4 text-amber-500" />
              Switch to Free Plan
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem onClick={() => handleQuickPlanChange("pro")}>
              <Crown className="mr-2 h-4 w-4 text-emerald-600" />
              Activate Pro Plan
            </DropdownMenuItem>
          )}

          {store.is_active ? (
            <DropdownMenuItem onClick={() => handleQuickStatusToggle(false)} className="text-destructive focus:text-destructive">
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
      <WhatsAppShareButton
        message={welcomeKitMessage}
        defaultPhone={store.phone}
        open={welcomeKitOpen}
        onOpenChange={setWelcomeKitOpen}
      />
    </>
  );
}
