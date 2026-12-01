import type { NextConfig } from "next";

/**
 * Antete de securitate pe toate răspunsurile. Nicio pagină Velos nu e încorporată
 * pe alte site-uri (singurul iframe e harta Google DIN pagina stației), deci
 * încadrarea e interzisă: protejează formularele de clickjacking.
 */
const anteteSecuritate = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  // Camera: pozele de la inspecție și scanarea numărului; restul API-urilor sensibile oprite.
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=(), usb=(), serial=(), bluetooth=()" },
];

/**
 * Content-Security-Policy: sursele din care browserul are voie să încarce. Deocamdată
 * doar „Report-Only” (nu blochează nimic): încălcările ajung la /api/csp-raport și în
 * jurnalul serverului. După câteva zile fără raportări neașteptate, antetul se
 * schimbă în „Content-Security-Policy” (blocare).
 * - script: Next (scripturi inline, fără nonce — paginile publice rămân statice / ISR),
 *   Google Maps (alegerea locației), Tesseract (OCR pe număr), Meta Pixel (doar cu acord);
 * - connect: Supabase (API + realtime), încărcările directe în R2, datele OCR, Meta;
 * - frame: harta Google din pagina stației.
 */
const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://vgjqjwympvbqssrpdzxk.supabase.co";
const supabaseWs = supabase.replace(/^https:/, "wss:");
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://maps.googleapis.com https://maps.gstatic.com https://cdn.jsdelivr.net https://connect.facebook.net",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data: https://fonts.gstatic.com",
  `connect-src 'self' ${supabase} ${supabaseWs} https://*.r2.cloudflarestorage.com https://maps.googleapis.com https://tessdata.projectnaptha.com https://cdn.jsdelivr.net https://www.facebook.com https://connect.facebook.net`,
  "worker-src 'self' blob: https://cdn.jsdelivr.net",
  "frame-src https://www.google.com https://maps.google.com",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "report-uri /api/csp-raport",
].join("; ");

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [...anteteSecuritate, { key: "Content-Security-Policy-Report-Only", value: csp }],
      },
    ];
  },
  // Rutele vechi care doar trimiteau mai departe: redirect la CDN, fără funcție și fără
  // layout-ul aplicației (PERF-15). Autentificarea se verifică pe pagina destinație.
  async redirects() {
    return [
      { source: "/calendar", destination: "/programari", permanent: false },
      { source: "/mesaje", destination: "/remindere", permanent: false },
      { source: "/setari", destination: "/setari/statii", permanent: false },
      // Linkurile vechi de programare (din emailuri și pagini mai vechi) → pagina publică.
      { source: "/booking/:slug", destination: "/:slug", permanent: true },
    ];
  },
};

export default nextConfig;
