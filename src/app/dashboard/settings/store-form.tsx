"use client";

import { useActionState, useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { updateStoreDetails, type StoreDetailsFormState } from "@/lib/actions/settings";

const initialState: StoreDetailsFormState = {};

const errorKeys: Record<string, string> = {
  invalidInput: "errorInvalidInput",
  invalidPhone: "errorInvalidPhone",
  invalidGstin: "errorInvalidGstin",
  notAuthorized: "errorStoreNotAuthorized",
  saveFailed: "errorStoreSaveFailed",
};

type Store = {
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
};

export function StoreForm({ store }: { store: Store }) {
  const t = useTranslations("Settings");
  const tCommon = useTranslations("Common");
  const [state, formAction, pending] = useActionState(updateStoreDetails, initialState);

  const prevStateRef = useRef(state);
  useEffect(() => {
    if (state !== prevStateRef.current) {
      prevStateRef.current = state;
      if (state.success) toast.success(t("storeSaved"));
    }
  }, [state, t]);

  return (
    <Card>
      <form action={formAction} className="contents">
        <CardHeader>
          <CardTitle>{t("storeTitle")}</CardTitle>
          <CardDescription>{t("storeDescription")}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="storeName">{t("storeName")}</Label>
            <Input id="storeName" name="storeName" defaultValue={store.name} required />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="gstin">{t("gstin")}</Label>
              <Input id="gstin" name="gstin" defaultValue={store.gstin ?? ""} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="storePhone">{t("phone")}</Label>
              <Input
                id="storePhone"
                name="phone"
                type="tel"
                defaultValue={store.phone ?? ""}
              />
            </div>
            <div className="col-span-2 flex flex-col gap-2">
              <Label htmlFor="drugLicenseNo">{t("drugLicenseNo")}</Label>
              <Input
                id="drugLicenseNo"
                name="drugLicenseNo"
                maxLength={120}
                placeholder={t("drugLicenseNoPlaceholder")}
                defaultValue={store.drug_license_no ?? ""}
              />
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="address">{t("address")}</Label>
            <Input id="address" name="address" defaultValue={store.address ?? ""} />
          </div>
          {state.error ? (
            <p className="text-sm text-destructive" role="alert">
              {t(errorKeys[state.error] ?? "errorStoreSaveFailed")}
            </p>
          ) : null}
        </CardContent>
        <CardFooter className="justify-end">
          <Button type="submit" disabled={pending} loading={pending}>
            {pending ? tCommon("loading") : tCommon("save")}
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}
