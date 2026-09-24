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
    a: "Access pauses until you contact us to move to a paid plan. Nothing is charged automatically because we never ask for credit card or payment details during trial setup.",
  },
  {
    q: "Can I bring in my existing medicine list from Excel?",
    a: "Yes — the Inventory page has an Excel/CSV importer. You upload your file, match its columns to RxSync's fields (including opening stock, cost, batch and expiry), and preview the rows before importing.",
  },
  {
    q: "Can I give a free sample medicine on a bill, or record bonus stock from suppliers?",
    a: "Yes to both — you can add free units on a sale and record free (bonus) quantity from a supplier on a purchase. Free units leave stock like any other and their cost is counted in your profit reports.",
  },
  {
    q: "Is my pharmacy data safe and isolated from other stores?",
    a: "Each store's data is kept separate from every other store at the database level using Row Level Security (RLS), so other stores cannot see your stock, sales or customers. RxSync platform administrators can open a store for support.",
  },
  {
    q: "Can I get GSTR-1 and GSTR-3B data out of RxSync?",
    a: "Yes — download GSTR-1 as a JSON file (or B2C and HSN summaries as CSV) and a GSTR-3B summary as CSV to hand to your CA. RxSync does not file returns for you, and GSTR-1 B2B stays empty because customer GSTINs are not captured yet.",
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
