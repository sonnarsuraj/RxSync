import { FixedTextSize } from "@/components/fixed-text-size";

// Covers the A4 invoice and its /receipt (80mm thermal) child route.
export default function InvoiceLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <FixedTextSize />
      {children}
    </>
  );
}
