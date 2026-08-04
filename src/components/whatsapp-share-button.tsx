"use client";

import { useState } from "react";
import { MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogTrigger,
} from "@/components/ui/dialog";
import { buildWhatsAppShareUrl, isPlausiblePhone } from "@/lib/whatsapp";
import { cn } from "@/lib/utils";

const WHATSAPP_BUTTON_CLASS = "text-[#25D366] hover:text-[#128C7E] hover:bg-[#25D366]/10 border-[#25D366]/30";

export function WhatsAppShareButton({
  message,
  defaultPhone,
  label = "Share",
  size = "sm",
  variant = "outline",
  className,
}: {
  message: string;
  defaultPhone?: string | null;
  label?: string;
  size?: "sm" | "default" | "icon" | "icon-sm";
  variant?: "outline" | "ghost" | "secondary";
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState(defaultPhone ?? "");
  const [text, setText] = useState(message);

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) {
      setPhone(defaultPhone ?? "");
      setText(message);
    }
  };

  const handleSend = () => {
    if (!isPlausiblePhone(phone)) return;
    window.open(buildWhatsAppShareUrl(phone, text), "_blank", "noopener,noreferrer");
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger
        render={<Button type="button" variant={variant} size={size} className={cn(WHATSAPP_BUTTON_CLASS, className)} />}
      >
        <MessageCircle className="h-4 w-4" />
        {label ? <span>{label}</span> : null}
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Share via WhatsApp</DialogTitle>
          <DialogDescription>Enter the recipient&apos;s number and review the message before sending.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="wa-share-phone">Phone number</Label>
            <Input
              id="wa-share-phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="10-digit mobile number"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="wa-share-message">Message</Label>
            <Textarea
              id="wa-share-message"
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={9}
              className="text-xs"
            />
          </div>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            onClick={handleSend}
            disabled={!isPlausiblePhone(phone)}
            className="bg-[#25D366] text-white hover:bg-[#128C7E]"
          >
            <MessageCircle className="mr-1.5 h-4 w-4" /> Send via WhatsApp
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
