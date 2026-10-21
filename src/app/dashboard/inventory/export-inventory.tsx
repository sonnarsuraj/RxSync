"use client";

import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

// Doubles embedded quotes (a literal " inside a name would otherwise break
// the CSV's column structure when opened in Excel/Sheets) and neutralizes
// a leading =/+/-/@ (classic CSV-formula-injection into a spreadsheet) by
// prefixing a tab character, which Excel/Sheets render as plain text.
function csvCell(value: string): string {
  const escaped = value.replace(/"/g, '""');
  const safe = /^[=+\-@]/.test(escaped) ? `\t${escaped}` : escaped;
  return `"${safe}"`;
}

export function ExportInventory({
  medicines,
}: {
  medicines: {
    name: string;
    generic_name: string | null;
    company: string | null;
    rack_location?: string | null;
    unit_label: string | null;
    selling_price: number;
    reorder_level: number;
    medicine_batches: { quantity_on_hand: number }[];
  }[];
}) {
  const handleExport = (type: "in-stock" | "out-of-stock") => {
    let csvContent = "Name,Generic Name,Company,Rack,Stock,Unit,Selling Price,Status\n";

    const filteredMedicines = medicines.filter((med) => {
      const totalStock = med.medicine_batches.reduce(
        (sum, batch) => sum + batch.quantity_on_hand,
        0
      );
      if (type === "in-stock") return totalStock > 0;
      if (type === "out-of-stock") return totalStock === 0;
      return true;
    });

    filteredMedicines.forEach((med) => {
      const totalStock = med.medicine_batches.reduce(
        (sum, batch) => sum + batch.quantity_on_hand,
        0
      );
      const status = totalStock === 0 ? "Out of Stock" : totalStock <= med.reorder_level ? "Low Stock" : "In Stock";
      
      const row = [
        csvCell(med.name),
        csvCell(med.generic_name || ""),
        csvCell(med.company || ""),
        csvCell(med.rack_location || ""),
        totalStock,
        csvCell(med.unit_label || ""),
        med.selling_price,
        csvCell(status)
      ];
      csvContent += row.join(",") + "\n";
    });

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `rxsync_${type}_${new Date().toISOString().split("T")[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="outline" className="gap-2">
            <Download className="w-4 h-4" />
            Export Stock List
          </Button>
        }
      />
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={() => handleExport("in-stock")}>
          Export In-Stock List
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => handleExport("out-of-stock")}>
          Export Out-of-Stock List
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
