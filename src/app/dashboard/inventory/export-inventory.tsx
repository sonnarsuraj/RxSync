"use client";

import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function ExportInventory({
  medicines,
}: {
  medicines: {
    name: string;
    generic_name: string | null;
    company: string | null;
    unit_label: string | null;
    selling_price: number;
    reorder_level: number;
    medicine_batches: { quantity_on_hand: number }[];
  }[];
}) {
  const handleExport = (type: "in-stock" | "out-of-stock") => {
    let csvContent = "Name,Generic Name,Company,Stock,Unit,Selling Price,Status\n";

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
        `"${med.name}"`,
        `"${med.generic_name || ""}"`,
        `"${med.company || ""}"`,
        totalStock,
        `"${med.unit_label || ""}"`,
        med.selling_price,
        `"${status}"`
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
