"use client";

import { useMemo } from "react";
import { 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer,
  Legend,
  PieChart,
  Pie,
  Cell
} from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { format, parseISO, subMonths } from "date-fns";
import { PieChart as PieIcon, TrendingUp } from "lucide-react";

// Theme-aligned palette matching RxSync Cream & Sage tokens:
// #4b7355 (Primary Sage), #c2a15a (Warm Ochre), #8a5a12 (Amber)
const CHART_COLORS = {
  pro: "#4b7355",
  free: "#c2a15a",
  trial: "#8a5a12",
};

type Store = {
  id: string;
  plan: string;
  created_at: string;
};

export function AnalyticsCharts({ stores }: { stores: Store[] }) {
  const signupsData = useMemo(() => {
    const months: Record<string, { free: number; pro: number }> = {};
    
    // Initialize last 6 months
    for (let i = 5; i >= 0; i--) {
      const d = subMonths(new Date(), i);
      const monthStr = format(d, 'MM/yy');
      months[monthStr] = { free: 0, pro: 0 };
    }

    stores.forEach(store => {
      if (!store.created_at) return;
      try {
        const monthStr = format(parseISO(store.created_at), 'MM/yy');
        if (months[monthStr]) {
          if (store.plan === 'pro') months[monthStr].pro += 1;
          else months[monthStr].free += 1;
        }
      } catch {
        // Skip invalid dates safely
      }
    });

    return Object.keys(months).map(key => ({
      name: key,
      Free: months[key].free,
      Pro: months[key].pro
    }));
  }, [stores]);

  const planDistribution = useMemo(() => {
    let free = 0;
    let pro = 0;
    stores.forEach(s => {
      if (s.plan === 'pro') pro++;
      else free++;
    });
    return [
      { name: 'Free Plan', value: free, color: CHART_COLORS.free },
      { name: 'Pro Plan', value: pro, color: CHART_COLORS.pro }
    ];
  }, [stores]);

  const totalSignups6Months = useMemo(() => {
    return signupsData.reduce((acc, curr) => acc + curr.Free + curr.Pro, 0);
  }, [signupsData]);

  const hasStoreData = stores.length > 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* Sign-ups Bar Chart */}
      <Card className="border-border/80 shadow-xs">
        <CardHeader className="flex flex-row items-center justify-between pb-2 border-b border-border/40">
          <div>
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-primary" />
              Sign-ups Over Time
            </CardTitle>
            <CardDescription className="text-xs">
              New pharmacy stores joined in the last 6 months
            </CardDescription>
          </div>
          <span className="text-xs font-semibold px-2.5 py-1 rounded-md bg-primary/10 text-primary border border-primary/20">
            +{totalSignups6Months} total
          </span>
        </CardHeader>
        <CardContent className="pt-4">
          {!hasStoreData ? (
            <div className="flex h-[280px] items-center justify-center text-xs text-muted-foreground italic">
              No store registration data recorded yet.
            </div>
          ) : (
            <div className="h-[280px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={signupsData} margin={{ top: 15, right: 20, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" opacity={0.6} />
                  <XAxis 
                    dataKey="name" 
                    tickLine={false} 
                    axisLine={{ stroke: 'var(--border)' }}
                    tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }}
                  />
                  <YAxis 
                    allowDecimals={false} 
                    tickLine={false} 
                    axisLine={false}
                    tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }}
                  />
                  <Tooltip 
                    cursor={{ fill: 'rgba(75, 115, 85, 0.06)' }}
                    formatter={(value: any, name: any) => [`${value} stores`, name]}
                    contentStyle={{ 
                      backgroundColor: 'var(--popover)', 
                      borderColor: 'var(--border)', 
                      color: 'var(--popover-foreground)',
                      borderRadius: '12px', 
                      boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1)',
                      fontSize: '12px'
                    }}
                  />
                  <Legend 
                    wrapperStyle={{ paddingTop: '10px', fontSize: '12px' }}
                  />
                  <Bar dataKey="Free" stackId="a" fill={CHART_COLORS.free} radius={[0, 0, 4, 4]} barSize={28} />
                  <Bar dataKey="Pro" stackId="a" fill={CHART_COLORS.pro} radius={[6, 6, 0, 0]} barSize={28} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Plan Distribution Donut Chart */}
      <Card className="border-border/80 shadow-xs">
        <CardHeader className="flex flex-row items-center justify-between pb-2 border-b border-border/40">
          <div>
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <PieIcon className="h-4 w-4 text-primary" />
              Plan Distribution
            </CardTitle>
            <CardDescription className="text-xs">
              Breakdown of current pharmacy subscriptions
            </CardDescription>
          </div>
          <span className="text-xs font-semibold px-2.5 py-1 rounded-md bg-secondary text-secondary-foreground border border-border/60">
            {stores.length} Workspaces
          </span>
        </CardHeader>
        <CardContent className="pt-4">
          {!hasStoreData ? (
            <div className="flex h-[280px] items-center justify-center text-xs text-muted-foreground italic">
              No subscription data available.
            </div>
          ) : (
            <>
              <div className="h-[280px] w-full flex items-center justify-center relative">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={planDistribution}
                      cx="50%"
                      cy="50%"
                      innerRadius={65}
                      outerRadius={95}
                      paddingAngle={4}
                      dataKey="value"
                      stroke="var(--card)"
                      strokeWidth={3}
                    >
                      {planDistribution.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip 
                      contentStyle={{ 
                        backgroundColor: 'var(--popover)', 
                        borderColor: 'var(--border)', 
                        color: 'var(--popover-foreground)',
                        borderRadius: '12px', 
                        boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1)',
                        fontSize: '12px'
                      }}
                      formatter={(val: any, name: any) => [`${val} stores`, name]}
                    />
                  </PieChart>
                </ResponsiveContainer>

                {/* Donut Center Overlay Text */}
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className="text-2xl font-extrabold text-foreground">{stores.length}</span>
                  <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Stores</span>
                </div>
              </div>

              {/* Custom Legend Pill Indicators */}
              <div className="flex items-center justify-center gap-6 mt-1 pt-2 border-t border-border/40">
                {planDistribution.map((item) => {
                  const pct = stores.length > 0 ? Math.round((item.value / stores.length) * 100) : 0;
                  return (
                    <div key={item.name} className="flex items-center gap-2 text-xs">
                      <span className="h-3 w-3 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                      <span className="font-medium text-foreground">{item.name}:</span>
                      <span className="font-bold text-foreground">{item.value} ({pct}%)</span>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
