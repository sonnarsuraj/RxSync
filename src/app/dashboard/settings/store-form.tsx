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
          <div className="flex flex-col gap-2 pt-4 border-t border-border mt-2">
            <h3 className="font-semibold text-lg">{t("invoiceBrandingTitle")}</h3>
            <p className="text-sm text-muted-foreground mb-2">{t("invoiceBrandingDescription")}</p>

            <div className="flex flex-col gap-2">
              <Label htmlFor="invoiceTitle">{t("invoiceTitleLabel")}</Label>
              <Input id="invoiceTitle" name="invoiceTitle" placeholder={t("invoiceTitlePlaceholder")} defaultValue={store.invoice_title ?? "TAX INVOICE"} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="invoiceFooterText">{t("invoiceFooterTextLabel")}</Label>
              <Input id="invoiceFooterText" name="invoiceFooterText" placeholder={t("invoiceFooterTextPlaceholder")} defaultValue={store.invoice_footer_text ?? "Thank you for your business!"} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="invoiceNotes">{t("invoiceNotesLabel")}</Label>
              <Input id="invoiceNotes" name="invoiceNotes" placeholder={t("invoiceNotesPlaceholder")} defaultValue={store.invoice_notes ?? "This is a computer generated invoice and does not require a signature."} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="bankDetails">{t("bankDetailsLabel")}</Label>
              <Input id="bankDetails" name="bankDetails" placeholder={t("bankDetailsPlaceholder")} defaultValue={store.bank_details ?? ""} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="signatureUrl">{t("signatureUrlLabel")}</Label>
              <Input id="signatureUrl" name="signatureUrl" type="url" placeholder="https://example.com/signature.png" defaultValue={store.signature_url ?? ""} />
            </div>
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
