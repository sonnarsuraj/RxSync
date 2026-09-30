"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowUpRight, BadgeCheck, MessageCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buildWhatsAppShareUrl, isPlausiblePhone } from "@/lib/whatsapp";
import type { ChatUIMessage } from "@/app/api/chat/route";

type MessagePart = ChatUIMessage["parts"][number];
type ToolPart = Extract<MessagePart, { type: `tool-${string}` }>;

// Renders a compact, structured card for a tool's actual return data, in
// addition to whatever prose the model writes about it — the model's
// summary can slightly misstate a number; this always shows the real
// values the tool returned. Only tools with something worth visualizing
// get a case here; tools without one (or without output yet) render nothing
// and the model's own text carries the whole reply, same as before this
// existed.
export function ChatToolResult({ part }: { part: ToolPart }) {
  const t = useTranslations("Chat");
  const tFeedback = useTranslations("Feedback");

  if (part.state !== "output-available" || !part.output) return null;
  const output = part.output as Record<string, unknown>;

  switch (part.type) {
    case "tool-getLowStockItems": {
      const items = output.items as { medicineId: number; name: string; quantityOnHand: string }[] | undefined;
      if (!items?.length) return null;

      const handleShareLowStockWhatsApp = () => {
        const lines = [
          "*Low Stock Reorder List - RxSync*",
          ...items.map((it, idx) => `${idx + 1}. ${it.name} — Stock: ${it.quantityOnHand}`),
          "\nPlease supply earliest. Thank you!",
        ];
        window.open(`https://wa.me/?text=${encodeURIComponent(lines.join("\n"))}`, "_blank", "noopener,noreferrer");
      };

      return (
        <ToolCard
          title={t("lowStockLabel")}
          footer={
            <button
              type="button"
              onClick={handleShareLowStockWhatsApp}
              className="flex items-center gap-1.5 text-xs font-medium text-[#25D366] transition-colors hover:text-[#128C7E]"
            >
              <MessageCircle className="size-3.5" />
              {t("shareLowStockWhatsApp")}
            </button>
          }
        >
          {items.map((item, i) => (
            <ToolRow
              key={i}
              label={item.name}
              value={item.quantityOnHand}
              variant="warning"
              href={`/dashboard/purchases/new?medicineId=${item.medicineId}`}
            />
          ))}
        </ToolCard>
      );
    }

    case "tool-getExpiringBatches": {
      const batches = output.batches as { medicineName: string; daysToExpiry: number }[] | undefined;
      if (!batches?.length) return null;
      return (
        <ToolCard title={t("expiringLabel")}>
          {batches.map((batch, i) => (
            <ToolRow
              key={i}
              label={batch.medicineName}
              value={t("daysToExpiry", { days: batch.daysToExpiry })}
              variant={batch.daysToExpiry <= 7 ? "destructive" : "warning"}
            />
          ))}
        </ToolCard>
      );
    }

    case "tool-getTodaySalesSummary": {
      const salesCount = output.salesCount as number | undefined;
      const totalRevenue = output.totalRevenue as string | undefined;
      if (salesCount === undefined || totalRevenue === undefined) return null;
      return (
        <ToolCard title={t("todaySalesLabel")}>
          <ToolRow label={t("salesCountLabel")} value={String(salesCount)} />
          <ToolRow label={t("revenueLabel")} value={totalRevenue} variant="success" />
        </ToolCard>
      );
    }

    case "tool-searchCustomerBalance": {
      const customers = output.customers as { name: string; phone?: string; outstandingBalance: string }[] | undefined;
      if (!customers?.length) return null;
      return (
        <ToolCard title={t("customerBalanceLabel")}>
          {customers.map((customer, i) => {
            const hasPlausiblePhone = customer.phone && isPlausiblePhone(customer.phone);
            const handleCustomerWhatsApp = hasPlausiblePhone
              ? (e: React.MouseEvent) => {
                  e.stopPropagation();
                  const message = `Dear ${customer.name}, your outstanding Udhaar balance at our store is ${customer.outstandingBalance}. Kindly clear the dues when convenient. Thank you!`;
                  window.open(buildWhatsAppShareUrl(customer.phone!, message), "_blank", "noopener,noreferrer");
                }
              : undefined;

            return (
              <ToolRow
                key={i}
                label={customer.name}
                value={customer.outstandingBalance}
                whatsappAction={
                  handleCustomerWhatsApp ? (
                    <button
                      type="button"
                      onClick={handleCustomerWhatsApp}
                      title={t("shareWhatsApp")}
                      aria-label={t("shareWhatsApp")}
                      className="flex size-6 shrink-0 items-center justify-center rounded-full text-[#25D366] transition-colors hover:bg-[#25D366]/15 hover:text-[#128C7E]"
                    >
                      <MessageCircle className="size-3.5" />
                    </button>
                  ) : null
                }
              />
            );
          })}
        </ToolCard>
      );
    }

    case "tool-searchMedicineStock": {
      const medicines = output.medicines as { name: string; quantityOnHand: string }[] | undefined;
      if (!medicines?.length) return null;
      return (
        <ToolCard title={t("medicineStockLabel")}>
          {medicines.map((medicine, i) => (
            <ToolRow key={i} label={medicine.name} value={medicine.quantityOnHand} />
          ))}
        </ToolCard>
      );
    }

    case "tool-checkTicketStatus": {
      const tickets = output.tickets as { id: number; title: string; status: "open" | "in_progress" | "resolved" }[] | undefined;
      if (!tickets?.length) return null;
      return (
        <ToolCard title={t("myTicketsLabel")}>
          {tickets.map((ticket) => (
            <ToolRow
              key={ticket.id}
              label={ticket.title}
              value={tFeedback(`status_${ticket.status}`)}
              variant={ticket.status === "resolved" ? "success" : "secondary"}
            />
          ))}
        </ToolCard>
      );
    }

    case "tool-fileFeedbackTicket": {
      const filed = output.filed as boolean | undefined;
      if (!filed) return null;
      return (
        <Badge variant="success" className="w-fit">
          {t("ticketFiledLabel")}
        </Badge>
      );
    }

    case "tool-checkStoreGstSetup": {
      const gstinSet = output.gstinSet as boolean | undefined;
      if (gstinSet === undefined) return null;
      return (
        <Badge variant={gstinSet ? "success" : "warning"} className="w-fit">
          {gstinSet ? t("gstinSetLabel") : t("gstinNotSetLabel")}
        </Badge>
      );
    }

    default:
      return null;
  }
}

