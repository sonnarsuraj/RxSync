"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { useChat } from "@ai-sdk/react";
import { useTranslations, useLocale } from "next-intl";
import {
  MessageCircle,
  X,
  Send,
  Square,
  Bot,
  Loader2,
  RotateCcw,
  Copy,
  Check,
  ArrowDown,
  AlertTriangle,
  Moon,
  Zap,
  Mic,
  MicOff,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { ChatMarkdown } from "@/components/chat-markdown";
import { ChatToolResult } from "@/components/chat-tool-result";
import { clearChatHistory } from "@/lib/actions/chat";
import {
  getQuickLowStock,
  getQuickExpiringBatches,
  getQuickTodaySales,
  getQuickMedicineStock,
  getQuickCustomerBalance,
} from "@/lib/actions/chat-quick-data";
import { FeedbackDialog } from "@/components/feedback-dialog";
import type { ChatUIMessage } from "@/app/api/chat/route";

const SUGGESTION_KEYS = [
  "suggestionLowStock",
  "suggestionTodaySales",
  "suggestionExpiring",
  "suggestionHowToAddCustomer",
] as const;

// Deliberately snapshot lookups — each is a zero-argument snapshot, so "instant" makes sense.
const QUICK_ACTIONS = [
  { toolType: "tool-getLowStockItems", labelKey: "suggestionLowStock", action: getQuickLowStock },
  { toolType: "tool-getTodaySalesSummary", labelKey: "suggestionTodaySales", action: getQuickTodaySales },
  { toolType: "tool-getExpiringBatches", labelKey: "suggestionExpiring", action: getQuickExpiringBatches },
] as const;

type ChatSummary = { lowStockCount: number; todaySalesCount: number; todayRevenue: string };

function isToolPart(part: ChatUIMessage["parts"][number]): part is Extract<typeof part, { type: `tool-${string}` }> {
  return part.type.startsWith("tool-");
}

function messageText(message: ChatUIMessage): string {
  return message.parts
    .filter((p): p is Extract<typeof p, { type: "text" }> => p.type === "text")
    .map((p) => p.text)
    .join("\n\n");
}

// Maps each tool to a specific "what's happening right now" label instead of a generic spinner.
const TOOL_STATUS_KEYS: Record<string, string> = {
  "tool-getLowStockItems": "statusCheckingStock",
  "tool-getExpiringBatches": "statusCheckingExpiry",
  "tool-getTodaySalesSummary": "statusCheckingSales",
  "tool-searchCustomerBalance": "statusCheckingCustomer",
  "tool-searchMedicineStock": "statusCheckingMedicine",
  "tool-checkTicketStatus": "statusCheckingTickets",
  "tool-checkStoreGstSetup": "statusCheckingGst",
  "tool-fileFeedbackTicket": "statusFilingTicket",
};

function activeToolStatusKey(message: ChatUIMessage | undefined): string | null {
  if (!message || message.role !== "assistant") return null;
  const pending = [...message.parts].reverse().find((p) => isToolPart(p) && p.state !== "output-available");
  return pending ? (TOOL_STATUS_KEYS[pending.type] ?? null) : null;
}

function parseQuotaExhausted(message: string): Date | null {
  try {
    const parsed: unknown = JSON.parse(message);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      "kind" in parsed &&
      parsed.kind === "quota_exhausted" &&
      "resetAt" in parsed &&
      typeof parsed.resetAt === "string"
    ) {
      return new Date(parsed.resetAt);
    }
  } catch {
    // Not JSON — an ordinary error message, nothing to extract.
  }
  return null;
}

const emptySubscribe = () => () => {};

const BOTTOM_THRESHOLD_PX = 80;

