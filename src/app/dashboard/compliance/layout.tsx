import type { ReactNode } from "react";
import { ComplianceTabs } from "./compliance-tabs";

export default function ComplianceLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-4">
      <ComplianceTabs />
      {children}
    </div>
  );
}
