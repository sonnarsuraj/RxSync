"use client";

import { useActionState, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { updateStore, type UpdateStoreState } from "@/lib/actions/admin-stores";

// Note: Base UI Select requires manual rendering or exact composition.
// For admin forms, standard HTML selects with tailwind classes are perfectly robust.
// We'll use a simple native select for Plan and Subscription Status to avoid Base UI composition issues in Dialogs.

const initialState: UpdateStoreState = {};

const errorKeys: Record<string, string> = {
  notAuthenticated: "errorNotAuthenticated",
  notAuthorized: "errorNotAuthorized",
  invalidInput: "errorInvalidInput",
  storeUpdateFailed: "errorStoreUpdateFailed",
};

export type StoreData = {
  id: string | number;
  name: string;
  gstin: string | null;
  phone: string | null;
  address: string | null;
  plan: string;
  plan_term?: string | null;
  subscription_status: string;
  is_active: boolean;
  trial_ends_at?: string | null;
  paid_until?: string | null;
  closed_at?: string | null;
  owner_email?: string | null;
};

// Which statuses actually grant dashboard access — must match
// getAccountAccessBlock() in lib/auth/account-access.ts exactly, since that's
// the function that enforces this for real. Kept in sync manually (no shared
// import — that file is server-only and this is a small, stable list) rather
// than duplicating logic; if you add a status there, add it here too.
const GRANTS_ACCESS: Record<string, boolean> = {
  trial: true,
  active: true,
  past_due: false,
  canceled: false,
  suspended: false,
};

export function EditStoreDialog({
  store,
  open,
  onOpenChange,
}: {
  store: StoreData;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("Admin");
  const [state, formAction, pending] = useActionState(updateStore, initialState);
  const [status, setStatus] = useState(store.subscription_status);
  const [isActive, setIsActive] = useState(store.is_active);

  function handleStatusChange(nextStatus: string) {
    setStatus(nextStatus);
    // Pre-fill the active toggle to match what this status actually means —
    // an admin picking "Suspended" almost never also wants to leave the
    // store reachable, and the previous version of this form made exactly
    // that mistake possible by treating the two as unrelated fields. Still
    // manually overridable below for a genuine edge case.
    if (nextStatus in GRANTS_ACCESS) {
      setIsActive(GRANTS_ACCESS[nextStatus]);
    }
  }

  function handleClose() {
    setStatus(store.subscription_status);
    setIsActive(store.is_active);
    onOpenChange(false);
  }

  // Close dialog on success
  useEffect(() => {
    if (state.success && open) {
      onOpenChange(false);
      // Hack: Next.js useActionState doesn't auto-clear on success,
      // so if we open again it might still say success. In a real app we'd reset.
    }
  }, [state.success, open, onOpenChange]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <form key={open ? `open-${store.id}` : "closed"} action={formAction} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{t("editStoreTitle")}</DialogTitle>
            <DialogDescription>{t("editStoreDescription")}</DialogDescription>
          </DialogHeader>

          <input type="hidden" name="storeId" value={store.id} />

          <div className="flex flex-col gap-2">
            <Label htmlFor="storeName">{t("storeName")}</Label>
            <Input
              id="storeName"
              name="storeName"
              autoComplete="organization"
              defaultValue={state.fields?.storeName ?? store.name}
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="gstin">{t("gstin")}</Label>
              <Input
                id="gstin"
                name="gstin"
                autoCapitalize="characters"
                autoComplete="off"
                maxLength={15}
                defaultValue={state.fields?.gstin ?? (store.gstin || "")}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="phone">{t("phone")}</Label>
              <Input
                id="phone"
                name="phone"
                type="tel"
                autoComplete="tel"
                inputMode="numeric"
                maxLength={10}
                defaultValue={state.fields?.phone ?? (store.phone || "")}
              />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="address">{t("address")}</Label>
            <Input
              id="address"
              name="address"
              autoComplete="street-address"
              defaultValue={state.fields?.address ?? (store.address || "")}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="plan">{t("plan")}</Label>
              <select
                id="plan"
                name="plan"
                defaultValue={store.plan}
                className="flex h-9 w-full items-center justify-between rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm ring-offset-background placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
              >
                <option value="free">{t("planFree")}</option>
                <option value="pro">{t("planPro")}</option>
              </select>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="planTerm">Package</Label>
              <select
                id="planTerm"
                name="planTerm"
                defaultValue={store.plan_term ?? ""}
                className="flex h-9 w-full items-center justify-between rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm ring-offset-background focus:outline-none focus:ring-1 focus:ring-ring"
              >
                <option value="">None (full access)</option>
                <option value="6m">6 months (1 PC + 1 phone, no staff)</option>
                <option value="12m">12 months (2 PCs + 1 phone, staff)</option>
              </select>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="subscription_status">{t("subscriptionStatus")}</Label>
              <select
                id="subscription_status"
                name="subscription_status"
                value={status}
                onChange={(event) => handleStatusChange(event.target.value)}
                className="flex h-9 w-full items-center justify-between rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm ring-offset-background placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
              >
                <option value="trial">{t("statusTrial")}</option>
                <option value="active">{t("statusActive")}</option>
                <option value="past_due">{t("statusPastDue")}</option>
                <option value="canceled">{t("statusCanceled")}</option>
                <option value="suspended">{t("statusSuspended")}</option>
              </select>
              <p className={`text-xs ${GRANTS_ACCESS[status] ? "text-muted-foreground" : "text-destructive"}`}>
                {GRANTS_ACCESS[status]
                  ? t("statusGrantsAccessHint")
                  : t("statusBlocksAccessHint")}
              </p>
            </div>
          </div>

          <div className="flex flex-row items-center justify-between rounded-lg border p-3 shadow-sm mt-2">
            <div className="space-y-0.5">
              <Label htmlFor="is_active_toggle">{t("storeActiveStatus")}</Label>
              <p className="text-sm text-muted-foreground">
                {t("storeActiveStatusDescription")}
              </p>
            </div>
            <input type="hidden" name="is_active" value={isActive.toString()} />
            <input
              id="is_active_toggle"
              type="checkbox"
              checked={isActive}
              onChange={(event) => setIsActive(event.target.checked)}
              className="h-4 w-4 accent-primary"
            />
          </div>

          {state.error ? (
            <p className="text-sm text-destructive" role="alert">
              {t(errorKeys[state.error] ?? "errorStoreUpdateFailed")}
            </p>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={handleClose}>
              {t("cancel")}
            </Button>
            <Button type="submit" disabled={pending} loading={pending}>
              {pending ? t("saving") : t("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
