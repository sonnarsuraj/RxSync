"use client";

import { useState, useTransition } from "react";
import { Pencil } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { resetTeamMemberPassword, updateTeamMember } from "@/lib/actions/team";

type EditableRole = "pharmacist" | "accountant" | "staff";

export function EditTeamMemberDialog({
  memberId,
  fullName,
  role,
  phone,
}: {
  memberId: string;
  fullName: string;
  role: EditableRole;
  phone: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(fullName);
  const [nextRole, setNextRole] = useState<EditableRole>(role);
  const [password, setPassword] = useState("");
  const [nextPhone, setNextPhone] = useState(phone ?? "");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (next) {
      setName(fullName);
      setNextRole(role);
      setPassword("");
      setNextPhone(phone ?? "");
      setError(null);
    }
  }

  function handleSave() {
    setError(null);
    startTransition(async () => {
      const res = await updateTeamMember({ memberId, fullName: name, role: nextRole, phone: nextPhone });
      if (res.error) {
        setError(res.error === "invalidPhone" ? "Enter a valid 10-digit mobile number." : res.error);
        return;
      }
      if (password) {
        const pw = await resetTeamMemberPassword({ memberId, password });
        if (pw.error) {
          setError(pw.error);
          return;
        }
      }
      toast.success(password ? "Team member updated and password reset" : "Team member updated");
      setOpen(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger
        render={
          <Button type="button" variant="outline" size="sm" className="h-7 gap-1 px-2.5 text-[0.6875rem] font-bold">
            <Pencil className="h-3 w-3" /> Edit
          </Button>
        }
      />
      <DialogContent className="w-[95vw] sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit team member</DialogTitle>
          <DialogDescription>
            Change the name, phone or access level. A role change applies from their next page load.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="edit-member-name" className="text-xs font-bold">Full name</Label>
            <Input id="edit-member-name" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="edit-member-phone" className="text-xs font-bold">Mobile phone</Label>
            <Input id="edit-member-phone" value={nextPhone} inputMode="tel" maxLength={15} placeholder="9876543210" onChange={(e) => setNextPhone(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="edit-member-role" className="text-xs font-bold">Store Role & Access Level</Label>
            <select
              id="edit-member-role"
              value={nextRole}
              onChange={(e) => setNextRole(e.target.value as EditableRole)}
              className="flex h-9 w-full rounded-xl border border-input bg-background px-3 py-1 text-xs font-semibold shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              <option value="pharmacist">Pharmacist (Counter Floor: Billing, Stock & Expiry)</option>
              <option value="accountant">Accountant (Reports & GST Exports)</option>
              <option value="staff">Sales Staff (Sales Counter Checkout Only)</option>
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="edit-member-password" className="text-xs font-bold">New password (optional)</Label>
            <Input
              id="edit-member-password"
              type="password"
              autoComplete="new-password"
              value={password}
              placeholder="Leave blank to keep the current password"
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
        </div>

        {error ? <p className="text-xs text-destructive">{error}</p> : null}

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={isPending}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={isPending || !name.trim()} loading={isPending}>
            {isPending ? "Saving..." : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
