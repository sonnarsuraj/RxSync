"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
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
  const searchParams = useSearchParams();
  const isMobile = useIsMobileDevice();
  const [value, setValue] = useState(initialQuery);
  const [scannerOpen, setScannerOpen] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      const params = new URLSearchParams(searchParams);
      // A GS1 DataMatrix scan is a long element string; search by its GTIN, which is
      // what the medicine's barcode field holds.
      const q = looksLikeBarcode(value) ? canonicalBarcode(value) : value;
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
    <div className="flex max-w-sm items-center gap-2">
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
