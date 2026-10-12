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
  const metCount = items.filter((item) => item.met).length;
  const strengthColor =
    metCount === items.length ? "bg-success" : metCount >= items.length - 1 ? "bg-warning" : "bg-destructive/70";
  const strengthLabel =
    metCount === items.length ? "Strong" : metCount >= items.length - 1 ? "Almost there" : "Weak";

  return (
    <div className="flex flex-col gap-1.5 rounded-lg border border-border bg-muted/40 p-2.5 text-xs animate-in fade-in-50">
      <div className="flex items-center gap-1.5">
        {items.map((item) => (
          <div
            key={item.key}
            className={cn("h-1.5 flex-1 rounded-full transition-colors duration-300", item.met ? strengthColor : "bg-border")}
          />
        ))}
        <span className={cn("shrink-0 text-[0.6875rem] font-semibold", metCount === items.length ? "text-success" : "text-muted-foreground")}>
          {strengthLabel}
        </span>
      </div>
      <p className="font-semibold text-muted-foreground mb-0.5 text-[0.6875rem] uppercase tracking-wider">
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
