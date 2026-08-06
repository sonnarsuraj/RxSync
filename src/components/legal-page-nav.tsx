import Link from "next/link";

const LEGAL_LINKS = [
  { href: "/terms", label: "Terms of Service" },
  { href: "/privacy", label: "Privacy Policy" },
  { href: "/refund-policy", label: "Refund Policy" },
  { href: "/faq", label: "FAQ" },
];

export function LegalPageNav({ current }: { current: string }) {
  return (
    <nav className="flex flex-wrap gap-x-4 gap-y-1.5 border-t border-border pt-4 text-xs">
      {LEGAL_LINKS.map((link) => (
        <Link
          key={link.href}
          href={link.href}
          className={
            link.href === current
              ? "font-medium text-foreground"
              : "text-muted-foreground underline underline-offset-2 hover:text-foreground"
          }
        >
          {link.label}
        </Link>
      ))}
    </nav>
  );
}
