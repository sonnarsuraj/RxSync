"use client";

import { Copy, FileText } from "lucide-react";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { WhatsAppShareButton } from "@/components/whatsapp-share-button";
import { buildWhatsAppShareUrl, isPlausiblePhone } from "@/lib/whatsapp";

/** "Send statement" (wa.me link with the message ready) + "Copy text". The message is built on the server in the user's language. */
export function StatementActions({ phone, text }: { phone: string | null; text: string }) {
  const t = useTranslations("CustomersPlus");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t("statementCopied"));
    } catch {
      toast.error(t("statementCopyFailed"));
    }
  };

  const hasPhone = !!phone && isPlausiblePhone(phone);
  return (
    <>
      {hasPhone ? (
        <Button
          variant="outline"
          className="flex-1 gap-1.5 whitespace-nowrap sm:flex-none"
          render={<a href={buildWhatsAppShareUrl(phone!, text)} target="_blank" rel="noopener noreferrer" />}
          nativeButton={false}
        >
          <FileText className="h-4 w-4" />
          {t("sendStatement")}
        </Button>
      ) : (
        <WhatsAppShareButton defaultPhone={phone} message={text} label={t("sendStatement")} size="default" className="flex-1 whitespace-nowrap sm:flex-none" />
      )}
      <Button type="button" variant="outline" className="flex-1 gap-1.5 whitespace-nowrap sm:flex-none" onClick={copy}>
        <Copy className="h-4 w-4" />
        {t("copyStatement")}
      </Button>
    </>
  );
}
