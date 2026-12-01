import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";

/**
 * Tranzițiile de intrare ale paginilor, ca animații CSS (tw-animate-css): rulează din
 * HTML-ul de pe server, fără JavaScript — conținutul nu mai pornește invizibil
 * (opacity: 0) până la hidratare (PERF-09). Fără animație pentru „reduce motion”.
 */
const INTRARE = "animate-in fade-in fill-mode-both ease-out motion-reduce:animate-none";

function intarziere(delay: number): CSSProperties | undefined {
  return delay ? ({ "--tw-animation-delay": `${delay}s` } as CSSProperties) : undefined;
}

export function PageTransition({ children }: { children: React.ReactNode }) {
  return <div className={cn("h-full", INTRARE)}>{children}</div>;
}

export function CardTransition({
  children,
  delay = 0,
  className,
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}) {
  return (
    <div className={cn(INTRARE, className)} style={intarziere(delay)}>
      {children}
    </div>
  );
}

export function StaggerList({ children }: { children: React.ReactNode }) {
  return <div>{children}</div>;
}

export function StaggerItem({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <div className={cn(INTRARE, className)}>{children}</div>;
}
