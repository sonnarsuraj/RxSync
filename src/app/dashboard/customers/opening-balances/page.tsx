import { OpeningBalancesReport } from "@/components/opening-balances-report";

export default async function CustomerOpeningBalancesPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const { page } = await searchParams;
  return <OpeningBalancesReport kind="customer" page={page} />;
}
