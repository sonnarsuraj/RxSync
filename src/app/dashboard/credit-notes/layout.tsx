import { FixedTextSize } from "@/components/fixed-text-size";

export default function CreditNotesLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <FixedTextSize />
      {children}
    </>
  );
}
