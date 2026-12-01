"use client";

import { useEffect, useState } from "react";
import { Loader2, MessageSquare, Phone } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { previzualizeazaReminderAction, trimiteReminderAction } from "@/lib/actions/remindere";
import { afiseazaEroareSms } from "@/components/sms/toast-fara-sms";
import { SmsContor } from "@/components/sms/sms-contor";

interface TrimiteSmsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  reminderId: string;
  telefon: string;
  numeClient: string;
  mesajInitial: string;
  onSuccess?: () => void;
}

export function TrimiteSmsDialog({
  open,
  onOpenChange,
  reminderId,
  telefon,
  numeClient,
  mesajInitial,
  onSuccess,
}: TrimiteSmsDialogProps) {
  // Reminderele generate automat au în coloana mesaj doar marcajul „pending_template":
  // textul real (șablonul randat) vine de pe server, exact cel pe care l-ar trimite cronul.
  const [mesaj, setMesaj] = useState(mesajInitial === "pending_template" ? "" : mesajInitial);
  // Reminderul pentru care textul de pe server a sosit deja; „se încarcă" e derivat
  // din el (fără setState sincron în efect).
  const [incarcatPentru, setIncarcatPentru] = useState<string | null>(null);
  const seIncarca = open && incarcatPentru !== reminderId;
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    let anulat = false;
    previzualizeazaReminderAction(reminderId)
      .then((r) => {
        if (!anulat && r.mesaj) setMesaj(r.mesaj);
      })
      .catch(() => {})
      .finally(() => {
        if (!anulat) setIncarcatPentru(reminderId);
      });
    return () => {
      anulat = true;
    };
  }, [open, reminderId]);

  async function handleSend() {
    setLoading(true);
    // Textul din dialog (editat sau nu) e cel trimis — nu șablonul inițial.
    const result = await trimiteReminderAction(reminderId, mesaj);
    setLoading(false);

    if (result.success) {
      toast.success("SMS trimis cu succes!");
      onOpenChange(false);
      onSuccess?.();
    } else {
      // Fără SMS incluse și fără credit: închidem dialogul, ca modalul de cumpărare
      // deschis din toast să nu fie acoperit de el.
      if (afiseazaEroareSms(result, "Eroare la trimitere")) onOpenChange(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <MessageSquare className="h-4 w-4 text-[#1877F2]" />
            Trimite SMS
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Recipient */}
          <div className="flex items-center gap-2 p-3 rounded-lg bg-white border border-[#E5E7EB]">
            <Phone className="h-4 w-4 text-[#6B7280] shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-medium text-[#111318]">{numeClient}</p>
              <p className="text-xs text-[#6B7280] font-mono">{telefon}</p>
            </div>
          </div>

          {/* Message */}
          <div className="space-y-1.5">
            <Label htmlFor="trimite-sms-dialog-mesaj" className="text-xs font-medium text-[#6B7280]">Mesaj</Label>
            <Textarea id="trimite-sms-dialog-mesaj"
              value={mesaj}
              onChange={(e) => setMesaj(e.target.value)}
              disabled={seIncarca}
              rows={4}
              className="text-sm resize-none"
              placeholder={seIncarca ? "Se încarcă mesajul…" : "Mesajul SMS..."}
              maxLength={600}
            />
            <SmsContor text={mesaj} />
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            disabled={loading}
          >
            Anulează
          </Button>
          <Button
            size="sm"
            onClick={handleSend}
            disabled={loading || seIncarca || !mesaj.trim()}
            className="gap-1.5"
          >
            {loading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <MessageSquare className="h-3.5 w-3.5" />
            )}
            Trimite SMS
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
