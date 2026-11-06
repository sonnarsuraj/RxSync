import { cookies, headers } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import { defaultLocale, isSupportedLocale } from "./config";

export default getRequestConfig(async () => {
  const cookieStore = await cookies();
  const cookieLocale = cookieStore.get("locale")?.value;
  // /hi and /mr show their own language whatever the cookie says (set by the proxy from the address).
  const pathLocale = (await headers()).get("x-path-locale") ?? undefined;
  const locale = isSupportedLocale(pathLocale) ? pathLocale : isSupportedLocale(cookieLocale) ? cookieLocale : defaultLocale;

  return {
    locale,
    messages: (await import(`../../messages/${locale}.json`)).default,
  };
});
