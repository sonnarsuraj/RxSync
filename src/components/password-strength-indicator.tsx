"use client";

import { Check, X } from "lucide-react";
import { cn } from "@/lib/utils";

export interface PasswordRules {
  minLength: boolean;
  hasUpper: boolean;
  hasLower: boolean;
  hasNumberOrSymbol: boolean;
}

export function evaluatePasswordRules(password: string): PasswordRules {
  return {
    minLength: password.length >= 8,
    hasUpper: /[A-Z]/.test(password),
    hasLower: /[a-z]/.test(password),
    hasNumberOrSymbol: /[0-9!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password),
  };
}

export function PasswordStrengthIndicator({ password }: { password: string }) {
  if (!password) return null;

  const rules = evaluatePasswordRules(password);
  const items = [
    { key: "minLength", label: "At least 8 characters", met: rules.minLength },
    { key: "hasUpper", label: "One uppercase letter (A-Z)", met: rules.hasUpper },
    { key: "hasLower", label: "One lowercase letter (a-z)", met: rules.hasLower },
    { key: "hasNumberOrSymbol", label: "One number or symbol", met: rules.hasNumberOrSymbol },
  ];

  return (
    <div className="flex flex-col gap-1 rounded-lg border border-border bg-muted/40 p-2.5 text-xs animate-in fade-in-50">
      <p className="font-semibold text-muted-foreground mb-0.5 text-[11px] uppercase tracking-wider">
        Password Requirements:
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
        {items.map((item) => (
          <div key={item.key} className="flex items-center gap-1.5">
            {item.met ? (
              <Check className="h-3.5 w-3.5 text-success shrink-0" />
            ) : (
              <X className="h-3.5 w-3.5 text-muted-foreground/60 shrink-0" />
            )}
            <span
              className={cn(
                "transition-colors",
                item.met ? "font-medium text-success" : "text-muted-foreground"
              )}
            >
              {item.label}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
