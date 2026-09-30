// A small, deliberately limited markdown renderer for chat bubbles — not a
// full parser/library. It builds React elements directly (never
// dangerouslySetInnerHTML), so there's no HTML-injection surface even though
// the input is model-generated text. Only supports what the system prompt
// actually asks the model to produce: **bold**, "- item"/"1. item" lists,
// and paragraphs. Headers, links, and code fences are intentionally not
// recognized — the prompt tells the model not to use them, so a model that
// slips up shows the literal characters rather than silently rendering
// something we didn't ask for (e.g. an auto-linked, possibly hallucinated URL).

function renderInline(text: string, keyPrefix: string): React.ReactNode {
  const segments = text.split(/(\*\*[^*]+\*\*)/g).filter((s) => s.length > 0);
  return segments.map((segment, i) => {
    if (segment.startsWith("**") && segment.endsWith("**") && segment.length > 4) {
      return <strong key={`${keyPrefix}-${i}`}>{segment.slice(2, -2)}</strong>;
    }
    return <span key={`${keyPrefix}-${i}`}>{segment}</span>;
  });
}

export function ChatMarkdown({ text }: { text: string }) {
  const lines = text.split("\n");
  const blocks: React.ReactNode[] = [];
  let list: { type: "ul" | "ol"; items: string[] } | null = null;
  let paragraph: string[] = [];

  // This renders as a bare fragment (see the return below), not a flex container — a
  // single text part can hold multiple blocks (e.g. a paragraph followed by a list) and
  // the message bubble's own `gap-2` only ever applies between *parts*, not between
  // blocks nested inside one part's fragment. `mt-2` on every block but the first gets
  // the same visual spacing without introducing a wrapper element — chat-widget.tsx
  // wraps each part in an inline <span> (so a trailing streaming cursor sits right after
  // the text), and a wrapper <div> here would fight that.
  const spacingClass = (extra: string) => (blocks.length === 0 ? extra : `mt-2 ${extra}`);

  const flushParagraph = (key: string) => {
    if (paragraph.length === 0) return;
    blocks.push(
      <p key={key} className={spacingClass("")}>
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
        <ul key={key} className={spacingClass("list-disc space-y-0.5 pl-5")}>
          {items.map((item, i) => (
            <li key={i}>{renderInline(item, `${key}-${i}`)}</li>
          ))}
        </ul>
      ) : (
        <ol key={key} className={spacingClass("list-decimal space-y-0.5 pl-5")}>
          {items.map((item, i) => (
            <li key={i}>{renderInline(item, `${key}-${i}`)}</li>
          ))}
        </ol>
      ),
    );
    list = null;
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    const bulletMatch = /^[-*]\s+(.*)$/.exec(line);
    const numberedMatch = /^\d+[.)]\s+(.*)$/.exec(line);

    if (bulletMatch) {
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
  flushList("l-end");
  flushParagraph("p-end");

  return <>{blocks}</>;
}
