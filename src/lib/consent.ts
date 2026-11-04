// The version of the Terms and Privacy Policy a person accepts at signup. It must match "Last updated" on /terms and
// /privacy: when either text changes, bump this so new acceptances record the new version.
export const POLICY_VERSION = "2026-08-06";

/** True when the signup / setup form's "I agree" box was ticked (a checkbox posts "on"). */
export function termsAccepted(formData: FormData): boolean {
  return formData.get("acceptTerms") === "on";
}

/**
 * Whether this login must accept the Terms and Privacy Policy before using the app. Platform admins never do (they are
 * not the person consenting). No record (null) = not accepted. A version older than the current one = accept again.
 * Versions are ISO dates, so a plain string comparison orders them. Unknown (undefined) lets the person through: a
 * missing field must never lock someone out of their own store.
 */
export function needsTermsAcceptance(profile: { role: string; terms_accepted_version?: string | null }): boolean {
  if (profile.role === "platform_admin") return false;
  if (profile.terms_accepted_version === undefined) return false;
  if (profile.terms_accepted_version === null) return true;
  return profile.terms_accepted_version < POLICY_VERSION;
}
