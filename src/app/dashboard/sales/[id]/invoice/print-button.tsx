"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function PrintButton({
  className,
  size = "default",
  label = "Print Invoice",
}: {
  className?: string;
  size?: "default" | "sm" | "lg";
  label?: string;
}) {
  return (
    <Button
      onClick={() => window.print()}
      type="button"
      size={size}
      className={cn("gap-2 font-medium shadow-xs", className)}
    >
      <Printer className="h-4 w-4 shrink-0" /> {label}
    </Button>
  );
}

