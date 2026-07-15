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
            <Input id="storeName" name="storeName" defaultValue={state.fields?.storeName ?? store.name} required />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="gstin">{t("gstin")}</Label>
              <Input id="gstin" name="gstin" defaultValue={state.fields?.gstin ?? store.gstin ?? ""} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="storePhone">{t("phone")}</Label>
              <Input
                id="storePhone"
                name="phone"
                type="tel"
                defaultValue={state.fields?.phone ?? store.phone ?? ""}
              />
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="address">{t("address")}</Label>
            <Input id="address" name="address" defaultValue={state.fields?.address ?? store.address ?? ""} />
          </div>
          <div className="flex flex-col gap-2 pt-4 border-t border-border mt-2">
            <h3 className="font-semibold text-lg">Invoice Branding</h3>
            <p className="text-sm text-muted-foreground mb-2">Customize the appearance of your printed invoices.</p>
            
            <div className="flex flex-col gap-2">
              <Label htmlFor="invoiceTitle">Invoice Title</Label>
              <Input id="invoiceTitle" name="invoiceTitle" placeholder="e.g. TAX INVOICE" defaultValue={state.fields?.invoiceTitle ?? store.invoice_title ?? "TAX INVOICE"} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="invoiceFooterText">Footer Text</Label>
              <Input id="invoiceFooterText" name="invoiceFooterText" placeholder="e.g. Thank you for your business!" defaultValue={state.fields?.invoiceFooterText ?? store.invoice_footer_text ?? "Thank you for your business!"} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="invoiceNotes">Invoice Notes / Terms</Label>
              <Input id="invoiceNotes" name="invoiceNotes" placeholder="e.g. This is a computer generated invoice." defaultValue={state.fields?.invoiceNotes ?? store.invoice_notes ?? "This is a computer generated invoice and does not require a signature."} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="bankDetails">Bank Details</Label>
              <Input id="bankDetails" name="bankDetails" placeholder="e.g. Acct Name, Acct No, IFSC" defaultValue={state.fields?.bankDetails ?? store.bank_details ?? ""} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="signatureUrl">Digital Signature URL</Label>
              <Input id="signatureUrl" name="signatureUrl" type="url" placeholder="https://example.com/signature.png" defaultValue={state.fields?.signatureUrl ?? store.signature_url ?? ""} />
            </div>
          </div>
          
          {state.error ? (
            <p className="text-sm text-destructive" role="alert">
              {t(errorKeys[state.error] ?? "errorStoreSaveFailed")}
            </p>
          ) : null}
        </CardContent>
        <CardFooter className="justify-end">
          <Button type="submit" disabled={pending}>
            {pending ? tCommon("loading") : tCommon("save")}
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}