function ToolCard({ title, children, footer }: { title: string; children: React.ReactNode; footer?: React.ReactNode }) {
  const t = useTranslations("Chat");
  return (
    <div className="w-full min-w-0 overflow-hidden rounded-xl border border-border bg-card/70">
      <div className="flex items-center justify-between gap-2 border-b border-border/70 px-3 py-1.5">
        <p className="text-xs font-semibold text-muted-foreground">{title}</p>
        <span className="flex shrink-0 items-center gap-1 text-[0.65rem] text-muted-foreground/80">
          <BadgeCheck className="size-3" />
          {t("verifiedFromData")}
        </span>
      </div>
      <div className="flex flex-col divide-y divide-border/50">{children}</div>
      {footer && <div className="border-t border-border/60 bg-secondary/30 px-3 py-1.5">{footer}</div>}
    </div>
  );
}

function ToolRow({
  label,
  value,
  variant = "outline",
  href,
  whatsappAction,
}: {
  label: string;
  value: string;
  variant?: "outline" | "warning" | "destructive" | "success" | "secondary";
  href?: string;
  whatsappAction?: React.ReactNode;
}) {
  const content = (
    <>
      <span className="truncate text-sm">{label}</span>
      <span className="flex shrink-0 items-center gap-1.5">
        <Badge variant={variant}>{value}</Badge>
        {whatsappAction}
        {href && <ArrowUpRight className="size-3.5 text-muted-foreground" />}
      </span>
    </>
  );

  if (href) {
    return (
      <Link
        href={href}
        className="flex items-center justify-between gap-2 px-3 py-1.5 transition-colors hover:bg-secondary/60"
      >
        {content}
      </Link>
    );
  }

  return <div className="flex items-center justify-between gap-2 px-3 py-1.5">{content}</div>;
}
