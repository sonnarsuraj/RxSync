import { DesktopDownloadButton } from "@/components/desktop-download-button";
import { getDesktopInstaller } from "@/lib/desktop-release";

/** Shows the header "Windows app" button only when an installer is published. */
export async function DesktopDownloadSlot() {
  const installer = await getDesktopInstaller();
  if (!installer) return null;
  return <DesktopDownloadButton version={installer.version} sizeMb={installer.sizeMb} />;
}
