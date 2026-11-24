"use client";

import { useState, type ReactNode } from "react";
import type { ActivityRow } from "@/components/dashboard/dashboard-activity-stream";
import type { DayPoint, HourBucket } from "@/lib/dashboard-desktop";
import { AttentionStrip } from "./components/attention-strip";
import { CashDrawerModal, type CashTally } from "./components/cash-drawer-modal";
import { GreetingActionDeck } from "./components/greeting-action-deck";
import { H1AuditModal, type RxAudit } from "./components/h1-audit-modal";
import { HourlyRushChart } from "./components/hourly-rush-chart";
import { HubTabProvider, type HubTab } from "./components/hub-tab-context";
import { KpiRibbon } from "./components/kpi-ribbon";
import { OperationsHub, type HubLowItem, type HubReturnItem } from "./components/operations-hub";
import { PaymentDonutChart } from "./components/payment-donut-chart";
import { RecentSalesStream } from "./components/recent-sales-stream";
import { RevenueAnalyticsChart } from "./components/revenue-analytics-chart";
import { ExpiredShelfAlert, type ExpiredShelf } from "@/components/expired-shelf-alert";
import { DashboardUpdatedStamp } from "@/components/dashboard-live-refresh";

export type DesktopDashboardProps = {
  storeId: number;
  storeName: string;
  greeting: string;
  userName: string;
  canEdit: boolean;
  // KPIs
  totalSales: number;
  billCount: number;
  changePct: number | null;
  lowStockCount: number;
  expiring30: number;
  returnWindowCount: number;
  udhaarTotal: number;
  udhaarAccounts: number;
  /** What the store owes its suppliers. */
  payableTotal: number;
  payableSuppliers: number;
  /** Today's profit line under the sales figure (server-streamed); null for roles without cost access. */
  profitSlot: ReactNode;
  /** Expired stock still on the shelf (red alert above everything else). */
  expiredShelf: ExpiredShelf;
  canRecordDisposal: boolean;
  /** When the server read these figures (the "Updated" stamp). */
  renderedAt: string;
  // Charts
  series: DayPoint[];
  mix: { cash: number; upi: number; card: number; credit: number; billedTotal: number };
  hours: HourBucket[];
  // Lists
  activityRows: ActivityRow[];
  lowItems: HubLowItem[];
  returnItems: HubReturnItem[];
  // Modals
  tally: CashTally;
  rxAudit: RxAudit;
  // Server-streamed pieces (refills load after the rest of the page)
  /** Slim target + store-health card, rendered after the charts. */
  pulseSlot: ReactNode;
  refillsText: ReactNode;
  refillsPill: ReactNode;
  refillsPanel: ReactNode;
  followUps: { cheques: number; promises: number; licences: number };
};

/**
 * The desktop/laptop dashboard (>= 1024px). Phones and tablets keep their own dashboard in `components/dashboard/*`;
 * the page renders both and CSS shows one. All the interactive state (hub tab, modals) lives here.
 */
export function DesktopDashboardClient(props: DesktopDashboardProps) {
  const [tab, setTab] = useState<HubTab>("lowStock");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [rxOpen, setRxOpen] = useState(false);

  return (
    <HubTabProvider value={{ tab, setTab }}>
      <div className="@container flex flex-col gap-5">
        <GreetingActionDeck
          storeId={props.storeId}
          greeting={props.greeting}
          userName={props.userName}
          storeName={props.storeName}
          canEdit={props.canEdit}
          rxPct={props.rxAudit.pct}
          onOpenRx={() => setRxOpen(true)}
          onOpenDrawer={() => setDrawerOpen(true)}
          liveSlot={<DashboardUpdatedStamp renderedAt={props.renderedAt} />}
        />

        <ExpiredShelfAlert data={props.expiredShelf} canRecordDisposal={props.canRecordDisposal} />

        <AttentionStrip
          lowStockCount={props.lowStockCount}
          expiring30={props.expiring30}
          returnWindowCount={props.returnWindowCount}
          refillsText={props.refillsText}
          refillsPill={props.refillsPill}
          followUps={props.followUps}
        />

        <KpiRibbon
          totalSales={props.totalSales}
          billCount={props.billCount}
          changePct={props.changePct}
          last7={props.series.slice(-7).map((p) => p.total)}
          profitSlot={props.profitSlot}
          lowStockCount={props.lowStockCount}
          expiring30={props.expiring30}
          returnWindowCount={props.returnWindowCount}
          udhaarTotal={props.udhaarTotal}
          udhaarAccounts={props.udhaarAccounts}
          expiredCount={props.expiredShelf.batches}
          payableTotal={props.payableTotal}
          payableSuppliers={props.payableSuppliers}
        />

        <div className="grid grid-cols-1 items-stretch gap-5 @[56rem]:grid-cols-[2.2fr_1fr] [&>*]:min-w-0">
          <RevenueAnalyticsChart series={props.series} />
          <PaymentDonutChart {...props.mix} />
        </div>

        <HourlyRushChart hours={props.hours} />

        {props.pulseSlot}

        <div className="grid grid-cols-1 items-stretch gap-5 @[56rem]:grid-cols-[1.8fr_1.3fr] [&>*]:min-w-0">
          <RecentSalesStream rows={props.activityRows} storeName={props.storeName} />
          <OperationsHub
            canEdit={props.canEdit}
            lowStockCount={props.lowStockCount}
            lowItems={props.lowItems}
            returnWindowCount={props.returnWindowCount}
            returnItems={props.returnItems}
            refillsPanel={props.refillsPanel}
          />
        </div>
      </div>

      <CashDrawerModal open={drawerOpen} onOpenChange={setDrawerOpen} storeId={props.storeId} storeName={props.storeName} tally={props.tally} />
      <H1AuditModal open={rxOpen} onOpenChange={setRxOpen} audit={props.rxAudit} />
    </HubTabProvider>
  );
}
