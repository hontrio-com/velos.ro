/** Culoarea implicită a paginii publice (accentul Velos). */
export const ACCENT_IMPLICIT = "#1877F2";

/** „#RGB” / „#RRGGBB” → „#RRGGBB” cu litere mari, sau null dacă nu e o culoare hex validă. */
export function normalizeazaHex(culoare: string | null | undefined): string | null {
  if (typeof culoare !== "string") return null;
  const c = culoare.trim();
  if (/^#[0-9a-f]{6}$/i.test(c)) return c.toUpperCase();
  if (/^#[0-9a-f]{3}$/i.test(c)) {
    return `#${c[1]}${c[1]}${c[2]}${c[2]}${c[3]}${c[3]}`.toUpperCase();
  }
  return null;
}

function rgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Luminanța relativă WCAG 2.x. */
export function luminanta(hex: string): number {
  const [r, g, b] = rgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Raportul de contrast WCAG între două culori „#RRGGBB” (1–21). */
export function raportContrast(a: string, b: string): number {
  const [l1, l2] = [luminanta(a), luminanta(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

/**
 * Culoarea aleasă de stație, închisă doar cât e nevoie ca textul alb pe ea (butoane) și
 * ea ca text pe alb (titluri, linkuri) să aibă contrast AA (4,5:1). Nuanța rămâne
 * aceeași (canalele se micșorează proporțional). O culoare invalidă = accentul implicit.
 */
export function accentAccesibil(culoare: string | null | undefined): string {
  const hex = normalizeazaHex(culoare) ?? ACCENT_IMPLICIT;
  if (raportContrast(hex, "#FFFFFF") >= 4.5) return hex;
  const [r, g, b] = rgb(hex);
  for (let f = 0.98; f > 0; f -= 0.02) {
    const c = `#${[r, g, b]
      .map((v) => Math.round(v * f).toString(16).padStart(2, "0"))
      .join("")}`.toUpperCase();
    if (raportContrast(c, "#FFFFFF") >= 4.5) return c;
  }
  return "#000000";
}
