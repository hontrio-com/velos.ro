import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Pagina nu există",
  robots: { index: false, follow: false },
};

/** 404 în română (înainte: „This page could not be found.”). */
export default function NotFound() {
  return (
    <main className="min-h-dvh bg-[#F7F8FA] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-[#E5E7EB] bg-white p-6 sm:p-8 text-center space-y-4">
        <p className="text-sm font-semibold text-[#1877F2]">404</p>
        <h1 className="text-xl font-bold text-[#111318]">Pagina nu există</h1>
        <p className="text-sm text-[#4B5563]">
          Linkul poate fi greșit sau pagina a fost mutată. Dacă ai ajuns aici dintr-un SMS al unei stații ITP, sună
          direct la stație pentru programare.
        </p>
        <div className="flex flex-col sm:flex-row gap-2 justify-center">
          <Link
            href="/"
            className="inline-flex items-center justify-center rounded-xl bg-[#1877F2] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1260C7]"
          >
            Prima pagină
          </Link>
          <Link
            href="/dashboard"
            className="inline-flex items-center justify-center rounded-xl border border-[#E5E7EB] px-4 py-2.5 text-sm font-semibold text-[#111318] hover:bg-[#F9FAFB]"
          >
            Contul meu
          </Link>
        </div>
      </div>
    </main>
  );
}
