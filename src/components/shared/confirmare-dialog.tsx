"use client";

import { useCallback, useId, useRef, useState, type ReactNode } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

export interface OptiuniConfirmare {
  titlu: string;
  descriere?: ReactNode;
  /** Textul butonului de confirmare („Șterge”, „Anulează programarea”). */
  actiune?: string;
  /** Acțiune distructivă: butonul de confirmare e roșu. */
  periculos?: boolean;
}

export interface OptiuniText extends OptiuniConfirmare {
  /** Eticheta câmpului de text (ex. „Motivul suspendării”). */
  eticheta: string;
  placeholder?: string;
  /** Fără text, butonul de confirmare rămâne inactiv. */
  obligatoriu?: boolean;
}

type Raspuns = { ok: boolean; text: string };

/**
 * Confirmare în fereastra aplicației, în locul lui window.confirm() / window.prompt()
 * (blocante, fără stil, cu textul browserului). Folosire:
 *
 *   const [confirma, dialogConfirmare, cereText] = useConfirmare();
 *   if (!(await confirma({ titlu: "Ștergi clientul?", actiune: "Șterge", periculos: true }))) return;
 *   const motiv = await cereText({ titlu: "Suspenzi contul?", eticheta: "Motivul", obligatoriu: true });
 *   ...
 *   return <>{...}{dialogConfirmare}</>;
 *
 * Focusul pornește pe primul element (câmpul de text sau „Renunță”, alegerea sigură);
 * Escape sau clic în afară = renunțare.
 */
export function useConfirmare() {
  const idCamp = useId();
  const [deschis, setDeschis] = useState(false);
  // Opțiunile rămân după închidere, ca textul să nu dispară în animația de ieșire.
  const [optiuni, setOptiuni] = useState<OptiuniConfirmare | OptiuniText>({ titlu: "" });
  const [text, setText] = useState("");
  const rezolva = useRef<((r: Raspuns) => void) | null>(null);

  const deschide = useCallback((o: OptiuniConfirmare | OptiuniText) => {
    rezolva.current?.({ ok: false, text: "" });
    setOptiuni(o);
    setText("");
    setDeschis(true);
    return new Promise<Raspuns>((resolve) => {
      rezolva.current = resolve;
    });
  }, []);

  const confirma = useCallback(
    async (o: OptiuniConfirmare) => (await deschide(o)).ok,
    [deschide]
  );

  /** Ca confirma, cu un câmp de text: textul introdus (fără spații la capete) sau null. */
  const cereText = useCallback(
    async (o: OptiuniText) => {
      const r = await deschide(o);
      return r.ok ? r.text.trim() : null;
    },
    [deschide]
  );

  const inchide = useCallback(
    (ok: boolean) => {
      rezolva.current?.({ ok, text });
      rezolva.current = null;
      setDeschis(false);
    },
    [text]
  );

  const camp = "eticheta" in optiuni ? optiuni : null;
  const blocat = Boolean(camp?.obligatoriu) && text.trim() === "";

  const dialog = (
    <Dialog
      open={deschis}
      onOpenChange={(open) => {
        if (!open) inchide(false);
      }}
    >
      <DialogContent showCloseButton={false} className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{optiuni.titlu}</DialogTitle>
          {optiuni.descriere ? <DialogDescription>{optiuni.descriere}</DialogDescription> : null}
        </DialogHeader>
        {camp && (
          <div className="space-y-1.5">
            <label htmlFor={idCamp} className="text-sm font-medium text-[#111318]">
              {camp.eticheta}
              {camp.obligatoriu ? <span className="text-red-600"> *</span> : null}
            </label>
            <Textarea
              id={idCamp}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={camp.placeholder}
              rows={3}
              maxLength={500}
              required={camp.obligatoriu}
            />
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => inchide(false)}>
            Renunță
          </Button>
          <Button
            variant={optiuni.periculos ? "destructive" : "default"}
            onClick={() => inchide(true)}
            disabled={blocat}
          >
            {optiuni.actiune ?? "Confirmă"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );

  return [confirma, dialog, cereText] as const;
}
