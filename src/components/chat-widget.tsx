"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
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
  Maximize2,
  Minimize2,
  Volume2,
  VolumeX,
  ThumbsUp,
  ThumbsDown,
  Sparkles,
  Search,
  FileText,
  Truck,
  TrendingUp,
  HelpCircle,
  PanelRightClose,
  PanelRightOpen,
  Headphones,
  ArrowUpRight,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { ChatMarkdown } from "@/components/chat-markdown";
import { ChatToolResult } from "@/components/chat-tool-result";
import { clearChatHistory, recordChatMiss, saveChatHistory } from "@/lib/actions/chat";
import { getISTHour } from "@/lib/date-utils";
import {
  cell,
  followUpsFor,
  formatCustomerBills,
  formatMedicineBatches,
  formatPaymentSplit,
  formatPeriodSales,
  salesPeriodRange,
  type FollowUp,
  type FollowUpTopic,
  type SalesPeriod,
} from "@/lib/chat-answers";
import {
  parseOfflineIntent,
  greetingText,
  THANKS_TEXT,
  OFFLINE_HELP_TEXT,
  pageInfoText,
  howToText,
  navigateText,
  unknownText,
} from "@/lib/chat-offline";
import {
  getQuickLowStock,
  getQuickExpiringBatches,
  getQuickTodaySales,
  getQuickMedicineStock,
  getQuickCustomerBalance,
  getQuickInvoiceDetails,
  getQuickSupplierPayables,
  getQuickTopSellingMedicines,
  getQuickCustomerDues,
  getQuickSalesForPeriod,
  getQuickPaymentSplitToday,
  getQuickMedicineBatches,
  getQuickCustomerBills,
} from "@/lib/actions/chat-quick-data";
import { FeedbackDialog } from "@/components/feedback-dialog";
import type { ChatUIMessage } from "@/app/api/chat/route";

// Deliberately snapshot lookups — each is a zero-argument snapshot, so "instant" makes sense.
const QUICK_ACTIONS = [
  { toolType: "tool-getLowStockItems", labelKey: "suggestionLowStock", action: getQuickLowStock },
  { toolType: "tool-getTodaySalesSummary", labelKey: "suggestionTodaySales", action: getQuickTodaySales },
  { toolType: "tool-getExpiringBatches", labelKey: "suggestionExpiring", action: getQuickExpiringBatches },
  {
    toolType: "tool-getTopSellingMedicines",
    labelKey: "suggestionTopMedicines",
    action: () => getQuickTopSellingMedicines(5),
  },
] as const;

const SLASH_COMMANDS = [
  { cmd: "/stock", labelKey: "slashStock", icon: Search },
  { cmd: "/expiring", labelKey: "slashExpiring", icon: Zap },
  { cmd: "/today", labelKey: "slashToday", icon: Sparkles },
  { cmd: "/invoice", labelKey: "slashInvoice", icon: FileText },
  { cmd: "/udhaar", labelKey: "slashUdhaar", icon: Search },
  { cmd: "/supplier", labelKey: "slashSupplier", icon: Truck },
  { cmd: "/top", labelKey: "slashTop", icon: TrendingUp },
  { cmd: "/help", labelKey: "slashHelp", icon: HelpCircle },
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
  "tool-getInvoiceDetails": "statusCheckingInvoice",
  "tool-getSupplierPayables": "statusCheckingSuppliers",
  "tool-getTopSellingMedicines": "statusCheckingTop",
  "tool-checkTicketStatus": "statusCheckingTickets",
  "tool-checkStoreGstSetup": "statusCheckingGst",
  "tool-fileFeedbackTicket": "statusFilingTicket",
};

function activeToolStatusKey(message: ChatUIMessage | undefined): string | null {
  if (!message || message.role !== "assistant") return null;
  const pending = [...message.parts].reverse().find((p) => isToolPart(p) && p.state !== "output-available");
  return pending ? (TOOL_STATUS_KEYS[pending.type] ?? null) : null;
}

/** What an answer was about, kept per message so its follow-up buttons can use what it found. */
type AnswerMeta = { topic: FollowUpTopic; output?: Record<string, unknown>; period?: SalesPeriod };

// Which follow-up buttons a tool card gets.
const TOOL_TOPICS: Record<string, FollowUpTopic> = {
  "tool-getLowStockItems": "lowStock",
  "tool-getExpiringBatches": "expiring",
  "tool-getTodaySalesSummary": "todaySales",
  "tool-getTopSellingMedicines": "topSelling",
  "tool-searchMedicineStock": "medicineStock",
  "tool-searchCustomerBalance": "customerBalance",
  "tool-getSupplierPayables": "supplierPayables",
  "tool-getInvoiceDetails": "invoice",
};