export function ChatWidget({
  initialMessages,
  summary,
  userId,
  storeId,
}: {
  initialMessages: ChatUIMessage[];
  summary?: ChatSummary;
  userId: string;
  storeId: number | null;
}) {
  const t = useTranslations("Chat");
  const locale = useLocale();
  const pathname = usePathname();
  const draftKey = `rxsync-chat-draft-${userId}`;
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState(() => {
    try {
      return localStorage.getItem(draftKey) ?? "";
    } catch {
      return "";
    }
  });
  const [isNearBottom, setIsNearBottom] = useState(true);
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const [quickActionLoading, setQuickActionLoading] = useState<string | null>(null);
  const [feedbackDialogOpen, setFeedbackDialogOpen] = useState(false);
  const [restingUntil, setRestingUntil] = useState<Date | null>(null);
  const [lastSeenErrorMessage, setLastSeenErrorMessage] = useState<string | undefined>(undefined);
  const [isListening, setIsListening] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const isNearBottomRef = useRef(true);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recognitionRef = useRef<any>(null);

  const { messages, sendMessage, status, error, regenerate, stop, setMessages, clearError } = useChat({
    messages: initialMessages,
  });

  if (error?.message !== lastSeenErrorMessage) {
    setLastSeenErrorMessage(error?.message);
    const resetAt = error ? parseQuotaExhausted(error.message) : null;
    if (resetAt) setRestingUntil(resetAt);
  }
  const isResting = !!restingUntil;

  const speechSupported = useSyncExternalStore(
    emptySubscribe,
    () => typeof window !== "undefined" && ("SpeechRecognition" in window || "webkitSpeechRecognition" in window),
    () => false,
  );

  // Global Keyboard Shortcut: Alt + C or Ctrl + / (Cmd + / on macOS) to toggle widget
  useEffect(() => {
    function handleGlobalKeyDown(e: KeyboardEvent) {
      // Without this, typing in ANY field elsewhere in the app — a medicine name, a
      // customer phone number, a purchase quantity — that happens to involve Alt+C or
      // Ctrl+/ (plausible on some IME/OS input-method combinations) would hijack the
      // keystroke and steal focus into the chat widget mid-entry. This app's whole
      // audience for this shortcut is counter staff actively doing data entry, so this
      // isn't a theoretical edge case — it's the exact context these shortcuts are for.
      const target = e.target as HTMLElement | null;
      const isEditableTarget =
        !!target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (isEditableTarget) return;

      const isAltC = e.altKey && (e.key === "c" || e.key === "C" || e.code === "KeyC");
      const isSlash = (e.ctrlKey || e.metaKey) && (e.key === "/" || e.code === "Slash");

      if (isAltC || isSlash) {
        e.preventDefault();
        setOpen((prev) => {
          const next = !prev;
          if (next) {
            setTimeout(() => inputRef.current?.focus(), 60);
          }
          return next;
        });
      }
    }

    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, []);

  // Stop voice recognition if widget closes or unmounts
  useEffect(() => {
    if (!open && isListening && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Recognition already stopped
      }
      setIsListening(false);
    }
  }, [open, isListening]);

  useEffect(() => {
    if (!restingUntil) return;
    const timer = setTimeout(() => {
      setRestingUntil(null);
      clearError();
    }, Math.max(restingUntil.getTime() - Date.now(), 0));
    return () => clearTimeout(timer);
  }, [restingUntil, clearError]);

  useEffect(() => {
    try {
      if (input) localStorage.setItem(draftKey, input);
      else localStorage.removeItem(draftKey);
    } catch {
      // Draft preservation is convenience, nothing to recover.
    }
  }, [draftKey, input]);

  useEffect(() => {
    if (isNearBottomRef.current) {
      const el = scrollRef.current;
      if (el) el.scrollTop = el.scrollHeight;
    }
  }, [messages, status]);

  useEffect(() => {
    if (open) {
      scrollToBottom();
      inputRef.current?.focus();
    }
  }, [open]);

  const isBusy = status === "submitted" || status === "streaming";
  const lastMessage = messages[messages.length - 1];
  const pendingToolStatusKey = status === "streaming" ? activeToolStatusKey(lastMessage) : null;

  const announcement = status === "ready" && lastMessage?.role === "assistant" ? messageText(lastMessage) : "";

  const errorText = error
    ? typeof navigator !== "undefined" && !navigator.onLine
      ? t("errorOffline")
      : error.message
    : "";

  const formattedRestingTime = restingUntil
    ? new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" }).format(restingUntil)
    : "";

  function handleScroll() {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom < BOTTOM_THRESHOLD_PX;
    isNearBottomRef.current = nearBottom;
    setIsNearBottom(nearBottom);
  }

  function scrollToBottom() {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
    isNearBottomRef.current = true;
    setIsNearBottom(true);
  }

  function resetInputHeight() {
    const el = inputRef.current;
    if (el) el.style.height = "auto";
  }

  // Voice-to-Text via native Web Speech API (supports en-IN, hi-IN, mr-IN)
  function toggleVoiceInput() {
    if (isListening) {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
      setIsListening(false);
      return;
    }

    if (typeof window === "undefined") return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) return;

    try {
      const recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.lang = locale === "hi" ? "hi-IN" : locale === "mr" ? "mr-IN" : "en-IN";

      recognition.onstart = () => {
        setIsListening(true);
      };

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      recognition.onresult = (event: any) => {
        const transcript = event.results?.[0]?.[0]?.transcript;
        if (transcript) {
          setInput((prev) => {
            const trimmed = prev.trim();
            return trimmed ? `${trimmed} ${transcript}` : transcript;
          });
          setTimeout(() => {
            if (inputRef.current) {
              inputRef.current.style.height = "auto";
              inputRef.current.style.height = `${Math.min(inputRef.current.scrollHeight, 128)}px`;
              inputRef.current.focus();
            }
          }, 20);
        }
      };

      recognition.onerror = () => {
        setIsListening(false);
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setIsListening(false);
    }
  }

  // Returns whether it actually showed something — the caller (tryExecuteQuickQuery)
  // uses this to decide whether the pre-routed guess was right at all. A stock/balance
  // regex match is a guess about the user's INTENT ("dolo stock" -> search for medicine
  // "dolo"), and it's a much weaker signal than the exact-phrase snapshot patterns: it
  // can just as easily fire on a genuine question that happens to end in a trigger word
  // ("is dolo low on stock?"). An empty result is the best available signal that this was
  // a misfire, not a real search — falling through to the AI instead of dead-ending on a
  // "not found" card with no explanation is what makes a wrong guess merely wasted
  // latency instead of a confusing dead end.
  async function handleQuickSearch(
    toolType: "tool-searchMedicineStock" | "tool-searchCustomerBalance",
    label: string,
    inputObj: Record<string, unknown>,
    action: () => Promise<Record<string, unknown>>,
  ): Promise<boolean> {
    setQuickActionLoading(toolType);
    try {
      const output = await action();
      const hasResults =
        (Array.isArray(output.medicines) && output.medicines.length > 0) ||
        (Array.isArray(output.customers) && output.customers.length > 0);
      if (!hasResults) return false;

      const stamp = Date.now();
      const userMessage: ChatUIMessage = {
        id: `local-${stamp}-u`,
        role: "user",
        parts: [{ type: "text", text: label }],
      };
      const resultMessage: ChatUIMessage = {
        id: `local-${stamp}-a`,
        role: "assistant",
        parts: [
          {
            type: toolType,
            toolCallId: `local-${stamp}`,
            state: "output-available",
            input: inputObj,
            output,
          } as ChatUIMessage["parts"][number],
        ],
      };
      setMessages((prev) => [...prev, userMessage, resultMessage]);
      scrollToBottom();
      return true;
    } catch {
      // Treat a failed guess the same as an empty one — fall through to the AI rather
      // than surface a raw error for what might not even be a real search query.
      return false;
    } finally {
      setQuickActionLoading(null);
    }
  }

  // Unlike handleQuickSearch, these three patterns are exact-phrase matches against a
  // small fixed list ("low stock", "today sales", ...), not an open-ended regex guessing
  // at intent — a real user typing exactly that phrase means it, so an empty result here
  // (e.g. genuinely nothing low on stock) is shown as the answer, not treated as a misfire.
  async function handleQuickSnapshot(
    toolType: "tool-getLowStockItems" | "tool-getExpiringBatches" | "tool-getTodaySalesSummary",
    label: string,
    action: () => Promise<Record<string, unknown>>,
  ) {
    setQuickActionLoading(toolType);
    const stamp = Date.now();
    const userMessage: ChatUIMessage = {
      id: `local-${stamp}-u`,
      role: "user",
      parts: [{ type: "text", text: label }],
    };
    try {
      const output = await action();
      // On the AI-tool path, the model always narrates an empty/errored result in its
      // own reply text; this bypass has no model, so ChatToolResult returning null for
      // an empty items/batches array (or an error-shaped output with neither) would
      // otherwise leave a blank pill with nothing in it.
      const isEmptyList =
        (Array.isArray(output.items) && output.items.length === 0) ||
        (Array.isArray(output.batches) && output.batches.length === 0);
      const noteText =
        typeof output.error === "string"
          ? output.error
          : isEmptyList && typeof output.note === "string"
            ? output.note
            : null;
      const resultMessage: ChatUIMessage = {
        id: `local-${stamp}-a`,
        role: "assistant",
        parts: [
          ...(noteText ? [{ type: "text" as const, text: noteText }] : []),
          {
            type: toolType,
            toolCallId: `local-${stamp}`,
            state: "output-available",
            input: {},
            output,
          } as ChatUIMessage["parts"][number],
        ],
      };
      setMessages((prev) => [...prev, userMessage, resultMessage]);
      scrollToBottom();
    } catch {
      const errorMessage: ChatUIMessage = {
        id: `local-${stamp}-a`,
        role: "assistant",
        parts: [{ type: "text", text: t("quickActionError") }],
      };
      setMessages((prev) => [...prev, userMessage, errorMessage]);
      scrollToBottom();
    } finally {
      setQuickActionLoading(null);
    }
  }

  // Pre-route simple snapshot and search patterns through Server Actions directly.
  // 0ms LLM latency, zero AI quota consumed, and stays functional even while resting.
  async function tryExecuteQuickQuery(rawText: string): Promise<boolean> {
    const text = rawText.trim().toLowerCase();

    // 1. Low stock
    if (
      text === "low stock" ||
      text === "low stock items" ||
      text === "check low stock" ||
      text === "kam stock" ||
      text === "stock shortage" ||
      text === t("suggestionLowStock").toLowerCase()
    ) {
      await handleQuickSnapshot("tool-getLowStockItems", rawText, getQuickLowStock);
      return true;
    }

    // 2. Expiring
    if (
      text === "expiring" ||
      text === "expiring items" ||
      text === "expiring medicines" ||
      text === "near expiry" ||
      text === "expiry check" ||
      text === "khatam hone wale" ||
      text === t("suggestionExpiring").toLowerCase()
    ) {
      await handleQuickSnapshot("tool-getExpiringBatches", rawText, getQuickExpiringBatches);
      return true;
    }

    // 3. Today's sales (safeguarded for staff in server action & route)
    if (
      text === "today sales" ||
      text === "today's sale" ||
      text === "today's sales" ||
      text === "todays sales" ||
      text === "aaj ki sale" ||
      text === "aajchi vikri" ||
      text === "sales today" ||
      text === t("suggestionTodaySales").toLowerCase()
    ) {
      await handleQuickSnapshot("tool-getTodaySalesSummary", rawText, getQuickTodaySales);
      return true;
    }

    // 4. Medicine stock (e.g., "stock of dolo", "dolo stock", "check stock dolo")
    const stockMatch =
      text.match(/^(?:check\s+)?stock\s+(?:of\s+)?([a-z0-9\s\-]+)$/i) ||
      text.match(/^([a-z0-9\s\-]+)\s+stock$/i);
    if (stockMatch) {
      const medQuery = stockMatch[1].trim();
      if (medQuery && medQuery !== "low" && medQuery !== "out of" && medQuery !== "all") {
        const handled = await handleQuickSearch(
          "tool-searchMedicineStock",
          rawText,
          { query: medQuery },
          () => getQuickMedicineStock(medQuery),
        );
        if (handled) return true;
        // Empty result — likely a real question that happened to match this pattern
        // (e.g. "is dolo low on stock?"), not an actual medicine name. Fall through to
        // the other patterns / the AI below instead of dead-ending here.
      }
    }

    // 5. Customer balance / udhaar (e.g., "balance of rahul", "udhaar of rahul", "rahul udhaar")
    const balanceMatch =
      text.match(/^(?:balance|udhaar|udhar|khata|dues)\s+(?:of\s+)?([a-z0-9\s\-]+)$/i) ||
      text.match(/^([a-z0-9\s\-]+)\s+(?:balance|udhaar|udhar|khata|dues)$/i);
    if (balanceMatch) {
      const custQuery = balanceMatch[1].trim();
      if (custQuery) {
        const handled = await handleQuickSearch(
          "tool-searchCustomerBalance",
          rawText,
          { query: custQuery },
          () => getQuickCustomerBalance(custQuery),
        );
        if (handled) return true;
        // Same reasoning as the stock pattern above — an empty result likely means this
        // was a real question, not a customer name; let it go to the AI instead.
      }
    }

    return false;
  }

  async function submit(text: string) {
    if (!text.trim() || isBusy) return;

    if (isListening && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      setIsListening(false);
    }

    // Attempt instant hybrid execution first
    const handled = await tryExecuteQuickQuery(text);
    if (handled) {
      setInput("");
      resetInputHeight();
      return;
    }

    // If quota exhausted and not a recognized quick query, stop here — the persistent
    // resting banner (rendered whenever isResting is true) explains why, but scroll to
    // it in case the user's scrolled away, so this doesn't look like a silent no-op.
    if (isResting) {
      scrollToBottom();
      return;
    }

    sendMessage({ text }, { body: { currentPath: pathname } });
    setInput("");
    resetInputHeight();
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    void submit(input);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
      e.preventDefault();
      void submit(input);
    }
  }

  function handleInputChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    setInput(e.target.value);
    const el = e.target;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }

  function handleNewConversation() {
    stop();
    setMessages([]);
    clearError();
    scrollToBottom();
    void clearChatHistory();
  }

  async function handleCopy(message: ChatUIMessage) {
    try {
      await navigator.clipboard.writeText(messageText(message));
      setCopiedMessageId(message.id);
      setTimeout(() => setCopiedMessageId((current) => (current === message.id ? null : current)), 2000);
    } catch {
      // Clipboard permission denied or unavailable
    }
  }

  async function handleQuickAction(quickAction: (typeof QUICK_ACTIONS)[number]) {
    await handleQuickSnapshot(quickAction.toolType, t(quickAction.labelKey), quickAction.action);
  }

  return (
    <div
      className={cn(
        "fixed right-4 z-40 flex flex-col-reverse items-end gap-3 sm:right-6 sm:bottom-[calc(1.5rem+env(safe-area-inset-bottom))]",
        // On the phone billing screen a sticky checkout bar sits above the
        // bottom nav; keep the bubble clear of its "Complete sale" button.
        pathname?.startsWith("/dashboard/billing")
          ? "bottom-[calc(9.5rem+env(safe-area-inset-bottom))]"
          : "bottom-[calc(6rem+env(safe-area-inset-bottom))]",
      )}
    >
      <div className="relative">
        <Button
          type="button"
          size="icon-lg"
          onClick={() => setOpen((v) => !v)}
          aria-label={open ? t("closeLabel") : t("openLabel")}
          title={`${open ? t("closeLabel") : t("openLabel")} (${t("shortcutHint")})`}
          className="size-13 rounded-full shadow-lg"
        >
          {open ? <X className="size-5" /> : <MessageCircle className="size-5" />}
        </Button>
        {!open && isBusy && (
          <span className="pointer-events-none absolute -right-0.5 -top-0.5 flex size-3.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-destructive opacity-75" />
            <span className="relative inline-flex size-3.5 rounded-full border-2 border-card bg-destructive" />
          </span>
        )}
      </div>

      <div aria-live="polite" className="sr-only">
        {announcement}
      </div>

      {open && (
        <div className="flex h-[min(70dvh,600px)] max-h-[calc(100dvh-8rem)] w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-3xl border border-border bg-card shadow-xl sm:w-[380px] lg:h-[min(75dvh,720px)] lg:w-[420px]">
          <div className="flex items-center gap-2.5 border-b border-border bg-secondary/50 px-4 py-3">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
              <Bot className="size-4" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-heading text-sm font-semibold text-foreground">{t("title")}</p>
            </div>
            <Badge variant="outline" className="hidden sm:inline-flex text-[10px] text-muted-foreground px-1.5 py-0 font-normal">
              {t("shortcutHint")}
            </Badge>
            {messages.length > 0 && (
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                onClick={handleNewConversation}
                aria-label={t("newConversation")}
                title={t("newConversation")}
              >
                <RotateCcw className="size-3.5" />
              </Button>
            )}
          </div>

          <div className="relative flex-1 min-h-0">
            <div
              ref={scrollRef}
              onScroll={handleScroll}
              className="flex h-full flex-col gap-3 overflow-y-auto px-4 py-4"
            >
              {messages.length === 0 && isResting && (
                <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
                  <Moon className="size-6 text-muted-foreground" />
                  <p className="text-sm text-muted-foreground max-w-[240px]">
                    {t("restingMessage", { time: formattedRestingTime })}
                  </p>
                  <button
                    type="button"
                    onClick={() => setFeedbackDialogOpen(true)}
                    className="text-xs font-medium text-primary hover:underline"
                  >
                    {t("reportInstead")}
                  </button>
                </div>
              )}

              {messages.length === 0 && !isResting && (
                <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
                  <p className="text-sm text-muted-foreground max-w-[240px]">{t("greeting")}</p>
                  {summary && (summary.lowStockCount > 0 || summary.todaySalesCount > 0) && (
                    <div className="flex flex-wrap justify-center gap-2">
                      {summary.lowStockCount > 0 && (
                        <Badge variant="warning">{t("summaryLowStock", { count: summary.lowStockCount })}</Badge>
                      )}
                      {summary.todaySalesCount > 0 && (
                        <Badge variant="success">{t("summaryTodaySales", { revenue: summary.todayRevenue })}</Badge>
                      )}
                    </div>
                  )}
                  <div className="flex flex-wrap justify-center gap-2 px-2">
                    {SUGGESTION_KEYS.map((key) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => void submit(t(key))}
                        className="rounded-full border border-border bg-secondary/60 px-3 py-1.5 text-xs text-foreground transition-colors hover:bg-secondary"
                      >
                        {t(key)}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {messages.map((message) => {
                const isStreamingLastAssistant =
                  status === "streaming" && message.id === lastMessage?.id && message.role === "assistant";
                const hasText = message.parts.some((p) => p.type === "text" && p.text.trim().length > 0);
                const isLocalMessage = message.id.startsWith("local-");
                return (
                  <div
                    key={message.id}
                    className={cn(
                      "flex gap-2 animate-in fade-in slide-in-from-bottom-1 duration-200",
                      message.role === "user" ? "justify-end" : "justify-start",
                    )}
                  >
                    {message.role === "assistant" && (
                      <div
                        className={cn(
                          "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full",
                          isLocalMessage ? "bg-muted text-muted-foreground" : "bg-primary text-primary-foreground",
                        )}
                      >
                        {isLocalMessage ? <Zap className="size-3.5" /> : <Bot className="size-3.5" />}
                      </div>
                    )}
                    <div className={cn("flex min-w-0 max-w-[85%] flex-col gap-1", message.role === "user" && "items-end")}>
                      <div
                        className={cn(
                          "min-w-0 whitespace-pre-wrap rounded-2xl px-3.5 py-2 text-sm leading-relaxed flex flex-col gap-2",
                          message.role === "user"
                            ? "bg-primary text-primary-foreground rounded-br-sm"
                            : "bg-secondary text-foreground rounded-bl-sm",
                        )}
                      >
                        {message.parts.map((part, i) => {
                          if (part.type === "text") {
                            const isLastPart = i === message.parts.length - 1;
                            return (
                              <span key={i}>
                                <ChatMarkdown text={part.text} />
                                {isStreamingLastAssistant && isLastPart && (
                                  <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse bg-current align-middle" />
                                )}
                              </span>
                            );
                          }
                          if (isToolPart(part)) {
                            return <ChatToolResult key={i} part={part} />;
                          }
                          return null;
                        })}
                      </div>
                      {message.role === "assistant" && hasText && !isStreamingLastAssistant && (
                        <button
                          type="button"
                          onClick={() => void handleCopy(message)}
                          aria-label={t("copyMessage")}
                          className="flex items-center gap-1 px-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
                        >
                          {copiedMessageId === message.id ? (
                            <>
                              <Check className="size-3" /> {t("copied")}
                            </>
                          ) : (
                            <Copy className="size-3" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              {(status === "submitted" || pendingToolStatusKey) && (
                <div className="flex justify-start animate-in fade-in slide-in-from-bottom-1 duration-200">
                  <div className="flex items-center gap-1.5 rounded-2xl rounded-bl-sm bg-secondary px-3.5 py-2 text-sm text-muted-foreground">
                    <Loader2 className="size-3.5 animate-spin" />
                    {pendingToolStatusKey ? t(pendingToolStatusKey) : t("thinking")}
                  </div>
                </div>
              )}

              {isResting && messages.length > 0 && (
                <div className="flex items-start gap-2 rounded-2xl rounded-bl-sm border border-border bg-secondary/50 px-3.5 py-2.5 text-sm">
                  <Moon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  <div className="flex flex-col items-start gap-1">
                    <p className="text-muted-foreground">{t("restingMessage", { time: formattedRestingTime })}</p>
                    <button
                      type="button"
                      onClick={() => setFeedbackDialogOpen(true)}
                      className="text-xs font-medium text-primary hover:underline"
                    >
                      {t("reportInstead")}
                    </button>
                  </div>
                </div>
              )}

              {error && !isResting && (
                <div className="flex items-start gap-2 rounded-2xl rounded-bl-sm border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-sm">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" />
                  <div className="flex flex-col items-start gap-1.5">
                    <p className="text-xs text-destructive">{errorText}</p>
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() => regenerate({ body: { currentPath: pathname } })}
                    >
                      {t("retry")}
                    </Button>
                  </div>
                </div>
              )}
            </div>

            {!isNearBottom && (
              <button
                type="button"
                onClick={scrollToBottom}
                aria-label={t("jumpToLatest")}
                className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground shadow-md transition-colors hover:bg-secondary"
              >
                <ArrowDown className="size-3.5" />
                {t("jumpToLatest")}
              </button>
            )}
          </div>

          {/* Quick action buttons — works even when AI is resting */}
          <div className="flex flex-wrap gap-1.5 border-t border-border px-3 pt-2.5 pb-1">
            {QUICK_ACTIONS.map((quickAction) => (
              <button
                key={quickAction.toolType}
                type="button"
                onClick={() => void handleQuickAction(quickAction)}
                disabled={quickActionLoading === quickAction.toolType}
                className="flex items-center gap-1 rounded-full border border-border bg-secondary/40 px-2.5 py-1 text-xs text-foreground transition-colors hover:bg-secondary disabled:opacity-60"
              >
                {quickActionLoading === quickAction.toolType ? (
                  <Loader2 className="size-3 animate-spin" />
                ) : (
                  <Zap className="size-3" />
                )}
                {t(quickAction.labelKey)}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="flex items-end gap-1.5 border-t border-border p-3">
            <Textarea
              ref={inputRef}
              value={input}
              onChange={handleInputChange}
              onKeyDown={handleKeyDown}
              placeholder={isResting ? t("restingInputPlaceholder") : t("placeholder")}
              disabled={isBusy}
              rows={1}
              className="max-h-32 min-h-10 flex-1 resize-none rounded-2xl py-2.5 leading-relaxed"
            />
            {speechSupported && (
              <Button
                type="button"
                size="icon"
                variant={isListening ? "destructive" : "ghost"}
                onClick={toggleVoiceInput}
                disabled={isBusy}
                aria-label={isListening ? t("voiceListening") : t("voiceStart")}
                title={isListening ? t("voiceListening") : t("voiceStart")}
                className={cn("rounded-full shrink-0 transition-colors", isListening && "animate-pulse")}
              >
                {isListening ? <MicOff className="size-4" /> : <Mic className="size-4" />}
              </Button>
            )}
            {isBusy ? (
              <Button type="button" size="icon" variant="outline" className="rounded-full shrink-0" onClick={() => stop()}>
                <Square className="size-3.5" />
              </Button>
            ) : (
              <Button type="submit" size="icon" className="rounded-full shrink-0" disabled={!input.trim()}>
                <Send className="size-4" />
              </Button>
            )}
          </form>
        </div>
      )}

      <FeedbackDialog storeId={storeId} open={feedbackDialogOpen} onOpenChange={setFeedbackDialogOpen} />
    </div>
  );
}
