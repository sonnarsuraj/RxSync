"use client";

import { useEffect, useRef, useState } from "react";
import { useChat } from "@ai-sdk/react";
import { useTranslations } from "next-intl";
import { MessageCircle, X, Send, Square, Bot, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { ChatUIMessage } from "@/app/api/chat/route";

export function ChatWidget({ initialMessages }: { initialMessages: ChatUIMessage[] }) {
  const t = useTranslations("Chat");
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const { messages, sendMessage, status, error, regenerate, stop } = useChat({
    messages: initialMessages,
  });

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, status]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  const isBusy = status === "submitted" || status === "streaming";

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!input.trim() || isBusy) return;
    sendMessage({ text: input });
    setInput("");
  }

  return (
    <div className="fixed right-4 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-40 flex flex-col-reverse items-end gap-3 sm:right-6 sm:bottom-[calc(1.5rem+env(safe-area-inset-bottom))]">
      <Button
        type="button"
        size="icon-lg"
        onClick={() => setOpen((v) => !v)}
        aria-label={open ? t("closeLabel") : t("openLabel")}
        className="size-13 rounded-full shadow-lg"
      >
        {open ? <X className="size-5" /> : <MessageCircle className="size-5" />}
      </Button>

      {open && (
        <div className="flex h-[min(70dvh,600px)] max-h-[calc(100dvh-8rem)] w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-3xl border border-border bg-card shadow-xl sm:w-[380px]">
          <div className="flex items-center gap-2.5 border-b border-border bg-secondary/50 px-4 py-3">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
              <Bot className="size-4" />
            </div>
            <div className="min-w-0">
              <p className="font-heading text-sm font-semibold text-foreground">{t("title")}</p>
            </div>
          </div>

          <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-4 flex flex-col gap-3">
            {messages.length === 0 && (
              <div className="flex flex-1 items-center justify-center text-center">
                <p className="text-sm text-muted-foreground max-w-[240px]">{t("greeting")}</p>
              </div>
            )}

            {messages.map((message) => (
              <div
                key={message.id}
                className={cn(
                  "flex",
                  message.role === "user" ? "justify-end" : "justify-start",
                )}
              >
                <div
                  className={cn(
                    "max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2 text-sm leading-relaxed flex flex-col gap-2",
                    message.role === "user"
                      ? "bg-primary text-primary-foreground rounded-br-sm"
                      : "bg-secondary text-foreground rounded-bl-sm",
                  )}
                >
                  {/* A single assistant message can carry multiple text parts — one before
                      a tool call, another after using the tool's result — so each needs
                      its own block, not concatenation, or they run together with no gap. */}
                  {message.parts.map((part, i) =>
                    part.type === "text" ? <p key={i}>{part.text}</p> : null,
                  )}
                </div>
              </div>
            ))}

            {status === "submitted" && (
              <div className="flex justify-start">
                <div className="flex items-center gap-1.5 rounded-2xl rounded-bl-sm bg-secondary px-3.5 py-2 text-sm text-muted-foreground">
                  <Loader2 className="size-3.5 animate-spin" />
                  {t("thinking")}
                </div>
              </div>
            )}

            {error && (
              <div className="flex flex-col items-start gap-1.5">
                <p className="text-xs text-destructive">{t("errorMessage")}</p>
                <Button type="button" variant="outline" size="sm" onClick={() => regenerate()}>
                  {t("retry")}
                </Button>
              </div>
            )}
          </div>

          <form onSubmit={handleSubmit} className="flex items-center gap-2 border-t border-border p-3">
            <Input
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={t("placeholder")}
              disabled={isBusy}
              className="h-10 rounded-full"
            />
            {isBusy ? (
              <Button type="button" size="icon" variant="outline" className="rounded-full" onClick={() => stop()}>
                <Square className="size-3.5" />
              </Button>
            ) : (
              <Button type="submit" size="icon" className="rounded-full" disabled={!input.trim()}>
                <Send className="size-4" />
              </Button>
            )}
          </form>
        </div>
      )}
    </div>
  );
}
