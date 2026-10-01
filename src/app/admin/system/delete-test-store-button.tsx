"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmByNameDialog } from "../confirm-by-name-dialog";
import { deleteStorePermanently } from "@/lib/actions/admin-billing";

export function DeleteTestStoreButton({ storeId, storeName }: { storeId: number; storeName: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant="outline" className="h-7 gap-1 text-xs text-destructive" onClick={() => setOpen(true)}>
        <Trash2 className="h-3.5 w-3.5" /> Delete
      </Button>
      <ConfirmByNameDialog
        open={open}
        onOpenChange={setOpen}
        storeName={storeName}
        title="Delete test store"
        description="Removes this test store, all its data and its logins. Only stores detected as test data appear in this list."
        confirmLabel="Delete forever"
        onConfirm={async ({ confirmName }) => {
          const res = await deleteStorePermanently(storeId, confirmName);
          if (res.error) return { error: res.error };
          toast.success("Test store deleted");
        }}
      />
    </>
  );
}
