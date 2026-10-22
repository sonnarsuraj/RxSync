/** Who may write to the compliance registers (everyone in the store can read them). Mirrors the RLS policies. */
export function canWriteCompliance(role: string | null | undefined): boolean {
  return role === "owner" || role === "pharmacist" || role === "accountant";
}
