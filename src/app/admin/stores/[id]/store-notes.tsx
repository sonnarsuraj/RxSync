"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { addStoreNote, deleteStoreNote } from "@/lib/actions/admin-store-notes";

export type StoreNote = { id: number; body: string; created_at: string; author: string | null };

export function StoreNotes({ storeId, notes }: { storeId: number; notes: StoreNote[] }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [pending, start] = useTransition();

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        <Textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="e.g. Prefers Marathi. Called 1 Oct about udhaar; will pay on Friday."
          rows={2}
          maxLength={2000}
        />
        <Button
          size="sm"
          className="self-end"
          disabled={pending || !body.trim()}
          onClick={() =>
            start(async () => {
              const r = await addStoreNote({ storeId, body });
              if (r.error) toast.error(r.error);
              else {
                setBody("");
                router.refresh();
              }
            })
          }
        >
          Add note
        </Button>
      </div>
      {notes.length === 0 ? (
        <p className="text-xs text-muted-foreground">No notes yet. Only RxSync admins can see these.</p>
      ) : (
        <ul className="flex flex-col">
          {notes.map((n) => (
            <li key={n.id} className="group flex items-start justify-between gap-2 border-t border-dashed border-border py-2.5 first:border-t-0">
              <div className="min-w-0">
                <p className="whitespace-pre-wrap text-sm">{n.body}</p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {new Date(n.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" })}
                  {n.author ? ` · ${n.author}` : ""}
                </p>
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 shrink-0 text-muted-foreground opacity-0 transition-opacity hover:text-destructive group-hover:opacity-100"
                title="Delete note"
                disabled={pending}
                onClick={() => {
                  if (!window.confirm("Delete this note?")) return;
                  start(async () => {
                    const r = await deleteStoreNote(n.id, storeId);
                    if (r.error) toast.error(r.error);
                    router.refresh();
                  });
                }}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
