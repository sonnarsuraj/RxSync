import { useTranslations } from "next-intl";

const KNOWN = new Set(["rent", "salary", "electricity", "tea_refreshment", "freight", "packaging", "maintenance", "tax", "other"]);

/** Expense category code -> translated label (unknown codes are shown as typed). */
export function useCategoryLabel() {
  const t = useTranslations("MoneyInsights");
  return (code: string) => (KNOWN.has(code) ? t(`cat_${code}`) : code);
}
