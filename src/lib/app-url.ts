// Public base URL of the app, for links inside emails and for the pg_cron
// scheduler to call back into. APP_URL wins (set it once a custom domain is
// live); on Vercel the production domain is always available as a system env.
export function getAppBaseUrl(): string {
  const explicit = process.env.APP_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, "");
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercel) return `https://${vercel.replace(/\/+$/, "")}`;
  return "http://localhost:3000";
}
