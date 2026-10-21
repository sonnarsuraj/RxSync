"use client";

import { useState, useActionState } from "react";
import { Users, UserPlus, Crown, Syringe, Calculator, UserRound, Check, X, ShieldAlert, KeyRound, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { addTeamMember, toggleTeamMemberStatus, type AddTeamMemberState } from "@/lib/actions/team";
import { EditTeamMemberDialog } from "./edit-team-member-dialog";

type TeamMember = {
  id: string;
  full_name: string;
  phone: string | null;
  role: "owner" | "pharmacist" | "accountant" | "staff" | "platform_admin";
  is_active: boolean;
};

const ROLE_BADGES = {
  owner: { label: "Owner (Full Access)", icon: Crown, color: "bg-primary text-primary-foreground" },
  pharmacist: { label: "Pharmacist (Counter Floor)", icon: Syringe, color: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20" },
  accountant: { label: "Accountant (Reports & GST)", icon: Calculator, color: "bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20" },
  staff: { label: "Sales Staff (Sales Only)", icon: UserRound, color: "bg-blue-500/10 text-blue-700 dark:text-blue-300 border border-blue-500/20" },
  platform_admin: { label: "Platform Admin", icon: Crown, color: "bg-purple-500/10 text-purple-700 dark:text-purple-300" },
};

export function TeamManagement({
  members,
  currentRole,
  staffLoginsAllowed,
}: {
  members: TeamMember[];
  currentRole: string;
  /** False on the 6-month package: adding staff is locked until the owner moves to 12 months. */
  staffLoginsAllowed: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, isPending] = useActionState(
    async (prevState: AddTeamMemberState, formData: FormData) => {
      const res = await addTeamMember(prevState, formData);
      if (res.success) {
        setOpen(false);
      }
      return res;
    },
    {}
  );

  const isOwnerOrAdmin = currentRole === "owner" || currentRole === "platform_admin";

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-border bg-card p-5 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-primary" />
            <h3 className="font-heading text-lg font-extrabold text-foreground">Store Staff & Role Permissions</h3>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Manage counter login accounts and assign role-based access for your pharmacy staff.
          </p>
        </div>

        {isOwnerOrAdmin && staffLoginsAllowed && (
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger
              render={
                <Button size="sm" className="gap-2 font-bold cursor-pointer shadow-xs bg-primary text-primary-foreground hover:bg-primary/90 text-xs">
                  <UserPlus className="h-4 w-4" />
                  Add Staff Member
                </Button>
              }
            />

            <DialogContent className="sm:max-w-[27.5rem]">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 font-heading text-base">
                  <UserPlus className="h-4 w-4 text-primary" />
                  Add Counter Staff Member
                </DialogTitle>
                <DialogDescription className="text-xs">
                  Create a new staff login under your store and set their access permissions.
                </DialogDescription>
              </DialogHeader>

              <form action={formAction} className="flex flex-col gap-4 pt-2">
                {state.error && (
                  <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs font-semibold text-destructive flex items-center gap-2">
                    <ShieldAlert className="h-4 w-4 shrink-0" />
                    <span>{state.error}</span>
                  </div>
                )}

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="fullName" className="text-xs font-bold">Full Name *</Label>
                  <Input id="fullName" name="fullName" placeholder="e.g. Rahul Sharma" required defaultValue={state.fields?.fullName} className="text-xs" />
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="email" className="text-xs font-bold">Email Address *</Label>
                  <Input id="email" name="email" type="email" placeholder="rahul@pharmacy.com" required defaultValue={state.fields?.email} className="text-xs" />
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="phone" className="text-xs font-bold">Mobile Phone (Optional)</Label>
                  <Input id="phone" name="phone" placeholder="9876543210" defaultValue={state.fields?.phone} className="text-xs" />
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="role" className="text-xs font-bold">Store Role & Access Level *</Label>
                  <select
                    id="role"
                    name="role"
                    required
                    defaultValue={state.fields?.role || "pharmacist"}
                    className="flex h-9 w-full rounded-xl border border-input bg-background px-3 py-1 text-xs font-semibold shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  >
                    <option value="pharmacist">Pharmacist (Counter Floor: Billing, Stock & Expiry)</option>
                    <option value="accountant">Accountant (Reports & GST Exports)</option>
                    <option value="staff">Sales Staff (Sales Counter Checkout Only)</option>
                  </select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="password" className="text-xs font-bold">Account Password / PIN *</Label>
                  <Input id="password" name="password" type="password" placeholder="At least 8 characters" required className="text-xs" />
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-border">
                  <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)} className="text-xs font-semibold">
                    Cancel
                  </Button>
                  <Button type="submit" size="sm" disabled={isPending} className="text-xs font-bold bg-primary text-primary-foreground hover:bg-primary/90" loading={isPending}>
                    {isPending ? "Creating Staff Login..." : "Create Staff Account"}
                  </Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>
        )}
      </div>

      {isOwnerOrAdmin && !staffLoginsAllowed && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-200 dark:border-amber-400/30 bg-amber-100 dark:bg-amber-400/15 p-4">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
          <div className="flex flex-col gap-1">
            <p className="text-sm font-bold text-foreground">Staff logins come with the 12-month plan</p>
            <p className="text-xs text-muted-foreground">
              Your 6-month plan is for the owner login only. Switch to the 12-month plan to give your pharmacist,
              accountant and counter staff their own logins (each works on one device at a time). Existing staff
              accounts stay saved and come back as soon as you upgrade.
            </p>
            <a
              href="mailto:support.rxsync@gmail.com?subject=RxSync%20-%20Switch%20to%2012-month%20plan"
              className="mt-1 w-fit text-xs font-bold text-primary underline underline-offset-2"
            >
              Ask to switch to the 12-month plan
            </a>
          </div>
        </div>
      )}

      {/* Staff List Table / Grid */}
      <div className="flex flex-col divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
        {members.map((member) => {
          const roleConfig = ROLE_BADGES[member.role] || ROLE_BADGES.staff;
          const Icon = roleConfig.icon;

          return (
            <div key={member.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 transition-colors hover:bg-secondary/20">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary font-bold">
                  <Icon className="h-5 w-5" />
                </div>

                <div className="flex flex-col gap-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-heading text-sm font-bold text-foreground">{member.full_name}</span>
                    <span className={`text-[0.625rem] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md ${roleConfig.color}`}>
                      {roleConfig.label}
                    </span>
                  </div>
                  <span className="text-xs text-muted-foreground font-mono">
                    {member.phone || "No phone registered"}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 self-end sm:self-auto">
                <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[0.625rem] font-bold ${
                  member.is_active ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive"
                }`}>
                  {member.is_active ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />}
                  {member.is_active ? "Active Login" : "Disabled"}
                </span>

                {isOwnerOrAdmin && member.role !== "owner" && member.role !== "platform_admin" && (
                  <EditTeamMemberDialog memberId={member.id} fullName={member.full_name} role={member.role} />
                )}
                {isOwnerOrAdmin && member.role !== "owner" && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => toggleTeamMemberStatus(member.id, member.is_active)}
                    className="text-[0.6875rem] font-bold h-7 px-2.5 cursor-pointer"
                  >
                    {member.is_active ? "Deactivate" : "Activate"}
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
