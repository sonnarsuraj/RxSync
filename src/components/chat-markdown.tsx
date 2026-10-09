"use client";

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";

// Safe, structured markdown renderer for RxSync chat bubbles.
// Builds React elements directly (never dangerouslySetInnerHTML), preventing any HTML injection.
// Supports:
// - **bold**
// - `inline code / batch codes`
// - [In-app navigation links](/dashboard/...) and web links
// - - Bullet lists and 1. numbered lists
// - Mini markdown tables (| Col 1 | Col 2 |)
// - ### Headings / section labels

function renderInline(text: string, keyPrefix: string): React.ReactNode {
  // Regex to split on:
  // 1. **bold**
  // 2. `code`
  // 3. [link text](url)
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  const segments = text.split(tokenRegex).filter((s) => s.length > 0);

  return segments.map((segment, i) => {
    const key = `${keyPrefix}-${i}`;

    // Bold **text**
    if (segment.startsWith("**") && segment.endsWith("**") && segment.length > 4) {
      return (
        <strong key={key} className="font-semibold text-foreground">
          {segment.slice(2, -2)}
        </strong>
      );
    }

    // Code `token`
    if (segment.startsWith("`") && segment.endsWith("`") && segment.length > 2) {
      return (
        <code
          key={key}
          className="rounded-md border border-border/70 bg-background/80 px-1.5 py-0.5 font-mono text-[0.8em] font-medium text-foreground"
        >
          {segment.slice(1, -1)}
        </code>
      );
    }

    // Link [text](url)
    const linkMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(segment);
    if (linkMatch) {
      const [, label, url] = linkMatch;
      const isInternal = url.startsWith("/") || url.startsWith("#");
      if (isInternal) {
        return (
          <Link
            key={key}
            href={url}
            className="inline-flex items-center gap-0.5 font-medium text-primary underline underline-offset-3 decoration-primary/40 transition-colors hover:text-primary/80 hover:decoration-primary"
          >
            <span>{label}</span>
            <ArrowUpRight className="size-3 inline shrink-0" />
          </Link>
        );
      }
      return (
        <a
          key={key}
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-0.5 font-medium text-primary underline underline-offset-3 decoration-primary/40 transition-colors hover:text-primary/80 hover:decoration-primary"
        >
          <span>{label}</span>
          <ArrowUpRight className="size-3 inline shrink-0" />
        </a>
      );
    }

    return <span key={key}>{segment}</span>;
  });
}

function parseTableLine(line: string): string[] {
  return line
    .split("|")
    .slice(1, -1)
    .map((cell) => cell.trim());
}

export function ChatMarkdown({ text }: { text: string }) {
  const lines = text.split("\n");
  const blocks: React.ReactNode[] = [];
  let list: { type: "ul" | "ol"; items: string[] } | null = null;
  let tableLines: string[] = [];
  let paragraph: string[] = [];

  const spacingClass = (extra: string) => (blocks.length === 0 ? extra : `mt-2 ${extra}`);

  const flushParagraph = (key: string) => {
    if (paragraph.length === 0) return;
    blocks.push(
      <p key={key} className={spacingClass("leading-relaxed")}>
        {renderInline(paragraph.join(" "), key)}
      </p>,
    );
    paragraph = [];
  };

  const flushList = (key: string) => {
    if (!list) return;
    const items = list.items;
    blocks.push(
      list.type === "ul" ? (
        <ul key={key} className={spacingClass("list-disc space-y-1 pl-4 leading-relaxed")}>
          {items.map((item, i) => (
            <li key={i}>{renderInline(item, `${key}-${i}`)}</li>
          ))}
        </ul>
      ) : (
        <ol key={key} className={spacingClass("list-decimal space-y-1 pl-4 leading-relaxed")}>
          {items.map((item, i) => (
            <li key={i}>{renderInline(item, `${key}-${i}`)}</li>
          ))}
        </ol>
      ),
    );
    list = null;
  };

  const flushTable = (key: string) => {
    if (tableLines.length < 2) {
      // Not a real table, flush as regular lines
      tableLines.forEach((tLine) => paragraph.push(tLine));
      tableLines = [];
      return;
    }

    const headers = parseTableLine(tableLines[0]);
    // Row 1 is divider (| --- | --- |)
    const bodyRows = tableLines.slice(2).map(parseTableLine);

    blocks.push(
      <div key={key} className={spacingClass("w-full overflow-x-auto rounded-xl border border-border/80 bg-background/50 text-xs shadow-xs")}>
        <table className="w-full border-collapse text-left">
          <thead className="border-b border-border/70 bg-secondary/50 font-medium text-muted-foreground">
            <tr>
              {headers.map((h, i) => (
                <th key={i} className="px-2.5 py-1.5 font-semibold">
                  {renderInline(h, `${key}-h-${i}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border/40">
            {bodyRows.map((row, rIdx) => (
              <tr key={rIdx} className="hover:bg-secondary/20 transition-colors">
                {row.map((cell, cIdx) => (
                  <td key={cIdx} className="px-2.5 py-1.5">
                    {renderInline(cell, `${key}-c-${rIdx}-${cIdx}`)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>,
    );
    tableLines = [];
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    const isTableLine = line.startsWith("|") && line.endsWith("|");
    const bulletMatch = /^[-*]\s+(.*)$/.exec(line);
    const numberedMatch = /^\d+[.)]\s+(.*)$/.exec(line);
    const heading3Match = /^###\s+(.*)$/.exec(line);
    const heading2Match = /^##?\s+(.*)$/.exec(line);

    if (isTableLine) {
      flushParagraph(`p-${idx}`);
      flushList(`l-${idx}`);
      tableLines.push(line);
      return;
    }

    // Flush any pending table if line is not a table row
    if (tableLines.length > 0) {
      flushTable(`tbl-${idx}`);
    }

    if (heading3Match) {
      flushParagraph(`p-${idx}`);
      flushList(`l-${idx}`);
      blocks.push(
        <p key={`h3-${idx}`} className={spacingClass("text-xs font-bold uppercase tracking-wider text-muted-foreground")}>
          {renderInline(heading3Match[1], `h3-${idx}`)}
        </p>,
      );
    } else if (heading2Match) {
      flushParagraph(`p-${idx}`);
      flushList(`l-${idx}`);
      blocks.push(
        <p key={`h2-${idx}`} className={spacingClass("text-sm font-semibold text-foreground")}>
          {renderInline(heading2Match[1], `h2-${idx}`)}
        </p>,
      );
    } else if (bulletMatch) {
      flushParagraph(`p-${idx}`);
      if (!list || list.type !== "ul") {
        flushList(`l-${idx}`);
        list = { type: "ul", items: [] };
      }
      list.items.push(bulletMatch[1]);
    } else if (numberedMatch) {
      flushParagraph(`p-${idx}`);
      if (!list || list.type !== "ol") {
        flushList(`l-${idx}`);
        list = { type: "ol", items: [] };
      }
      list.items.push(numberedMatch[1]);
    } else if (line === "") {
      flushList(`l-${idx}`);
      flushParagraph(`p-${idx}`);
    } else {
      flushList(`l-${idx}`);
      paragraph.push(line);
    }
  });

  if (tableLines.length > 0) {
    flushTable("tbl-end");
  }
  flushList("l-end");
  flushParagraph("p-end");

  return <>{blocks}</>;
}
