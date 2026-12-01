"use client";

import { useCallback, useRef, useState, type ReactNode } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

export interface OptiuniConfirmare {
  titlu: string;
  descriere?: ReactNode;
  /** Textul butonului de confirmare („Șterge”, „Anulează programarea”). */
  actiune?: string;
  /** Acțiune distructivă: butonul de confirmare e roșu. */
  periculos?: boolean;
}

/**
 * Confirmare în fereastra aplicației, în locul lui window.confirm() (blocant, fără stil,
 * cu textul browserului). Folosire:
 *
 *   const [confirma, dialogConfirmare] = useConfirmare();
 *   if (!(await confirma({ titlu: "Ștergi clientul?", actiune: "Șterge", periculos: true }))) return;
 *   ...
 *   return <>{...}{dialogConfirmare}</>;
 *
 * Focusul pornește pe „Renunță” (alegerea sigură); Escape sau clic în afară = renunțare.
 */
export function useConfirmare() {
  const [deschis, setDeschis] = useState(false);
  // Opțiunile rămân după închidere, ca textul să nu dispară în animația de ieșire.
  const [optiuni, setOptiuni] = useState<OptiuniConfirmare>({ titlu: "" });
  const rezolva = useRef<((rezultat: boolean) => void) | null>(null);

  const confirma = useCallback((o: OptiuniConfirmare) => {
    rezolva.current?.(false);
    setOptiuni(o);
    setDeschis(true);
    return new Promise<boolean>((resolve) => {
      rezolva.current = resolve;
    });
  }, []);

  const inchide = useCallback((rezultat: boolean) => {
    rezolva.current?.(rezultat);
    rezolva.current = null;
    setDeschis(false);
  }, []);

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
        <DialogFooter>
          <Button variant="outline" onClick={() => inchide(false)}>
            Renunță
          </Button>
          <Button variant={optiuni.periculos ? "destructive" : "default"} onClick={() => inchide(true)}>
            {optiuni.actiune ?? "Confirmă"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );

  return [confirma, dialog] as const;
}
