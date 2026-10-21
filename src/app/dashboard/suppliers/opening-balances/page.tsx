import { OpeningBalancesReport } from "@/components/opening-balances-report";

export default async function SupplierOpeningBalancesPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const { page } = await searchParams;
  return <OpeningBalancesReport kind="supplier" page={page} />;
}
