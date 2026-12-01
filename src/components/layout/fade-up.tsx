import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";

interface FadeUpProps {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}

/**
 * Apariție discretă (opacitate + 6px), ca animație CSS: rulează din HTML-ul de pe
 * server, fără să aștepte JavaScript-ul — conținutul nu mai stă invizibil până la
 * hidratare (PERF-09). Fără animație pentru cine a cerut „reduce motion”.
 */
export function FadeUp({ children, delay = 0, className }: FadeUpProps) {
  return (
    <div
      className={cn(
        "animate-in fade-in slide-in-from-bottom-[6px] fill-mode-both ease-out motion-reduce:animate-none",
        className
      )}
      style={delay ? ({ "--tw-animation-delay": `${delay}s` } as CSSProperties) : undefined}
    >
      {children}
    </div>
  );
}
