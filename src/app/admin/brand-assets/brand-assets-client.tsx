"use client";

import { useState } from "react";
import {
  Download,
  Copy,
  Check,
  Sparkles,
  Search,
  Moon,
  Sun,
  Grid,
} from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export type BrandAsset = {
  id: string;
  name: string;
  category: string;
  description: string;
  dimensions: string;
  fileSize: string;
  format: string;
  url: string;
  downloadName: string;
  darkBackground: boolean;
};

type BgMode = "auto" | "checker" | "dark" | "light";

export function BrandAssetsClient({ assets }: { assets: BrandAsset[] }) {
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [bgMode, setBgMode] = useState<BgMode>("auto");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [downloadingAll, setDownloadingAll] = useState(false);

  const categories = ["All", ...Array.from(new Set(assets.map((a) => a.category)))];

  const filteredAssets = assets.filter((asset) => {
    const matchesCategory = selectedCategory === "All" || asset.category === selectedCategory;
    const matchesSearch =
      searchQuery.trim() === "" ||
      asset.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      asset.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
      asset.format.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  function handleCopyPath(asset: BrandAsset) {
    navigator.clipboard.writeText(asset.url);
    setCopiedId(asset.id);
    toast.success(`Copied path: ${asset.url}`);
    setTimeout(() => setCopiedId(null), 2000);
  }

  async function handleDownloadAll() {
    setDownloadingAll(true);
    const targetAssets = filteredAssets.length > 0 ? filteredAssets : assets;
    toast.info(`Queuing ${targetAssets.length} file downloads... If your browser asks to allow multiple downloads, click Allow.`);
    try {
      for (const asset of targetAssets) {
        const link = document.createElement("a");
        link.href = asset.url;
        link.download = asset.downloadName;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        // Small stagger to allow browser download queue to process
        await new Promise((resolve) => setTimeout(resolve, 300));
      }
      toast.success(`${targetAssets.length} brand files queued for download!`);
    } catch {
      toast.error("Error triggering batch downloads. Please download individually.");
    } finally {
      setDownloadingAll(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Top Banner Card */}
      <div className="relative overflow-hidden rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/10 via-card to-card p-6 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-bold text-primary">
              <Sparkles className="size-3.5" />
              <span>Admin Vault · Permanent Storage</span>
            </div>
            <h2 className="font-heading text-2xl font-bold tracking-tight text-foreground">
              Official RxSync Brand Assets
            </h2>
            <p className="text-xs sm:text-sm text-muted-foreground max-w-2xl">
              Saved permanent assets: light mode logos, dark mode logos, app icons, and PWA containers.
              Only accessible by platform admin. Click any file to download in full original master quality.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              onClick={handleDownloadAll}
              disabled={downloadingAll || filteredAssets.length === 0}
              className="gap-2 shadow-sm"
            >
              <Download className="size-4" />
              <span>
                {downloadingAll
                  ? "Downloading..."
                  : filteredAssets.length === assets.length
                  ? "Download All Files"
                  : `Download (${filteredAssets.length}) Files`}
              </span>
            </Button>
          </div>
        </div>
      </div>

      {/* Control Bar: Search, Category Filters, and Background Switcher */}
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 shadow-2xs md:flex-row md:items-center md:justify-between">
        {/* Category Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={cn(
                "rounded-lg px-3 py-1.5 text-xs font-semibold transition-all",
                selectedCategory === cat
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Right Tools: Canvas Preview Mode & Search */}
        <div className="flex items-center gap-2">
          {/* Canvas Mode Toggle */}
          <div className="flex items-center rounded-lg border border-border bg-muted/40 p-0.5">
            <button
              type="button"
              onClick={() => setBgMode("auto")}
              title="Auto Theme Background"
              className={cn(
                "rounded-md px-2 py-1 text-xs font-medium transition-colors",
                bgMode === "auto" ? "bg-card text-foreground shadow-2xs font-bold" : "text-muted-foreground"
              )}
            >
              Auto
            </button>
            <button
              type="button"
              onClick={() => setBgMode("dark")}
              title="Dark Canvas (View white logos)"
              className={cn(
                "flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors",
                bgMode === "dark" ? "bg-[#0f172a] text-white shadow-2xs font-bold" : "text-muted-foreground"
              )}
            >
              <Moon className="size-3" />
              <span>Dark</span>
            </button>
            <button
              type="button"
              onClick={() => setBgMode("light")}
              title="Light Canvas"
              className={cn(
                "flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors",
                bgMode === "light" ? "bg-white text-black shadow-2xs font-bold" : "text-muted-foreground"
              )}
            >
              <Sun className="size-3" />
              <span>Light</span>
            </button>
            <button
              type="button"
              onClick={() => setBgMode("checker")}
              title="Transparent Checkerboard"
              className={cn(
                "flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors",
                bgMode === "checker" ? "bg-card text-foreground shadow-2xs font-bold" : "text-muted-foreground"
              )}
            >
              <Grid className="size-3" />
              <span>Grid</span>
            </button>
          </div>

          {/* Quick Search */}
          <div className="relative w-44 sm:w-56">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
            <input
              type="text"
              placeholder="Filter assets..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-lg border border-border bg-background py-1.5 pl-8 pr-3 text-xs placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>
        </div>
      </div>

      {/* Grid of Assets */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
        {filteredAssets.map((asset) => {
          // Determine canvas styling based on bgMode
          const isDarkCanvas =
            bgMode === "dark" || (bgMode === "auto" && asset.darkBackground);
          const isLightCanvas = bgMode === "light";
          const isChecker = bgMode === "checker";

          return (
            <Card
              key={asset.id}
              className="flex flex-col justify-between overflow-hidden border-border bg-card shadow-xs hover:border-primary/40 transition-colors"
            >
              <div>
                {/* Visual Preview Box */}
                <div
                  className={cn(
                    "relative flex h-52 w-full items-center justify-center border-b border-border p-6 transition-colors",
                    isDarkCanvas && "bg-[#090d16]",
                    isLightCanvas && "bg-white",
                    isChecker &&
                      "bg-[length:16px_16px] bg-[linear-gradient(45deg,#0000000d_25%,transparent_25%),linear-gradient(-45deg,#0000000d_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#0000000d_75%),linear-gradient(-45deg,transparent_75%,#0000000d_75%)] bg-[position:0_0,0_8px,8px_-8px,-8px_0] bg-muted/20",
                    !isDarkCanvas && !isLightCanvas && !isChecker && "bg-muted/20"
                  )}
                >
                  <div className="relative max-h-full max-w-full flex items-center justify-center">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={asset.url}
                      alt={asset.name}
                      className="max-h-36 max-w-full object-contain drop-shadow-xs"
                    />
                  </div>

                  {/* Corner Badges */}
                  <div className="absolute top-3 left-3 flex items-center gap-1.5">
                    <Badge variant="outline" className="bg-card/90 backdrop-blur-xs font-mono text-[10px]">
                      {asset.format}
                    </Badge>
                    <Badge variant="secondary" className="font-mono text-[10px]">
                      {asset.dimensions}
                    </Badge>
                  </div>
                  <div className="absolute top-3 right-3">
                    <Badge variant="outline" className="bg-card/90 backdrop-blur-xs font-mono text-[10px]">
                      {asset.fileSize}
                    </Badge>
                  </div>
                </div>

                {/* Details Section */}
                <CardHeader className="p-4 pb-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-primary">
                        {asset.category}
                      </span>
                      <CardTitle className="font-heading text-base font-bold leading-snug text-foreground">
                        {asset.name}
                      </CardTitle>
                    </div>
                  </div>
                  <CardDescription className="text-xs text-muted-foreground mt-1 line-clamp-2">
                    {asset.description}
                  </CardDescription>
                </CardHeader>
              </div>

              {/* Action Buttons */}
              <CardContent className="p-4 pt-3 border-t border-border/60 bg-muted/15 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => handleCopyPath(asset)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                  title="Copy internal path"
                >
                  {copiedId === asset.id ? (
                    <>
                      <Check className="size-3.5 text-emerald-600" />
                      <span className="text-emerald-600 font-bold">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="size-3.5" />
                      <span>Copy Path</span>
                    </>
                  )}
                </button>

                <a
                  href={asset.url}
                  download={asset.downloadName}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground shadow-2xs hover:brightness-105 active:translate-y-px transition-all"
                >
                  <Download className="size-3.5" />
                  <span>Download File</span>
                </a>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
