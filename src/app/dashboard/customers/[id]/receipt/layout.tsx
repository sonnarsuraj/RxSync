import { FixedTextSize } from "@/components/fixed-text-size";

export default function ReceiptVoucherLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <FixedTextSize />
      {children}
    </>
  );
}
