/** Who may write to the Accounts pages (everyone in the store can read them). Mirrors the RLS policies. */
export function canWriteAccounts(role: string | null | undefined): boolean {
  return role === "owner" || role === "accountant";
}
