"use client";

import { useState, useMemo, useEffect } from "react";
import { useRouter } from "next/navigation";
import { formatCurrency } from "@/lib/utils";
import { MoreVertical, Calendar, Check, Filter } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type DayPoint = { label: string; date: string; total: number };
type PresetType = "today" | "3days" | "week" | "month" | "custom";

export function SalesTrendChart({
  data,
  onRangeChange,
  hideCustomDate = false,
  defaultPreset = "month",
  showTitle = true,
}: {
  data: DayPoint[];
  onRangeChange?: (range: { type: string; from?: string; to?: string; days?: number }) => void;
  hideCustomDate?: boolean;
  defaultPreset?: PresetType;
  showTitle?: boolean;
}) {
  const router = useRouter();
  const [hovered, setHovered] = useState<number | null>(null);
  const [mounted, setMounted] = useState(false);
  const [activePreset, setActivePreset] = useState<PresetType>(defaultPreset);
  const [showCustomInput, setShowCustomInput] = useState(false);
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => setMounted(true), 50);
    return () => clearTimeout(timer);
  }, []);

  // Filter raw data in-place for Today, 3 Days, Week (7 Days), Month (30 Days)
  const filteredRawData = useMemo(() => {
    if (!data || data.length === 0) return [];

    if (activePreset === "today") {
      return data.slice(-1);
    }
    if (activePreset === "3days") {
      return data.slice(-3);
    }
    if (activePreset === "week") {
      return data.slice(-7);
    }
    if (activePreset === "month") {
      return data.slice(-30);
    }
    if (activePreset === "custom" && customFrom && customTo) {
      const match = data.filter((d) => d.date >= customFrom && d.date <= customTo);
      if (match.length > 0) return match;
    }

    return data;
  }, [data, activePreset, customFrom, customTo]);

  // Smart auto-aggregation for long date ranges (e.g. > 60 days or multi-year)
  const chartData = useMemo(() => {
    if (!filteredRawData || filteredRawData.length === 0) return [];
    if (filteredRawData.length <= 60) return filteredRawData;

    const isMultiYear = filteredRawData.length > 365;
    const groups: { [key: string]: { label: string; date: string; total: number } } = {};

    filteredRawData.forEach((pt) => {
      let groupKey = pt.date;
      let groupLabel = pt.label;

      if (isMultiYear) {
        groupKey = pt.date.substring(0, 7);
        const [yearStr, monthStr] = groupKey.split("-");
        const dateObj = new Date(parseInt(yearStr, 10), parseInt(monthStr, 10) - 1, 1);
        groupLabel = dateObj.toLocaleDateString("en-US", { month: "short", year: "2-digit" });
      } else {
        const d = new Date(pt.date);
        const startOfWeek = new Date(d);
        startOfWeek.setDate(d.getDate() - d.getDay());
        groupKey = startOfWeek.toISOString().substring(0, 10);
        groupLabel = startOfWeek.toLocaleDateString("en-US", { month: "short", day: "numeric" });
      }

      if (!groups[groupKey]) {
        groups[groupKey] = { label: groupLabel, date: groupKey, total: 0 };
      }
      groups[groupKey].total += pt.total;
    });

    return Object.values(groups);
  }, [filteredRawData]);

  const totalPeriodRevenue = useMemo(() => chartData.reduce((sum, p) => sum + p.total, 0), [chartData]);
  const max = useMemo(() => Math.max(1, ...chartData.map((point) => point.total)), [chartData]);
  const labelStep = useMemo(() => Math.max(1, Math.ceil(chartData.length / 12)), [chartData]);

  const handleSelectPreset = (preset: PresetType) => {
    setActivePreset(preset);
    if (preset !== "custom") {
      setShowCustomInput(false);
    } else {
      setShowCustomInput(true);
    }

    if (onRangeChange) {
      if (preset === "today") onRangeChange({ type: "today", days: 1 });
      else if (preset === "3days") onRangeChange({ type: "3days", days: 3 });
      else if (preset === "week") onRangeChange({ type: "week", days: 7 });
      else if (preset === "month") onRangeChange({ type: "month", days: 30 });
    }
  };

  const applyCustomFilter = () => {
    if (!customFrom || !customTo) return;
    if (onRangeChange) {
      onRangeChange({ type: "custom", from: customFrom, to: customTo });
    } else {
      router.push(`/dashboard/reports?from=${customFrom}&to=${customTo}`);
    }
  };

  const getDynamicTitle = () => {
    switch (activePreset) {
      case "today":
        return "Sales, Today";
      case "3days":
        return "Sales, Last 3 Days";
      case "week":
        return "Sales, Last 7 Days";
      case "month":
        return "Sales, Last 30 Days";
      case "custom":
        return customFrom && customTo ? `Sales (${customFrom} to ${customTo})` : "Sales Trend";
      default:
        return "Sales Trend";
    }
  };

  const getPresetLabel = () => {
    if (chartData.length > 60) return `${chartData.length} Days Span`;
    switch (activePreset) {
      case "today":
        return "Today";
      case "3days":
        return "3 Days";
      case "week":
        return "Last 7 Days";
      case "month":
        return "Last 30 Days";
      case "custom":
        return "Custom Range";
      default:
        return "Last 30 Days";
    }
  };

  return (
    <div className="flex flex-col gap-3 w-full">
      {/* Top Header Row with Dynamic Title */}
      <div className="flex items-center justify-between gap-2 pb-1 border-b border-border/40">
        {showTitle ? (
          <h3 className="text-sm font-semibold text-foreground tracking-tight">
            {getDynamicTitle()}
          </h3>
        ) : (
          <div />
        )}

        <div className="flex items-center gap-1.5">
          {/* Three Dots Filter Dropdown Menu */}
          <DropdownMenu>
            <DropdownMenuTrigger className="h-7 w-7 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer flex items-center justify-center transition-colors">
              <MoreVertical className="w-4 h-4" />
              <span className="sr-only">Filter Sales Period</span>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48 shadow-lg rounded-xl border border-border/80 p-1.5 bg-popover z-50">
              <DropdownMenuGroup>
                <DropdownMenuLabel className="text-[0.625rem] uppercase font-bold text-muted-foreground px-2 py-1 flex items-center gap-1">
                  <Filter className="w-3 h-3" /> Period Filter
                </DropdownMenuLabel>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />

              <DropdownMenuItem
                onClick={() => handleSelectPreset("today")}
                className="flex items-center justify-between text-xs cursor-pointer py-1.5 px-2 rounded-lg"
              >
                <span>Today</span>
                {activePreset === "today" && <Check className="w-3.5 h-3.5 text-primary" />}
              </DropdownMenuItem>

              <DropdownMenuItem
                onClick={() => handleSelectPreset("3days")}
                className="flex items-center justify-between text-xs cursor-pointer py-1.5 px-2 rounded-lg"
              >
                <span>3 Days</span>
                {activePreset === "3days" && <Check className="w-3.5 h-3.5 text-primary" />}
              </DropdownMenuItem>

              <DropdownMenuItem
                onClick={() => handleSelectPreset("week")}
                className="flex items-center justify-between text-xs cursor-pointer py-1.5 px-2 rounded-lg"
              >
                <span>Last 7 Days (One Week)</span>
                {activePreset === "week" && <Check className="w-3.5 h-3.5 text-primary" />}
              </DropdownMenuItem>

              <DropdownMenuItem
                onClick={() => handleSelectPreset("month")}
                className="flex items-center justify-between text-xs cursor-pointer py-1.5 px-2 rounded-lg"
              >
                <span>Last 30 Days (One Month)</span>
                {activePreset === "month" && <Check className="w-3.5 h-3.5 text-primary" />}
              </DropdownMenuItem>

              {!hideCustomDate && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() => handleSelectPreset("custom")}
                    className="flex items-center justify-between text-xs cursor-pointer py-1.5 px-2 rounded-lg"
                  >
                    <div className="flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5" />
                      <span>Custom Date Range</span>
                    </div>
                    {activePreset === "custom" && <Check className="w-3.5 h-3.5 text-primary" />}
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Metrics Summary Row */}
      <div className="flex items-center gap-2 text-xs text-muted-foreground font-medium px-0.5">
        <span>Peak: <strong className="text-foreground">{formatCurrency(max)}</strong></span>
        <span>•</span>
        <span>Total: <strong className="text-primary font-bold">{formatCurrency(totalPeriodRevenue)}</strong></span>
      </div>

      {/* Inline Custom Date Range Picker */}
      {!hideCustomDate && showCustomInput && (
        <div className="flex items-center gap-2 p-2 bg-muted/40 rounded-xl border border-border/60 text-xs animate-in fade-in duration-200">
          <Input
            type="date"
            value={customFrom}
            onChange={(e) => setCustomFrom(e.target.value)}
            className="h-7 text-xs bg-background w-[8.125rem]"
          />
          <span className="text-muted-foreground text-[0.625rem]">to</span>
          <Input
            type="date"
            value={customTo}
            onChange={(e) => setCustomTo(e.target.value)}
            className="h-7 text-xs bg-background w-[8.125rem]"
          />
          <Button size="sm" onClick={applyCustomFilter} className="h-7 text-xs px-2.5">
            Apply
          </Button>
        </div>
      )}

      {/* Chart Canvas with Background Gridlines */}
      {chartData.length === 0 ? (
        <div className="flex h-36 items-center justify-center text-xs text-muted-foreground italic">
          No sales recorded for this selected period.
        </div>
      ) : (
        <div className="relative flex flex-col gap-2 w-full pt-12 pb-2">
          {/* Background Dashed Gridlines */}
          <div className="absolute inset-x-0 top-12 bottom-6 flex flex-col justify-between pointer-events-none opacity-20">
            <div className="border-b border-dashed border-foreground/50 w-full" />
            <div className="border-b border-dashed border-foreground/30 w-full" />
            <div className="border-b border-foreground/20 w-full" />
          </div>

          {/* gap-0.5 / min-w-[0.25rem] on phones: 30 bars at 8px + 6px gaps needed ~414px,
              wider than a phone card, so the newest days (today) were clipped. */}
          <div className="relative z-10 flex h-36 items-end gap-0.5 min-w-0 sm:gap-1.5">
            {chartData.map((point, index) => {
              const targetHeightPct = point.total > 0 ? Math.max(8, (point.total / max) * 100) : 4;
              const currentHeightPct = mounted ? targetHeightPct : 0;
              const isHovered = hovered === index;
              const isPeak = point.total === max && max > 0;
              const showLabel = index % labelStep === 0 || index === chartData.length - 1;

              return (
                <div
                  key={point.date}
                  className="relative flex flex-1 flex-col items-center gap-1.5 h-full justify-end min-w-[0.25rem] sm:min-w-[0.5rem] group cursor-pointer"
                  onMouseEnter={() => setHovered(index)}
                  onMouseLeave={() => setHovered(null)}
                >
                  {/* Floating Tooltip Badge */}
                  {isHovered ? (
                    <div className="absolute -top-10 z-30 flex flex-col items-center animate-in fade-in zoom-in-95 duration-150 pointer-events-none">
                      <div className="rounded-lg bg-foreground text-background px-3 py-1.5 text-xs font-semibold whitespace-nowrap shadow-lg flex items-center gap-1.5">
                        <span className="text-[0.625rem] text-background/70 font-mono">{point.label}:</span>
                        <span className="font-bold">{formatCurrency(point.total)}</span>
                      </div>
                      <div className="w-2 h-2 bg-foreground rotate-45 -mt-1" />
                    </div>
                  ) : null}

                  {/* Animated Bar Element */}
                  <div className="flex h-28 w-full items-end">
                    <div
                      className={`w-full rounded-t-md transition-all duration-700 ease-out border-t-2 ${
                        point.total === 0
                          ? "bg-muted/30 border-transparent"
                          : isHovered
                            ? "bg-gradient-to-t from-primary via-primary to-emerald-500 border-emerald-300 shadow-md scale-y-[1.03] origin-bottom"
                            : isPeak
                              ? "bg-gradient-to-t from-primary/80 via-primary to-emerald-600 border-emerald-400 shadow-xs"
                              : "bg-gradient-to-t from-primary/60 via-primary/80 to-emerald-700/80 border-emerald-500/60 hover:opacity-90"
                      }`}
                      style={{
                        height: `${currentHeightPct}%`,
                        transitionDelay: `${Math.min(index * 15, 300)}ms`,
                      }}
                    />
                  </div>

                  {/* X-Axis Label */}
                  <span
                    className={`text-[0.625rem] font-medium whitespace-nowrap h-4 transition-colors ${
                      showLabel
                        ? isHovered
                          ? "text-primary font-bold z-10"
                          : "text-muted-foreground"
                        : "opacity-0 pointer-events-none"
                    }`}
                  >
                    {showLabel ? point.label : "."}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
