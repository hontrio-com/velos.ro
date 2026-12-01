/**
 * Cardul paginilor de autentificare. Apariția e o animație CSS: rulează din HTML-ul
 * de pe server, fără să aștepte JavaScript-ul (înainte cardul — elementul principal
 * al paginii — stătea invizibil până la hidratare). Fără animație pentru „reduce motion”.
 */
export function AuthCard({ children }: { children: React.ReactNode }) {
  return (
    <div className="w-full max-w-[420px] bg-white rounded-xl p-6 sm:p-10 animate-in fade-in slide-in-from-bottom-5 duration-[350ms] fill-mode-both ease-out motion-reduce:animate-none">
      {children}
    </div>
  );
}
