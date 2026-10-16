import type { Metadata } from "next";
import manifest from "@/lib/brand-assets-manifest.json";
import { BrandAssetsClient, type BrandAsset } from "./brand-assets-client";

export const metadata: Metadata = {
  title: "Brand Assets Vault — Platform Admin",
  description: "Official RxSync logos, icons, and master resolution assets for platform administration.",
};

export default function AdminBrandAssetsPage() {
  const assets = manifest as BrandAsset[];

  return (
    <div className="space-y-6">
      <BrandAssetsClient assets={assets} />
    </div>
  );
}
