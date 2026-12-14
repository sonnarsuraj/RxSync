import { ShieldAlert } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Prepares owners for the blue "Windows protected your PC" box they see on a new, not yet
 * code-signed app: a small picture of the box and the two clicks (More info → Run anyway).
 * Remove when the app is signed or on the Microsoft Store.
 */
export function DesktopSmartScreenHelp({
  labels,
  className,
}: {
  labels: { title: string; text: string; moreInfo: string; runAnyway: string };
  className?: string;
}) {
  return (
    <div className={cn("rounded-xl border border-sky-200 bg-sky-50/70 p-3 text-xs dark:border-sky-900/60 dark:bg-sky-950/20", className)}>
      <p className="mb-2 flex items-center gap-1.5 font-semibold text-sky-900 dark:text-sky-200">
        <ShieldAlert className="size-4 shrink-0" aria-hidden />
        {labels.title}
      </p>
      <div className="flex items-stretch gap-3">
        {/* Mini picture of the Windows box */}
        <div aria-hidden className="w-36 shrink-0 rounded-md bg-[#0067b8] p-2 text-[9px] leading-tight text-white shadow-sm">
          <div className="mb-1 font-semibold">Windows protected your PC</div>
          <div className="mb-2 opacity-80">Microsoft Defender SmartScreen…</div>
          <div className="mb-2 inline-block rounded-sm bg-white/15 px-1 underline ring-2 ring-amber-300">More info</div>
          <div className="flex justify-end">
            <span className="rounded-sm border border-white/70 px-1.5 py-0.5 ring-2 ring-amber-300">Run anyway</span>
          </div>
        </div>
        <ol className="list-decimal space-y-1 pl-4 text-sky-950 dark:text-sky-100">
          <li>{labels.moreInfo}</li>
          <li>{labels.runAnyway}</li>
          <li className="list-none -ml-4 pt-1 text-sky-900/80 dark:text-sky-200/80">{labels.text}</li>
        </ol>
      </div>
    </div>
  );
}
