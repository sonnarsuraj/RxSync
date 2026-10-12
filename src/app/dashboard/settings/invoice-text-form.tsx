"use client";

import { useActionState, useEffect, useRef, useState } from "react";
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
import { updateInvoiceText, type StoreDetailsFormState } from "@/lib/actions/settings";

const initialState: StoreDetailsFormState = {};

const errorKeys: Record<string, string> = {
  invalidInput: "errorInvalidInput",
  notAuthorized: "errorStoreNotAuthorized",
  saveFailed: "errorStoreSaveFailed",
};

// Same fallbacks the invoice itself prints when a field is left empty.
const DEFAULT_TITLE = "TAX INVOICE";
const DEFAULT_FOOTER = "Thank you for your business!";
const DEFAULT_NOTES = "This is a computer generated invoice and does not require a signature.";

type Props = {
  store: {
    name: string;
    address: string | null;
    gstin: string | null;
    drug_license_no?: string | null;
    invoice_title: string | null;
    invoice_footer_text: string | null;
    invoice_notes: string | null;
    bank_details: string | null;
  };
};

export function InvoiceTextForm({ store }: Props) {
  const t = useTranslations("Settings");
  const tCommon = useTranslations("Common");
  const [state, formAction, pending] = useActionState(updateInvoiceText, initialState);

  const [title, setTitle] = useState(store.invoice_title ?? DEFAULT_TITLE);
  const [footer, setFooter] = useState(store.invoice_footer_text ?? DEFAULT_FOOTER);
  const [notes, setNotes] = useState(store.invoice_notes ?? DEFAULT_NOTES);
  const [bank, setBank] = useState(store.bank_details ?? "");

  const prevStateRef = useRef(state);
  useEffect(() => {
    if (state !== prevStateRef.current) {
      prevStateRef.current = state;
      if (state.success) toast.success(t("invoiceSaved"));
    }
  }, [state, t]);

  return (
    <Card>
      <form action={formAction} className="contents">
        <CardHeader>
          <CardTitle>{t("invoiceTextTitle")}</CardTitle>
          <CardDescription>{t("invoiceTextDescription")}</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-6 2xl:grid-cols-2">
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="invoiceTitle">{t("invoiceTitleLabel")}</Label>
              <Input
                id="invoiceTitle"
                name="invoiceTitle"
                placeholder={t("invoiceTitlePlaceholder")}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="invoiceFooterText">{t("invoiceFooterTextLabel")}</Label>
              <Input
                id="invoiceFooterText"
                name="invoiceFooterText"
                placeholder={t("invoiceFooterTextPlaceholder")}
                value={footer}
                onChange={(e) => setFooter(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="invoiceNotes">{t("invoiceNotesLabel")}</Label>
              <Input
                id="invoiceNotes"
                name="invoiceNotes"
                placeholder={t("invoiceNotesPlaceholder")}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="bankDetails">{t("bankDetailsLabel")}</Label>
              <Input
                id="bankDetails"
                name="bankDetails"
                placeholder={t("bankDetailsPlaceholder")}
                value={bank}
                onChange={(e) => setBank(e.target.value)}
              />
            </div>
          </div>

          {/* Live preview: updates as you type. Store identity (name, address,
              GSTIN, licence) comes from Store details; logo and signature are
              set in the card below. */}
          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t("invoicePreview")}
            </span>
            <div
              aria-hidden
              className="flex flex-col gap-3 rounded-xl border border-dashed border-border bg-muted/30 p-4 text-center"
            >
              <div>
                <p className="text-[0.625rem] font-bold uppercase tracking-widest text-primary">
                  {title.trim() || DEFAULT_TITLE}
                </p>
                <p className="mt-1 font-heading text-base font-bold text-foreground">{store.name}</p>
                {store.address ? (
                  <p className="text-[0.6875rem] text-muted-foreground">{store.address}</p>
                ) : null}
                <p className="mt-0.5 text-[0.6875rem] text-muted-foreground">
                  {[store.gstin ? `GSTIN: ${store.gstin}` : null, store.drug_license_no ? `DL: ${store.drug_license_no}` : null]
                    .filter(Boolean)
                    .join(" · ") || "—"}
                </p>
              </div>
              <div className="rounded-lg bg-card px-3 py-2 text-[0.6875rem] text-muted-foreground">
                <span className="font-mono">Dolo 650 · B204 · 2 × ₹34.50 · ₹62.10</span>
              </div>
              <div className="flex flex-col gap-0.5 text-[0.6875rem] text-muted-foreground">
                {bank.trim() ? <p className="font-mono text-foreground">{bank.trim()}</p> : null}
                {notes.trim() ? <p>{notes.trim()}</p> : null}
                <p className="font-semibold text-foreground">{footer.trim() || DEFAULT_FOOTER}</p>
              </div>
            </div>
          </div>

          {state.error ? (
            <p className="text-sm text-destructive 2xl:col-span-2" role="alert">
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
