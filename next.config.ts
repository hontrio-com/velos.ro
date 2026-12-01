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

const nextConfig: NextConfig = {
  async headers() {
    return [{ source: "/:path*", headers: anteteSecuritate }];
  },
};

export default nextConfig;
