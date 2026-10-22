"use client";

import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Copy, MessageCircle, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { digestWhatsAppUrl } from "@/lib/digest";

/** Share / copy / print buttons. `text` is the already-formatted digest message. */
export function DigestActions({ text }: { text: string }) {
  const t = useTranslations("Digest");

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t("copied"));
    } catch {
      toast.error(t("copyFailed"));
    }
  }

  return (
    <div className="flex flex-wrap gap-2 print:hidden">
      <Button
        render={<a href={digestWhatsAppUrl(text)} target="_blank" rel="noopener noreferrer" />}
        className="h-10 whitespace-nowrap bg-[#25D366] text-white hover:bg-[#128C7E]"
      >
        <MessageCircle className="h-4 w-4" aria-hidden />
        {t("shareWhatsApp")}
      </Button>
      <Button type="button" variant="outline" className="h-10 whitespace-nowrap" onClick={copy}>
        <Copy className="h-4 w-4" aria-hidden />
        {t("copyText")}
      </Button>
      <Button type="button" variant="outline" className="h-10 whitespace-nowrap" onClick={() => window.print()}>
        <Printer className="h-4 w-4" aria-hidden />
        {t("print")}
      </Button>
    </div>
  );
}
