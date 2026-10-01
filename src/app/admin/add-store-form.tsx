"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createStore, type CreateStoreState } from "@/lib/actions/stores";

const initialState: CreateStoreState = {};

const errorKeys: Record<string, string> = {
  notAuthenticated: "errorNotAuthenticated",
  notAuthorized: "errorNotAuthorized",
  invalidInput: "errorInvalidInput",
  invalidPhone: "errorInvalidPhone",
  invalidGstin: "errorInvalidGstin",
  ownerCreationFailed: "errorOwnerCreationFailed",
  storeCreationFailed: "errorStoreCreationFailed",
};

export function AddStoreForm() {
  const t = useTranslations("Admin");
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(createStore, initialState);

  function handleOpenChange(next: boolean) {
    setOpen(next);
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger render={<Button>{t("addStore")}</Button>} />
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        {state.success ? (
          <>
            <DialogHeader>
              <DialogTitle>{t("storeCreatedTitle")}</DialogTitle>
              <DialogDescription>
                {t("storeCreatedDescription")}
              </DialogDescription>
            </DialogHeader>
            <dl className="grid grid-cols-3 gap-2 text-sm">
              <dt className="text-muted-foreground">{t("storeName")}</dt>
              <dd className="col-span-2 font-medium">{state.success.storeName}</dd>
              <dt className="text-muted-foreground">{t("ownerEmail")}</dt>
              <dd className="col-span-2 font-medium">{state.success.ownerEmail}</dd>
              <dt className="text-muted-foreground">{t("temporaryPassword")}</dt>
              <dd className="col-span-2 font-mono font-medium">
                {state.success.temporaryPassword}
              </dd>
            </dl>
            <DialogFooter>
              <Button onClick={() => setOpen(false)}>{t("done")}</Button>
            </DialogFooter>
          </>
        ) : (
          <form key={open ? "open" : "closed"} action={formAction} className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>{t("addStoreTitle")}</DialogTitle>
              <DialogDescription>{t("addStoreDescription")}</DialogDescription>
            </DialogHeader>

            <div className="flex flex-col gap-2">
              <Label htmlFor="storeName">{t("storeName")}</Label>
              <Input id="storeName" name="storeName" defaultValue={state.fields?.storeName ?? ""} autoComplete="organization" required />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-2">
                <Label htmlFor="gstin">{t("gstin")}</Label>
                <Input
                  id="gstin"
                  name="gstin" defaultValue={state.fields?.gstin ?? ""}
                  autoCapitalize="characters"
                  autoComplete="off"
                  maxLength={15}
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="phone">{t("phone")}</Label>
                <Input
                  id="phone"
                  name="phone" defaultValue={state.fields?.phone ?? ""}
                  type="tel"
                  autoComplete="tel"
                  inputMode="numeric"
                  maxLength={10}
                />
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="address">{t("address")}</Label>
              <Input id="address" name="address" defaultValue={state.fields?.address ?? ""} autoComplete="street-address" />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="ownerFullName">{t("ownerFullName")}</Label>
              <Input id="ownerFullName" name="ownerFullName" defaultValue={state.fields?.ownerFullName ?? ""} autoComplete="name" required />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="ownerEmail">{t("ownerEmail")}</Label>
              <Input
                id="ownerEmail"
                name="ownerEmail" defaultValue={state.fields?.ownerEmail ?? ""}
                type="email"
                autoComplete="email"
                required
              />
            </div>

            {state.error ? (
              <p className="text-sm text-destructive" role="alert">
                {t(errorKeys[state.error] ?? "errorStoreCreationFailed")}
              </p>
            ) : null}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                {t("cancel")}
              </Button>
              <Button type="submit" disabled={pending} loading={pending}>
                {pending ? t("creating") : t("create")}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