// Old AI-era history can hold assistant turns that never got content (the failed calls):
// don't render those as empty bubbles.
function hasContent(message: ChatUIMessage): boolean {
  return message.parts.some((p) => (p.type === "text" && p.text.trim().length > 0) || p.type.startsWith("tool-"));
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

function playBeep(type: "start" | "chime" = "chime") {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    if (type === "start") {
      osc.frequency.setValueAtTime(440, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
      osc.start();
      osc.stop(ctx.currentTime + 0.12);
    } else {
      osc.frequency.setValueAtTime(587.33, ctx.currentTime);
      osc.frequency.setValueAtTime(880, ctx.currentTime + 0.08);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.2);
      osc.start();
      osc.stop(ctx.currentTime + 0.2);
    }
  } catch {
    // Ignore audio restrictions
  }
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
  const router = useRouter();
  const draftKey = `rxsync-chat-draft-${userId}`;

  const [open, setOpen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isDocked, setIsDocked] = useState(false);
  const [handsFree, setHandsFree] = useState(false);
  const handsFreeRef = useRef(false);
  const [input, setInput] = useState("");
  const [isNearBottom, setIsNearBottom] = useState(true);
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [feedbackState, setFeedbackState] = useState<Record<string, "up" | "down">>({});
  const [quickActionLoading, setQuickActionLoading] = useState<string | null>(null);
  const [answerMeta, setAnswerMeta] = useState<Record<string, AnswerMeta>>({});
  const [feedbackDialogOpen, setFeedbackDialogOpen] = useState(false);
  const [restingUntil, setRestingUntil] = useState<Date | null>(null);
  const [lastSeenErrorMessage, setLastSeenErrorMessage] = useState<string | undefined>(undefined);
  const [isListening, setIsListening] = useState(false);
  const [showSlashMenu, setShowSlashMenu] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const isNearBottomRef = useRef(true);
  const previousStatusRef = useRef<string>("ready");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recognitionRef = useRef<any>(null);

  const { messages, status, error, regenerate, stop, setMessages, clearError } = useChat({
    messages: initialMessages.filter((m) => m.role === "user" || hasContent(m)),
  });

  // Persist the conversation (answers are built locally now, so no server route saves them).
  const initialMessagesRef = useRef(messages);
  useEffect(() => {
    if (messages === initialMessagesRef.current) return;
    const timer = setTimeout(() => void saveChatHistory(messages), 800);
    return () => clearTimeout(timer);
  }, [messages]);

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

  // Active page detection for context awareness
  const saleMatch = pathname?.match(/\/dashboard\/sales\/(\d+)\/invoice/);
  const currentSaleId = saleMatch ? parseInt(saleMatch[1], 10) : null;
  const isInvoicePage = !!currentSaleId;
  const isBillingPage = pathname?.startsWith("/dashboard/billing");
  const isInventoryPage = pathname?.startsWith("/dashboard/inventory");
  const isCustomersPage = pathname?.startsWith("/dashboard/customers");
  const isSuppliersPage = pathname?.startsWith("/dashboard/suppliers") || pathname?.startsWith("/dashboard/purchases");

  const contextLabel = isInvoicePage
    ? `Invoice #${currentSaleId}`
    : isBillingPage
      ? "POS Billing"
      : isInventoryPage
        ? "Inventory"
        : isCustomersPage
          ? "Customers"
          : isSuppliersPage
            ? "Suppliers"
            : "Counter Copilot";

  // The header button on touch devices (assistant-trigger.tsx) opens the assistant via this event.
  useEffect(() => {
    const openFromHeader = () => setOpen(true);
    window.addEventListener("rxsync:open-assistant", openFromHeader);
    return () => window.removeEventListener("rxsync:open-assistant", openFromHeader);
  }, []);

  // Global Keyboard Shortcuts: Alt + A or Ctrl + / to toggle; Esc to close
  useEffect(() => {
    function handleGlobalKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && open) {
        e.preventDefault();
        setOpen(false);
        return;
      }

      const target = e.target as HTMLElement | null;
      const isEditableTarget =
        !!target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (isEditableTarget) return;

      const isAltA = e.altKey && (e.key === "a" || e.key === "A" || e.code === "KeyA");
      const isSlash = (e.ctrlKey || e.metaKey) && (e.key === "/" || e.code === "Slash");

      if (isAltA || isSlash) {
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
  }, [open]);

  const [draftHydrated, setDraftHydrated] = useState(false);

  // Restore client-side preferences safely after mount (no SSR hydration mismatch)
  useEffect(() => {
    queueMicrotask(() => {
      try {
        if (localStorage.getItem("rxsync_chat_docked") === "true") {
          setIsDocked(true);
        }
        const saved = localStorage.getItem(draftKey);
        if (saved) setInput(saved);
      } catch {
        // Storage unavailable
      }
      setDraftHydrated(true);
    });
  }, [draftKey]);

  // Stop voice recognition and text-to-speech if widget closes or unmounts
  useEffect(() => {
    if (!open) {
      if (isListening && recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
        setIsListening(false);
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      queueMicrotask(() => {
        setSpeakingMessageId(null);
        if (handsFreeRef.current) {
          setHandsFree(false);
          handsFreeRef.current = false;
        }
      });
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
    if (!draftHydrated) return;
    try {
      if (input) localStorage.setItem(draftKey, input);
      else localStorage.removeItem(draftKey);
    } catch {
      // Draft preservation is convenience
    }
  }, [draftKey, input, draftHydrated]);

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

  // Text-to-Speech (TTS) audio narration for counter pharmacists
  function toggleSpeech(messageId: string, rawText: string) {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;

    if (speakingMessageId === messageId) {
      window.speechSynthesis.cancel();
      setSpeakingMessageId(null);
      return;
    }

    window.speechSynthesis.cancel();

    // Clean markdown formatting symbols before speaking
    const cleaned = rawText
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/[*`#_|>]/g, "")
      .replace(/\n+/g, ". ")
      .trim();

    if (!cleaned) return;

    const utterance = new SpeechSynthesisUtterance(cleaned);
    utterance.lang = locale === "hi" ? "hi-IN" : locale === "mr" ? "mr-IN" : "en-IN";
    utterance.rate = 1.02;

    utterance.onend = () => {
      setSpeakingMessageId(null);
      if (handsFreeRef.current && open) {
        playBeep("chime");
        setTimeout(() => {
          if (handsFreeRef.current && open) {
            startListening(true);
          }
        }, 350);
      }
    };
    utterance.onerror = () => {
      setSpeakingMessageId(null);
      if (handsFreeRef.current && open) {
        setTimeout(() => {
          if (handsFreeRef.current && open) {
            startListening(true);
          }
        }, 350);
      }
    };

    window.speechSynthesis.speak(utterance);
    setSpeakingMessageId(messageId);
  }

  // Quick feedback on assistant messages
  function handleFeedback(messageId: string, type: "up" | "down") {
    setFeedbackState((prev) => ({ ...prev, [messageId]: type }));
    if (type === "up") {
      toast.success(t("feedbackPositive"));
    } else {
      toast.info(t("feedbackNegative"));
    }
  }

  // Voice-to-Text via native Web Speech API (supports en-IN, hi-IN, mr-IN)
  function startListening(autoSubmit = false) {
    if (typeof window === "undefined") return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) return;

    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.lang = locale === "hi" ? "hi-IN" : locale === "mr" ? "mr-IN" : "en-IN";

      recognition.onstart = () => {
        setIsListening(true);
        playBeep("start");
      };

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      recognition.onresult = (event: any) => {
        const transcript = event.results?.[0]?.[0]?.transcript;
        if (transcript) {
          if (autoSubmit || handsFreeRef.current) {
            setInput("");
            void submit(transcript);
          } else {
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
    startListening(false);
  }

  function toggleHandsFree() {
    const next = !handsFree;
    setHandsFree(next);
    handsFreeRef.current = next;
    if (next) {
      toast.success(t("handsFreeActive"));
      if (!isListening) {
        startListening(true);
      }
    } else {
      if (isListening && recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
        setIsListening(false);
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      setSpeakingMessageId(null);
    }
  }

  const toggleSpeechRef = useRef(toggleSpeech);
  useEffect(() => {
    toggleSpeechRef.current = toggleSpeech;
  });

  // Continuous hands-free loop: automatically read out assistant replies
  useEffect(() => {
    const wasBusy = previousStatusRef.current === "streaming" || previousStatusRef.current === "submitted";
    const isNowReady = status === "ready";
    previousStatusRef.current = status;

    if (wasBusy && isNowReady && handsFreeRef.current && open) {
      const lastMsg = messages[messages.length - 1];
      if (lastMsg && lastMsg.role === "assistant" && !speakingMessageId) {
        const textToSpeak = messageText(lastMsg);
        const timer = setTimeout(() => {
          toggleSpeechRef.current(lastMsg.id, textToSpeak);
        }, 120);
        return () => clearTimeout(timer);
      }
    }
  }, [status, messages, open, speakingMessageId]);

  // Hands-free: read each new locally built answer aloud (tool cards have no text, so say a short line).
  const lastSpokenIdRef = useRef<string | null>(null);
  useEffect(() => {
    const last = messages[messages.length - 1];
    if (!last || last.role !== "assistant" || !last.id.startsWith("local-")) return;
    if (lastSpokenIdRef.current === last.id) return;
    lastSpokenIdRef.current = last.id;
    if (!handsFreeRef.current || !open) return;
    const text = messageText(last) || "Here are the results.";
    const timer = setTimeout(() => toggleSpeechRef.current(last.id, text), 120);
    return () => clearTimeout(timer);
  }, [messages, open]);

  async function handleQuickSearch(
    toolType: "tool-searchMedicineStock" | "tool-searchCustomerBalance",
    label: string,
    inputObj: Record<string, unknown>,
    action: () => Promise<Record<string, unknown>>,
  ): Promise<boolean> {
    setQuickActionLoading(toolType);
    try {
      const output = await action();
      if (typeof output.error === "string") {
        // A failed lookup must not read as "no match".
        pushLocalExchange(label, output.error);
        return true;
      }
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
          // Spelling-tolerant hits say so ("No exact match for "dollo". Closest:").
          ...(output.fuzzy === true && typeof output.note === "string" ? [{ type: "text" as const, text: output.note }] : []),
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
      return false;
    } finally {
      setQuickActionLoading(null);
    }
  }

  // A lookup whose answer is formatted text (lib/chat-answers.ts) rather than a tool card.
  async function handleTextLookup(
    label: string,
    loadingKey: string,
    lookup: () => Promise<{ text: string; meta?: AnswerMeta }>,
  ) {
    setQuickActionLoading(loadingKey);
    try {
      const { text, meta } = await lookup();
      pushLocalExchange(label, text, meta);
    } catch {
      pushLocalExchange(label, t("quickActionError"));
    } finally {
      setQuickActionLoading(null);
    }
  }

  async function handleQuickSnapshot(
    toolType:
      | "tool-getLowStockItems"
      | "tool-getExpiringBatches"
      | "tool-getTodaySalesSummary"
      | "tool-getSupplierPayables"
      | "tool-getTopSellingMedicines"
      | "tool-searchCustomerBalance",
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
      const isEmptyList =
        (Array.isArray(output.items) && output.items.length === 0) ||
        (Array.isArray(output.batches) && output.batches.length === 0) ||
        (Array.isArray(output.suppliers) && output.suppliers.length === 0) ||
        (Array.isArray(output.medicines) && output.medicines.length === 0) ||
        (Array.isArray(output.customers) && output.customers.length === 0);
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

  async function handleQuickInvoice(specificSaleId?: number | string) {
    const targetId = specificSaleId ?? currentSaleId ?? undefined;
    setQuickActionLoading("tool-getInvoiceDetails");
    const stamp = Date.now();
    const label = targetId ? `Invoice #${targetId}` : t("suggestionExplainInvoice");
    const userMessage: ChatUIMessage = {
      id: `local-${stamp}-u`,
      role: "user",
      parts: [{ type: "text", text: label }],
    };
    try {
      const output = await getQuickInvoiceDetails(targetId);
      if ("error" in output && output.error) {
        const errorMsg: ChatUIMessage = {
          id: `local-${stamp}-a`,
          role: "assistant",
          parts: [{ type: "text", text: String(output.error) }],
        };
        setMessages((prev) => [...prev, userMessage, errorMsg]);
      } else {
        const resultMsg: ChatUIMessage = {
          id: `local-${stamp}-a`,
          role: "assistant",
          parts: [
            {
              type: "tool-getInvoiceDetails",
              toolCallId: `local-${stamp}`,
              state: "output-available",
              input: targetId ? { saleId: typeof targetId === "number" ? targetId : undefined } : {},
              output,
            } as ChatUIMessage["parts"][number],
          ],
        };
        setMessages((prev) => [...prev, userMessage, resultMsg]);
      }
      scrollToBottom();
    } catch {
      const errorMsg: ChatUIMessage = {
        id: `local-${stamp}-a`,
        role: "assistant",
        parts: [{ type: "text", text: t("quickActionError") }],
      };
      setMessages((prev) => [...prev, userMessage, errorMsg]);
      scrollToBottom();
    } finally {
      setQuickActionLoading(null);
    }
  }

  function pushLocalExchange(userText: string, reply: string, meta?: AnswerMeta) {
    const stamp = Date.now();
    if (meta) setAnswerMeta((prev) => ({ ...prev, [`local-${stamp}-a`]: meta }));
    setMessages((prev) => [
      ...prev,
      { id: `local-${stamp}-u`, role: "user", parts: [{ type: "text", text: userText }] },
      { id: `local-${stamp}-a`, role: "assistant", parts: [{ type: "text", text: reply }] },
    ]);
    scrollToBottom();
  }

  /** Counts a message nothing could answer, for /admin/chat-misses. Never blocks or fails the reply. */
  function noteMiss(rawText: string) {
    recordChatMiss(rawText).catch(() => {});
  }

  // Buttons under the latest answer: from what was found (kept in answerMeta / the tool card), or, for history
  // loaded after a reload, re-derived from the question that was asked.
  function followUpsForMessage(index: number): FollowUp[] {
    const message = messages[index];
    if (!message || message.role !== "assistant") return [];
    const meta = answerMeta[message.id];
    if (meta) return followUpsFor(meta.topic, meta.output, meta.period);

    const previous = messages[index - 1];
    const question = previous?.role === "user" ? messageText(previous) : "";
    const intent = question ? parseOfflineIntent(question) : null;
    const toolPart = message.parts.find(isToolPart);
    if (toolPart) {
      const output = toolPart.state === "output-available" ? (toolPart.output as Record<string, unknown>) : undefined;
      const topic =
        toolPart.type === "tool-searchCustomerBalance" && intent?.kind === "customerDues"
          ? "customerDues"
          : (TOOL_TOPICS[toolPart.type] ?? "other");
      return followUpsFor(topic, output);
    }
    if (!intent) return [];
    switch (intent.kind) {
      case "greeting":
      case "thanks":
        return followUpsFor("greeting");
      case "help":
        return followUpsFor("help");
      case "salesPeriod":
        return followUpsFor("salesPeriod", undefined, intent.period);
      case "paymentSplit":
        return followUpsFor("paymentSplit");
      case "navigate":
        return [];
      default:
        return followUpsFor("other");
    }
  }

  // Every message is answered here: keyword intents (lib/chat-offline.ts) mapped onto the
  // read-only server actions in chat-quick-data.ts. No AI model or API key is involved.
  async function answerOffline(rawText: string): Promise<void> {
    const intent = parseOfflineIntent(rawText);
    switch (intent.kind) {
      case "greeting":
        pushLocalExchange(rawText, greetingText(getISTHour()));
        return;
      case "thanks":
        pushLocalExchange(rawText, THANKS_TEXT);
        return;
      case "help":
        // A how-to about something there's no guide for yet: worth counting as a miss.
        if (intent.miss) noteMiss(rawText);
        pushLocalExchange(rawText, OFFLINE_HELP_TEXT);
        return;
      case "salesPeriod": {
        const period = intent.period;
        await handleTextLookup(rawText, "tool-getTodaySalesSummary", async () => {
          const result = await getQuickSalesForPeriod(period);
          return {
            text: "error" in result ? result.error : formatPeriodSales(result, salesPeriodRange(period)),
            meta: { topic: "salesPeriod", period },
          };
        });
        return;
      }
      case "paymentSplit":
        await handleTextLookup(rawText, "tool-getTodaySalesSummary", async () => {
          const result = await getQuickPaymentSplitToday();
          return { text: "error" in result ? result.error : formatPaymentSplit(result), meta: { topic: "paymentSplit" } };
        });
        return;
      case "medicineBatches": {
        const q = intent.query;
        await handleTextLookup(rawText, "tool-searchMedicineStock", async () => {
          const result = await getQuickMedicineBatches(q);
          if ("error" in result) return { text: result.error };
          return {
            text: formatMedicineBatches(result, q),
            meta: { topic: "medicineBatches", output: { medicines: result.medicines } },
          };
        });
        return;
      }
      case "customerBills": {
        const q = intent.query;
        await handleTextLookup(rawText, "tool-searchCustomerBalance", async () => {
          const result = await getQuickCustomerBills(q);
          if ("error" in result) return { text: result.error };
          return {
            text: formatCustomerBills(result, q),
            meta: { topic: "customerBills", output: { customers: result.customers } },
          };
        });
        return;
      }
      case "pageInfo":
        pushLocalExchange(rawText, pageInfoText(pathname));
        return;
      case "howTo":
        pushLocalExchange(rawText, howToText(intent.topic));
        return;
      case "navigate":
        pushLocalExchange(rawText, navigateText(intent.target));
        router.push(intent.target.href);
        return;
      case "lowStock":
        await handleQuickSnapshot("tool-getLowStockItems", rawText, getQuickLowStock);
        return;
      case "expiring":
        await handleQuickSnapshot("tool-getExpiringBatches", rawText, getQuickExpiringBatches);
        return;
      case "todaySales":
        await handleQuickSnapshot("tool-getTodaySalesSummary", rawText, getQuickTodaySales);
        return;
      case "topSelling":
        await handleQuickSnapshot("tool-getTopSellingMedicines", rawText, () => getQuickTopSellingMedicines(5));
        return;
      case "supplierPayables":
        await handleQuickSnapshot("tool-getSupplierPayables", rawText, () => getQuickSupplierPayables(intent.query));
        return;
      case "customerDues":
        await handleQuickSnapshot("tool-searchCustomerBalance", rawText, getQuickCustomerDues);
        return;
      case "invoice":
        await handleQuickInvoice(intent.id);
        return;
      case "medicineStock": {
        const q = intent.query;
        if (await handleQuickSearch("tool-searchMedicineStock", rawText, { query: q }, () => getQuickMedicineStock(q))) return;
        pushLocalExchange(rawText, `No medicine matching **"${cell(q)}"**. Check the spelling, or search in [Inventory](/dashboard/inventory).`);
        return;
      }
      case "customerBalance": {
        const q = intent.query;
        if (await handleQuickSearch("tool-searchCustomerBalance", rawText, { query: q }, () => getQuickCustomerBalance(q))) return;
        // "how much do we owe cipla" reads like udhaar but names a supplier.
        const supplierHit = await getQuickSupplierPayables(q).catch(() => null);
        if (supplierHit && Array.isArray(supplierHit.suppliers) && supplierHit.suppliers.length > 0) {
          await handleQuickSnapshot("tool-getSupplierPayables", rawText, async () => supplierHit);
          return;
        }
        pushLocalExchange(
          rawText,
          `No customer matching **"${cell(q)}"**. Check the spelling, or search in [Customers](/dashboard/customers). Type **/udhaar** for everyone who owes.`,
        );
        return;
      }
      case "unknown": {
        // A bare word is usually a medicine or customer name: try both before giving up.
        const q = intent.query;
        if (q.split(" ").length <= 4) {
          if (await handleQuickSearch("tool-searchMedicineStock", rawText, { query: q }, () => getQuickMedicineStock(q))) return;
          if (await handleQuickSearch("tool-searchCustomerBalance", rawText, { query: q }, () => getQuickCustomerBalance(q))) return;
        }
        noteMiss(rawText);
        pushLocalExchange(rawText, unknownText(rawText.trim()));
        return;
      }
    }
  }

  async function submit(text: string) {
    if (!text.trim() || isBusy || quickActionLoading) return;

    setShowSlashMenu(false);

    if (isListening && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      setIsListening(false);
    }

    setInput("");
    resetInputHeight();
    await answerOffline(text);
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
    const val = e.target.value;
    setInput(val);
    setShowSlashMenu(val.startsWith("/") && val.length < 15);

    const el = e.target;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }

  function handleSelectSlash(item: (typeof SLASH_COMMANDS)[number]) {
    setShowSlashMenu(false);
    if (
      item.cmd === "/today" ||
      item.cmd === "/expiring" ||
      item.cmd === "/top" ||
      item.cmd === "/supplier" ||
      item.cmd === "/help" ||
      (item.cmd === "/invoice" && currentSaleId)
    ) {
      void submit(item.cmd);
      return;
    }
    setInput(`${item.cmd} `);
    setTimeout(() => {
      inputRef.current?.focus();
      resetInputHeight();
    }, 20);
  }

  function handleNewConversation() {
    stop();
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingMessageId(null);
    setMessages([]);
    setAnswerMeta({});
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
      // Clipboard unavailable
    }
  }

  async function handleQuickAction(quickAction: (typeof QUICK_ACTIONS)[number]) {
    await handleQuickSnapshot(quickAction.toolType, t(quickAction.labelKey), quickAction.action);
  }

  // While the panel is open and docked, the page reserves its width (see globals.css) instead of being covered.
  useEffect(() => {
    const on = open && isDocked;
    document.body.classList.toggle("rx-chat-docked", on);
    return () => document.body.classList.remove("rx-chat-docked");
  }, [open, isDocked]);

  const filteredSlashCommands = SLASH_COMMANDS.filter((cmd) =>
    cmd.cmd.toLowerCase().startsWith(input.trim().toLowerCase()),
  );

  return (
    <div
      className={cn(
        open && isDocked
          ? "fixed inset-y-0 right-0 z-50 pointer-events-none"
          : cn(
              "fixed right-4 flex flex-col-reverse items-end gap-3 sm:right-6 sm:bottom-[calc(1.5rem+env(safe-area-inset-bottom))]",
              open ? "z-50" : "z-40",
              pathname?.startsWith("/dashboard/billing") || /^\/dashboard\/sales\/\d+\/edit/.test(pathname ?? "")
                ? "bottom-[calc(9.5rem+env(safe-area-inset-bottom))]"
                : "bottom-[calc(6rem+env(safe-area-inset-bottom))]",
            ),
      )}
    >
      {/* Floating launcher trigger with micro-interactions and beacon glow (hidden when docked & open) */}
      {/* Hidden on touch devices (phones, tablets, iPads): it covered buttons and lists there. The
          header button (assistant-trigger.tsx) opens the assistant instead; desktop is unchanged. */}
      {!(open && isDocked) && (
        <div suppressHydrationWarning className="flex items-center select-none max-md:hidden [@media(pointer:coarse)]:hidden">
          <div className="relative">
            <Button
              type="button"
              size="icon-lg"
              onClick={() => setOpen((v) => !v)}
              aria-label={open ? t("closeLabel") : t("openLabel")}
              title={`${open ? t("closeLabel") : t("openLabel")} (${t("shortcutHint")})`}
              className={cn(
                "size-13 rounded-full shadow-lg transition-all duration-300 ease-out hover:scale-108 active:scale-95",
                !open && "chat-beacon",
              )}
            >
              <span className="relative flex size-6 items-center justify-center">
                <MessageCircle
                  className={cn(
                    "size-5.5 transition-all duration-300 ease-out absolute",
                    open ? "rotate-90 scale-0 opacity-0" : "rotate-0 scale-100 opacity-100"
                  )}
                />
                <X
                  className={cn(
                    "size-5.5 transition-all duration-300 ease-out absolute",
                    open ? "rotate-0 scale-100 opacity-100" : "-rotate-90 scale-0 opacity-0"
                  )}
                />
              </span>
            </Button>
            {!open && isBusy && (
              <span className="pointer-events-none absolute -right-0.5 -top-0.5 flex size-3.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-destructive opacity-75" />
                <span className="relative inline-flex size-3.5 rounded-full border-2 border-card bg-destructive" />
              </span>
            )}
          </div>
        </div>
      )}

      <div aria-live="polite" className="sr-only">
        {announcement}
      </div>

      {open && (
        <div
          className={cn(
            "flex flex-col overflow-hidden bg-card/95 shadow-2xl backdrop-blur-xl transition-all duration-300 ease-in-out border-border pointer-events-auto",
            isDocked
              ? "fixed top-0 right-0 h-[100dvh] w-full sm:w-[27.5rem] lg:w-[28.75rem] z-50 rounded-none border-l border-t-0 border-r-0 border-b-0 animate-in slide-in-from-right duration-300"
              : cn(
                  "rounded-3xl border shadow-2xl origin-bottom-right animate-in fade-in zoom-in-95 slide-in-from-bottom-3 duration-250",
                  isExpanded
                    ? "h-[min(85dvh,760px)] max-h-[calc(100dvh-5rem)] w-[calc(100vw-2rem)] sm:w-[33.75rem] lg:w-[40rem]"
                    : "h-[min(70dvh,600px)] max-h-[calc(100dvh-8rem)] w-[calc(100vw-2rem)] sm:w-[23.75rem] lg:w-[26.25rem]",
                ),
          )}
        >
          {/* Header */}
          <div className="flex items-center gap-2.5 border-b border-border bg-secondary/60 px-4 py-3 shrink-0">
            <div className="relative flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xs">
              <Bot className="size-4" />
              <span className="absolute bottom-0 right-0 size-2 rounded-full border border-card bg-emerald-500 animate-pulse" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <p className="font-heading text-sm font-semibold text-foreground truncate">{t("title")}</p>
                <Badge variant="outline" className="hidden sm:inline-flex text-[0.625rem] text-muted-foreground px-1 py-0 font-normal">
                  {t("shortcutHint")}
                </Badge>
              </div>
              <div className="flex items-center gap-1.5 text-[0.6875rem] text-muted-foreground truncate">
                <span className="size-1.5 rounded-full bg-emerald-500 inline-block shrink-0" />
                <span className="truncate">{contextLabel}</span>
                {speakingMessageId && (
                  <span className="flex items-end gap-0.5 h-2.5 px-1 text-primary shrink-0 animate-in fade-in" title="Voice readout active">
                    <span className="w-0.5 h-1.5 bg-primary rounded-full waveform-bar-1" />
                    <span className="w-0.5 h-2.5 bg-primary rounded-full waveform-bar-2" />
                    <span className="w-0.5 h-1 bg-primary rounded-full waveform-bar-3" />
                    <span className="w-0.5 h-2 bg-primary rounded-full waveform-bar-4" />
                  </span>
                )}
                {isListening && (
                  <span className="flex items-end gap-0.5 h-2.5 px-1 text-destructive shrink-0 animate-in fade-in" title={t("voiceListening")}>
                    <span className="w-0.5 h-1.5 bg-destructive rounded-full waveform-bar-1" />
                    <span className="w-0.5 h-2.5 bg-destructive rounded-full waveform-bar-2" />
                    <span className="w-0.5 h-1 bg-destructive rounded-full waveform-bar-3" />
                    <span className="w-0.5 h-2 bg-destructive rounded-full waveform-bar-4" />
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                onClick={() => {
                  setIsDocked((prev) => {
                    const next = !prev;
                    try {
                      localStorage.setItem("rxsync_chat_docked", String(next));
                    } catch {}
                    return next;
                  });
                }}
                aria-label={isDocked ? t("undockWidget") : t("dockWidget")}
                title={isDocked ? t("undockWidget") : t("dockWidget")}
                className="hidden sm:inline-flex"
              >
                {isDocked ? <PanelRightClose className="size-3.5" /> : <PanelRightOpen className="size-3.5" />}
              </Button>
              {!isDocked && (
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  onClick={() => setIsExpanded((v) => !v)}
                  aria-label={isExpanded ? t("collapseWidget") : t("expandWidget")}
                  title={isExpanded ? t("collapseWidget") : t("expandWidget")}
                  className="hidden sm:inline-flex"
                >
                  {isExpanded ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
                </Button>
              )}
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
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                onClick={() => setOpen(false)}
                aria-label={t("closeLabel")}
                title={t("closeLabel")}
              >
                <X className="size-4" />
              </Button>
            </div>
          </div>

          {/* Context pill banner if on a specific screen */}
          {isInvoicePage && (
            <div className="flex items-center justify-between border-b border-border/60 bg-primary/5 px-3.5 py-1.5 text-xs text-foreground">
              <span className="flex items-center gap-1.5 truncate text-[0.6875rem] font-medium text-muted-foreground">
                <FileText className="size-3.5 text-primary shrink-0" />
                Viewing Invoice #{currentSaleId}
              </span>
              <button
                type="button"
                onClick={() => void handleQuickInvoice(currentSaleId)}
                className="shrink-0 font-semibold text-primary hover:underline text-[0.6875rem]"
              >
                {t("suggestionExplainInvoice")}
              </button>
            </div>
          )}

          {/* Messages Area */}
          <div className="relative flex-1 min-h-0">
            <div ref={scrollRef} onScroll={handleScroll} className="flex h-full flex-col gap-3 overflow-y-auto px-4 py-4">
              {messages.length === 0 && isResting && (
                <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
                  <Moon className="size-6 text-muted-foreground" />
                  <p className="text-sm text-muted-foreground max-w-[16.25rem]">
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
                <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center my-auto">
                  <div className="flex size-11 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <Sparkles className="size-5" />
                  </div>
                  <div>
                    <p className="font-heading text-sm font-semibold text-foreground">{t("title")}</p>
                    <p className="text-xs text-muted-foreground max-w-[16.25rem] mt-0.5">{t("greeting")}</p>
                  </div>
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

                  {/* Context-aware suggestion chips */}
                  <div className="flex flex-wrap justify-center gap-1.5 px-2 max-w-[21.25rem]">
                    {isInvoicePage && (
                      <button
                        type="button"
                        onClick={() => void handleQuickInvoice(currentSaleId)}
                        className="rounded-full border border-primary/40 bg-primary/10 px-3 py-1.5 text-xs font-medium text-primary transition-colors hover:bg-primary/20 flex items-center gap-1"
                      >
                        <FileText className="size-3" />
                        {t("suggestionExplainInvoice")}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={!!quickActionLoading}
                      onClick={() => void handleQuickAction(QUICK_ACTIONS[0])}
                      className="rounded-full border border-border bg-secondary/60 px-3 py-1.5 text-xs text-foreground transition-colors hover:bg-secondary disabled:opacity-60 flex items-center gap-1"
                    >
                      {quickActionLoading === QUICK_ACTIONS[0].toolType ? (
                        <Loader2 className="size-3 animate-spin text-primary" />
                      ) : (
                        <Zap className="size-3 text-warning" />
                      )}
                      {t("suggestionLowStock")}
                    </button>
                    <button
                      type="button"
                      disabled={!!quickActionLoading}
                      onClick={() => void handleQuickAction(QUICK_ACTIONS[1])}
                      className="rounded-full border border-border bg-secondary/60 px-3 py-1.5 text-xs text-foreground transition-colors hover:bg-secondary disabled:opacity-60 flex items-center gap-1"
                    >
                      {quickActionLoading === QUICK_ACTIONS[1].toolType ? (
                        <Loader2 className="size-3 animate-spin text-primary" />
                      ) : (
                        <Sparkles className="size-3 text-primary" />
                      )}
                      {t("suggestionTodaySales")}
                    </button>
                    <button
                      type="button"
                      disabled={!!quickActionLoading}
                      onClick={() => void handleQuickAction(QUICK_ACTIONS[2])}
                      className="rounded-full border border-border bg-secondary/60 px-3 py-1.5 text-xs text-foreground transition-colors hover:bg-secondary disabled:opacity-60 flex items-center gap-1"
                    >
                      {quickActionLoading === QUICK_ACTIONS[2].toolType ? (
                        <Loader2 className="size-3 animate-spin text-primary" />
                      ) : (
                        <Zap className="size-3 text-destructive" />
                      )}
                      {t("suggestionExpiring")}
                    </button>
                    <button
                      type="button"
                      onClick={() => void submit("/help")}
                      className="rounded-full border border-border bg-secondary/40 px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-secondary flex items-center gap-1"
                    >
                      <HelpCircle className="size-3" />
                      {t("slashHelp")}
                    </button>
                  </div>
                </div>
              )}

              {/* Messages list */}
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
                          "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full shadow-2xs",
                          isLocalMessage ? "bg-muted text-muted-foreground" : "bg-primary text-primary-foreground",
                        )}
                      >
                        {isLocalMessage ? <Zap className="size-3.5" /> : <Bot className="size-3.5" />}
                      </div>
                    )}
                    <div className={cn("flex min-w-0 max-w-[88%] flex-col gap-1", message.role === "user" && "items-end")}>
                      <div
                        className={cn(
                          "min-w-0 whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed flex flex-col gap-2 shadow-xs",
                          message.role === "user"
                            ? "bg-primary text-primary-foreground rounded-br-xs"
                            : "bg-secondary/70 border border-border/60 text-foreground rounded-bl-xs",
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

                      {/* Assistant actions: Copy, Listen (TTS), Feedback */}
                      {message.role === "assistant" && hasText && !isStreamingLastAssistant && (
                        <div className="flex items-center gap-2 px-1 pt-0.5 text-xs text-muted-foreground">
                          <button
                            type="button"
                            onClick={() => void handleCopy(message)}
                            aria-label={t("copyMessage")}
                            title={t("copyMessage")}
                            className="flex items-center gap-1 transition-colors hover:text-foreground"
                          >
                            {copiedMessageId === message.id ? (
                              <>
                                <Check className="size-3 text-emerald-600" /> <span className="text-[0.625rem]">{t("copied")}</span>
                              </>
                            ) : (
                              <Copy className="size-3" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleSpeech(message.id, messageText(message))}
                            aria-label={speakingMessageId === message.id ? t("stopSpeaking") : t("speakResponse")}
                            title={speakingMessageId === message.id ? t("stopSpeaking") : t("speakResponse")}
                            className={cn(
                              "flex items-center gap-1 transition-colors hover:text-foreground",
                              speakingMessageId === message.id && "text-primary animate-pulse font-medium",
                            )}
                          >
                            {speakingMessageId === message.id ? <VolumeX className="size-3" /> : <Volume2 className="size-3" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleFeedback(message.id, "up")}
                            aria-label={t("thumbsUp")}
                            title={t("thumbsUp")}
                            className={cn(
                              "transition-colors hover:text-foreground",
                              feedbackState[message.id] === "up" && "text-primary",
                            )}
                          >
                            <ThumbsUp className="size-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleFeedback(message.id, "down")}
                            aria-label={t("thumbsDown")}
                            title={t("thumbsDown")}
                            className={cn(
                              "transition-colors hover:text-foreground",
                              feedbackState[message.id] === "down" && "text-destructive",
                            )}
                          >
                            <ThumbsDown className="size-3" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}

              {!quickActionLoading &&
                !isBusy &&
                messages.length > 0 &&
                (() => {
                  const followUps = followUpsForMessage(messages.length - 1);
                  if (!followUps.length) return null;
                  return (
                    <div className="flex flex-wrap gap-1.5 pl-1 animate-in fade-in duration-200" aria-label={t("followUpsLabel")}>
                      {followUps.map((f) => (
                        <button
                          key={`${f.label}-${f.say ?? f.href}`}
                          type="button"
                          onClick={() => {
                            if (f.href) router.push(f.href);
                            else if (f.say) void submit(f.say);
                          }}
                          className="flex items-center gap-1 rounded-full border border-primary/30 bg-primary/5 px-3 py-1.5 text-xs font-medium text-primary transition-colors hover:bg-primary/10"
                        >
                          {f.label}
                          {f.href && <ArrowUpRight className="size-3" aria-hidden />}
                        </button>
                      ))}
                    </div>
                  );
                })()}

              {(status === "submitted" || pendingToolStatusKey || quickActionLoading) && (
                <div className="flex justify-start animate-in fade-in slide-in-from-bottom-1 duration-200">
                  <div className="flex items-center gap-2 rounded-2xl rounded-bl-xs border border-border/60 bg-secondary/70 px-3.5 py-2 text-sm text-muted-foreground shadow-xs">
                    <Loader2 className="size-3.5 animate-spin text-primary" />
                    <span>
                      {pendingToolStatusKey
                        ? t(pendingToolStatusKey)
                        : quickActionLoading && TOOL_STATUS_KEYS[quickActionLoading]
                          ? t(TOOL_STATUS_KEYS[quickActionLoading])
                          : t("thinking")}
                    </span>
                  </div>
                </div>
              )}

              {isResting && messages.length > 0 && (
                <div className="flex items-start gap-2 rounded-2xl rounded-bl-xs border border-border bg-secondary/50 px-3.5 py-2.5 text-sm">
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
                <div className="flex items-start gap-2 rounded-2xl rounded-bl-xs border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-sm">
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



          {/* Input Form with Slash Command popover */}
          <div className="relative border-t border-border p-3 shrink-0 bg-card">
            {showSlashMenu && filteredSlashCommands.length > 0 && (
              <div className="absolute bottom-[calc(100%+0.5rem)] left-3 right-3 rounded-2xl border border-border bg-popover/95 p-1.5 shadow-xl backdrop-blur-md z-30 animate-in fade-in slide-in-from-bottom-2 duration-150">
                <div className="flex items-center justify-between px-2.5 py-1 text-[0.6875rem] font-semibold text-muted-foreground border-b border-border/50">
                  <span className="flex items-center gap-1.5">
                    <Sparkles className="size-3 text-primary" />
                    {t("slashCommandsTitle")}
                  </span>
                  <span className="text-[0.625rem] text-muted-foreground/80">Esc to dismiss</span>
                </div>
                <div className="flex flex-col gap-0.5 p-1 max-h-48 overflow-y-auto">
                  {filteredSlashCommands.map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.cmd}
                        type="button"
                        onClick={() => handleSelectSlash(item)}
                        className="flex items-center justify-between rounded-xl px-2.5 py-1.5 text-xs text-foreground transition-colors hover:bg-secondary text-left group"
                      >
                        <div className="flex items-center gap-2">
                          <Icon className="size-3.5 text-primary shrink-0" />
                          <span className="font-mono font-medium text-foreground">{item.cmd}</span>
                          <span className="text-muted-foreground text-[0.6875rem] truncate">{t(item.labelKey)}</span>
                        </div>
                        <span className="text-[0.625rem] text-muted-foreground/70 opacity-0 group-hover:opacity-100 transition-opacity">
                          ↵ Select
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {handsFree && (
              <div className="flex items-center justify-between bg-primary/10 border border-primary/25 rounded-xl px-2.5 py-1 mb-2 text-[0.6875rem] text-primary animate-in fade-in slide-in-from-bottom-1">
                <span className="flex items-center gap-1.5 font-medium">
                  <Headphones className="size-3.5 animate-pulse text-primary shrink-0" />
                  <span>{t("handsFreeActive")}</span>
                </span>
                <button
                  type="button"
                  onClick={toggleHandsFree}
                  className="text-[0.625rem] text-muted-foreground hover:text-foreground font-semibold px-1 py-0.5 hover:underline shrink-0"
                >
                  Turn off
                </button>
              </div>
            )}

            <form onSubmit={handleSubmit} className="flex items-end gap-1.5">
              <Textarea
                ref={inputRef}
                value={input}
                onChange={handleInputChange}
                onKeyDown={handleKeyDown}
                placeholder={isResting ? t("restingInputPlaceholder") : t("placeholder")}
                disabled={isBusy}
                rows={1}
                className="max-h-32 min-h-10 flex-1 resize-none rounded-2xl py-2.5 leading-relaxed bg-background/60"
              />
              {speechSupported && (
                <>
                  <Button
                    type="button"
                    size="icon"
                    variant={handsFree ? "default" : "ghost"}
                    onClick={toggleHandsFree}
                    disabled={isBusy}
                    aria-label={handsFree ? t("handsFreeActive") : t("handsFreeMode")}
                    title={handsFree ? t("handsFreeActive") : t("handsFreeMode")}
                    className={cn(
                      "rounded-full shrink-0 transition-all",
                      handsFree && "bg-primary text-primary-foreground shadow-xs animate-pulse",
                    )}
                  >
                    <Headphones className="size-4" />
                  </Button>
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
                </>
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
        </div>
      )}

      <FeedbackDialog storeId={storeId} open={feedbackDialogOpen} onOpenChange={setFeedbackDialogOpen} />
    </div>
  );
}
