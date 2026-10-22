import type { ReactNode } from "react";
import { Card, CardContent } from "@/components/ui/card";

export function EmptyState({ icon, title, hint }: { icon: ReactNode; title: string; hint?: string }) {
  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-2 px-6 py-12 text-center">
        <div className="flex size-11 items-center justify-center rounded-full bg-primary/10 text-primary">{icon}</div>
        <p className="text-sm font-medium">{title}</p>
        {hint ? <p className="max-w-md text-xs text-muted-foreground">{hint}</p> : null}
      </CardContent>
    </Card>
  );
}
