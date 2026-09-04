"use client";

import { useState } from "react";
import { HelpCircle, ChevronDown } from "lucide-react";

interface FAQItem {
  q: string;
  a: string;
}

const FAQ_DATA: FAQItem[] = [
  {
    q: "What happens when my 14-day trial ends?",
    a: "Access pauses until you choose to subscribe. Nothing is charged automatically because we never ask for credit card or payment details during trial setup.",
  },
  {
    q: "Can I bring in my existing medicine list from Excel?",
    a: "Yes — the RxSync Inventory module includes an automatic 1-click Excel/CSV importer. It matches columns, validates GST rates, and previews items before saving.",
  },
  {
    q: "Can I give a free sample medicine on a bill, or record bonus stock from suppliers?",
    a: "Yes to both — RxSync supports 100% free schemes (e.g. Buy 10 Get 1 Free) while preserving exact stock levels and margin calculations without corrupting accounting.",
  },
  {
    q: "Is my pharmacy data safe and isolated from other stores?",
    a: "Yes — every store operates with database-level multi-tenant isolation and strict Row Level Security (RLS). No other store or user can ever see your stock, sales, or customer data.",
  },
  {
    q: "Does RxSync generate GSTR-1 and GSTR-3B filings?",
    a: "Yes — all sales and purchases generate GST-compliant ledgers. You can export complete B2B/B2C monthly summary Excel sheets formatted specifically for your CA.",
  },
];

export function LandingFAQ() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  const toggle = (i: number) => {
    setOpenIndex(openIndex === i ? null : i);
  };

  return (
    <div className="flex flex-col divide-y divide-border/80 overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
      {FAQ_DATA.map((item, i) => {
        const isOpen = openIndex === i;
        return (
          <div key={item.q} className="transition-colors hover:bg-secondary/20">
            <button
              type="button"
              onClick={() => toggle(i)}
              className="flex w-full items-center justify-between gap-4 p-5 text-left font-heading text-sm font-bold text-foreground cursor-pointer focus:outline-none"
            >
              <div className="flex items-center gap-3">
                <HelpCircle className="h-4 w-4 shrink-0 text-primary" />
                <span>{item.q}</span>
              </div>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 ${
                  isOpen ? "rotate-180 text-primary font-bold" : ""
                }`}
              />
            </button>

            {isOpen && (
              <div className="px-5 pb-5 pt-0 pl-12 text-sm leading-relaxed text-muted-foreground animate-fadeIn">
                {item.a}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
