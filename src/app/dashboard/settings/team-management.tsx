"use client";

import { useState, useActionState, useTransition } from "react";
import { toast } from "sonner";
import { Users, UserPlus, Crown, Syringe, Calculator, UserRound, Check, X, ShieldAlert, KeyRound, Lock } from "lucide-react";
import { WhatsAppIcon } from "@/components/support-whatsapp";
import { buildWhatsAppShareUrl, isPlausiblePhone } from "@/lib/whatsapp";
import { formatCurrency } from "@/lib/utils";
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
  // Owner-only extras (empty for other roles).
  email?: string | null;
  lastSignIn?: string | null;
  todayBills?: number;
  todaySales?: number;
};

// What each role can do, taken from the role checks the app really enforces (inventory, expenses, cost prices,
// opening balances, staff management). Billing is open to every role.
const PERMISSION_ROWS = [
  { label: "Make bills and take payments", roles: ["pharmacist", "accountant", "staff"] },
  { label: "See purchase cost and profit", roles: ["pharmacist", "accountant"] },
  { label: "Add and edit stock, purchases", roles: ["pharmacist"] },
  { label: "Record expenses", roles: ["accountant"] },
  { label: "Set customers' opening balances", roles: ["pharmacist", "accountant"] },
  { label: "Manage staff and store settings", roles: [] as string[] },
];

function RolePreview({ role }: { role: string }) {
  return (
    <ul className="grid gap-1 rounded-xl border border-border bg-muted/40 p-3">
      {PERMISSION_ROWS.map((row) => {
        const allowed = row.roles.includes(role);
        return (
          <li key={row.label} className="flex items-center gap-2 text-[0.6875rem]">
            {allowed ? <Check className="h-3.5 w-3.5 shrink-0 text-success" /> : <X className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60" />}
            <span className={allowed ? "text-foreground" : "text-muted-foreground"}>{row.label}</span>
          </li>
        );
      })}
    </ul>
  );
}

function timeAgo(iso: string): string {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 2) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

/** 9999999999, 1234567890, a repeated digit: a number typed to get past the form, not a real one. */
function looksFake(phone: string): boolean {
  const d = phone.replace(/\D/g, "").slice(-10);
  return d.length === 10 && (/^(\d)\1+$/.test(d) || d === "1234567890" || d === "0123456789");
}

const ROLE_BADGES = {
  owner: { label: "Owner (Full Access)", icon: Crown, color: "bg-primary text-primary-foreground" },
  pharmacist: { label: "Pharmacist (Counter Floor)", icon: Syringe, color: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20" },
  accountant: { label: "Accountant (Reports & GST)", icon: Calculator, color: "bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20" },
  staff: { label: "Sales Staff (Sales Only)", icon: UserRound, color: "bg-blue-500/10 text-blue-700 dark:text-blue-300 border border-blue-500/20" },
  platform_admin: { label: "Platform Admin", icon: Crown, color: "bg-purple-500/10 text-purple-700 dark:text-purple-300" },
};

/** Activate right away; deactivating asks first, because it signs the person out and blocks their login at once. */
function ToggleMemberButton({ memberId, name, isActive }: { memberId: string; name: string; isActive: boolean }) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function run() {
    startTransition(async () => {
      const res = await toggleTeamMemberStatus(memberId, isActive);
      if (res && "error" in res && res.error) {
        toast.error(res.error);
        return;
      }
      setOpen(false);
    });
  }

  const buttonClass = "text-[0.6875rem] font-bold h-7 px-2.5 cursor-pointer";
  if (!isActive) {
    return (
      <Button type="button" variant="outline" size="sm" onClick={run} disabled={pending} className={buttonClass}>
        Activate
      </Button>
    );
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button type="button" variant="outline" size="sm" className={buttonClass}>
            Deactivate
          </Button>
        }
      />
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Deactivate {name}?</DialogTitle>
          <DialogDescription className="text-xs">
            {name} will be signed out and can&apos;t log in until you activate the login again. Their past bills stay as they are.
          </DialogDescription>
        </DialogHeader>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)} disabled={pending}>
            Cancel
          </Button>
          <Button type="button" size="sm" variant="destructive" onClick={run} disabled={pending}>
            {pending ? "Deactivating..." : "Deactivate"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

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
  const [newRole, setNewRole] = useState("pharmacist");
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
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value)}
                    className="flex h-9 w-full rounded-xl border border-input bg-background px-3 py-1 text-xs font-semibold shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  >
                    <option value="pharmacist">Pharmacist (Counter Floor: Billing, Stock & Expiry)</option>
                    <option value="accountant">Accountant (Reports & GST Exports)</option>
                    <option value="staff">Sales Staff (Sales Counter Checkout Only)</option>
                  </select>
                  <RolePreview role={newRole} />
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
            <div key={member.id} className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3 p-4 transition-colors hover:bg-secondary/20">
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
                    {member.phone && looksFake(member.phone) ? (
                      <span className="ml-2 font-sans font-semibold text-warning">Check this number</span>
                    ) : null}
                  </span>
                  {isOwnerOrAdmin ? (
                    <span className="text-[0.6875rem] text-muted-foreground" suppressHydrationWarning>
                      {member.lastSignIn ? `Last seen ${timeAgo(member.lastSignIn)}` : "Never signed in"}
                      {member.role !== "platform_admin" && (member.todayBills ?? 0) > 0
                        ? ` · Today: ${member.todayBills} bill${member.todayBills === 1 ? "" : "s"}, ${formatCurrency(member.todaySales ?? 0)}`
                        : ""}
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="flex items-center gap-2 self-end sm:self-auto">
                <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[0.625rem] font-bold ${
                  member.is_active ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive"
                }`}>
                  {member.is_active ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />}
                  {member.is_active ? "Active Login" : "Disabled"}
                </span>

                {isOwnerOrAdmin && member.role !== "owner" && member.role !== "platform_admin" && member.is_active && member.phone && isPlausiblePhone(member.phone) && member.email && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const text = `Hi ${member.full_name}, I've added you to our pharmacy on RxSync.\nOpen ${window.location.origin} and sign in with ${member.email}.\nI'll give you the password separately.`;
                      window.open(buildWhatsAppShareUrl(member.phone as string, text), "_blank", "noopener,noreferrer");
                    }}
                    className="h-7 gap-1 px-2.5 text-[0.6875rem] font-bold cursor-pointer"
                  >
                    <WhatsAppIcon className="h-3.5 w-3.5 text-[#128C7E]" />
                    Invite
                  </Button>
                )}
                {isOwnerOrAdmin && member.role !== "owner" && member.role !== "platform_admin" && (
                  <EditTeamMemberDialog memberId={member.id} fullName={member.full_name} role={member.role} phone={member.phone} />
                )}
                {isOwnerOrAdmin && member.role !== "owner" && (
                  <ToggleMemberButton memberId={member.id} name={member.full_name} isActive={member.is_active} />
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
