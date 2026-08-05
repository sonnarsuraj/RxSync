"use client";

import { useState } from "react";
import { MoreHorizontal, Edit, Key, CalendarClock } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useTranslations } from "next-intl";
import { EditStoreDialog, type StoreData } from "./edit-store-dialog";
import { ResetPasswordDialog } from "./reset-password-dialog";
import { ExtendTrialDialog } from "./extend-trial-dialog";

export function StoreRowActions({ store }: { store: StoreData }) {
  const t = useTranslations("Admin");
  const [editOpen, setEditOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [extendTrialOpen, setExtendTrialOpen] = useState(false);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button variant="ghost" className="h-8 w-8 p-0">
              <span className="sr-only">{t("openMenu")}</span>
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          }
        />
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => setEditOpen(true)}>
            <Edit className="mr-2 h-4 w-4" />
            {t("editStore")}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setExtendTrialOpen(true)}>
            <CalendarClock className="mr-2 h-4 w-4" />
            Extend trial
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setResetOpen(true)} className="text-destructive focus:text-destructive">
            <Key className="mr-2 h-4 w-4" />
            {t("resetOwnerPassword")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Render Dialogs outside the DropdownMenu to avoid nesting issues */}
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
    </>
  );
}
