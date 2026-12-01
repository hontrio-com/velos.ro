"use client";

import { useEffect, useEffectEvent, type RefObject } from "react";

const FOCUSABILE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Comportamentul de dialog pentru sertarele și ferestrele construite de mână (UX-21):
 * focusul intră în panou la deschidere (pe elementul cu data-autofocus, altfel pe primul
 * focusabil; nu autoFocus, care ar muta focusul înainte și ar strica revenirea) și revine
 * la elementul de dinainte la închidere,
 * Tab rămâne în panou, Escape închide. Panoul primește separat role="dialog",
 * aria-modal="true", aria-labelledby și tabIndex={-1}.
 *
 * Tastele apăsate în afara panoului (ex. o fereastră de confirmare deschisă din el, randată
 * în alt loc din pagină) sunt lăsate în pace: Escape o închide doar pe aceea.
 */
export function useDialogManual(deschis: boolean, onInchide: () => void, panou: RefObject<HTMLElement | null>) {
  const inchide = useEffectEvent(onInchide);

  useEffect(() => {
    if (!deschis) return;
    const anterior = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const element = panou.current;
    if (!element) return;
    if (!element.contains(document.activeElement)) {
      (
        element.querySelector<HTMLElement>("[data-autofocus]") ??
        element.querySelector<HTMLElement>(FOCUSABILE) ??
        element
      ).focus({ preventScroll: true });
    }

    function laTasta(e: KeyboardEvent) {
      // Tasta tratată deja de o componentă din panou (ex. Escape care închide calendarul).
      if (e.defaultPrevented) return;
      if (!element || !(e.target instanceof Node) || !element.contains(e.target)) return;
      if (e.key === "Escape") {
        e.preventDefault();
        inchide();
        return;
      }
      if (e.key !== "Tab") return;
      const elemente = [...element.querySelectorAll<HTMLElement>(FOCUSABILE)].filter(
        (el) => el.getClientRects().length > 0
      );
      if (elemente.length === 0) {
        e.preventDefault();
        return;
      }
      const primul = elemente[0];
      const ultimul = elemente[elemente.length - 1];
      if (e.shiftKey && document.activeElement === primul) {
        e.preventDefault();
        ultimul.focus();
      } else if (!e.shiftKey && document.activeElement === ultimul) {
        e.preventDefault();
        primul.focus();
      }
    }

    document.addEventListener("keydown", laTasta);
    return () => {
      document.removeEventListener("keydown", laTasta);
      if (anterior?.isConnected) anterior.focus({ preventScroll: true });
    };
  }, [deschis, panou]);
}
