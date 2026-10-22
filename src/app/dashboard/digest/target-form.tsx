"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { setMonthlyTarget } from "@/lib/actions/targets";

export function TargetForm({ initial, hasTarget }: { initial: number | null; hasTarget: boolean }) {
  const t = useTranslations("Digest.target");
  const [editing, setEditing] = useState(!hasTarget);
  const [value, setValue] = useState(initial ? String(initial) : "");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (!editing) {
    return (
      <Button type="button" variant="outline" className="whitespace-nowrap" onClick={() => setEditing(true)}>
        {t("edit")}
      </Button>
    );
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await setMonthlyTarget({ amount: value });
      if (res.success) {
        toast.success(t("saved"));
        setEditing(false);
      } else {
        setError(t(`errors.${res.error}`));
      }
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-2 sm:flex-row sm:items-end">
      <div className="flex-1 space-y-1.5">
        <Label htmlFor="target-amount">{t("label")}</Label>
        <Input
          id="target-amount"
          inputMode="decimal"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={t("placeholder")}
          className="h-10 tabular-nums"
          aria-invalid={error ? true : undefined}
        />
        {error ? <p className="text-xs text-destructive">{error}</p> : null}
      </div>
      <div className="flex gap-2">
        <Button type="submit" disabled={pending} className="h-10 whitespace-nowrap">
          {t("save")}
        </Button>
        {hasTarget ? (
          <Button type="button" variant="ghost" className="h-10 whitespace-nowrap" onClick={() => setEditing(false)}>
            {t("cancel")}
          </Button>
        ) : null}
      </div>
    </form>
  );
}
