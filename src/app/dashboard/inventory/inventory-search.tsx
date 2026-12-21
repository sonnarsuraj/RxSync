"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ScanLine } from "lucide-react";
import { BarcodeScannerDialog } from "@/components/barcode-scanner-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useIsMobileDevice } from "@/hooks/use-is-mobile-device";
import { canonicalBarcode, looksLikeBarcode } from "@/lib/barcode-match";

export function InventorySearch({ initialQuery }: { initialQuery: string }) {
  const t = useTranslations("Inventory");
  const router = useRouter();
  const pathname = usePathname();
  const isMobile = useIsMobileDevice();
  const [value, setValue] = useState(initialQuery);
  const [scannerOpen, setScannerOpen] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      // Read the address now, and do nothing when the search is already in it: re-sending the old address (on page
      // load, for one) would undo a sort or page the person tapped in the meantime.
      const params = new URLSearchParams(window.location.search);
      // A GS1 DataMatrix scan is a long element string; search by its GTIN, which is
      // what the medicine's barcode field holds.
      const q = looksLikeBarcode(value) ? canonicalBarcode(value) : value;
      if ((params.get("q") ?? "") === q) return;
      if (q) {
        params.set("q", q);
      } else {
        params.delete("q");
      }
      router.replace(`${pathname}?${params.toString()}`);
    }, 300);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <div className="flex w-full items-center lg:max-w-sm gap-2">
      <Input
        type="search"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={t("searchPlaceholder")}
      />
      {isMobile ? (
        <>
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => setScannerOpen(true)}
            title={t("scanBarcode")}
            className="shrink-0"
          >
            <ScanLine className="h-4 w-4" />
          </Button>
          <BarcodeScannerDialog
            open={scannerOpen}
            onOpenChange={setScannerOpen}
            onScan={(code) => setValue(canonicalBarcode(code))}
            title={t("scanBarcode")}
            hint={t("scanBarcodeDescription")}
            permissionDeniedMessage={t("cameraPermissionDenied")}
            unavailableMessage={t("cameraUnavailable")}
            insecureContextMessage={t("cameraRequiresHttps")}
          />
        </>
      ) : null}
    </div>
  );
}
