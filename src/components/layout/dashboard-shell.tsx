"use client";

import { useState, useEffect } from "react";
import { usePathname } from "next/navigation";
import { Sidebar } from "./sidebar";
import { Header } from "./header";
import { CumparaSmsHost } from "@/components/sms/cumpara-sms-host";
import { PozeItpReluare } from "@/components/programari/poze-itp-reluare";

interface Statie {
  id: string;
  nume: string;
  activa: boolean;
}

interface DashboardShellProps {
  userEmail?: string;
  userName?: string;
  statii?: Statie[];
  statieActivaId?: string | null;
  permisiuni?: Record<string, boolean> | null;
  role?: "owner" | "angajat";
  isAdmin?: boolean;
  children: React.ReactNode;
}

export function DashboardShell({
  userEmail,
  userName,
  statii = [],
  statieActivaId = null,
  permisiuni = null,
  role = "owner",
  isAdmin = false,
  children,
}: DashboardShellProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const pathname = usePathname();

  // Navigarea închide meniul (ajustare la randare, nu dintr-un efect).
  const [pathnameAnterior, setPathnameAnterior] = useState(pathname);
  if (pathname !== pathnameAnterior) {
    setPathnameAnterior(pathname);
    setSidebarOpen(false);
  }

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") setSidebarOpen(false);
    }
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, []);

  useEffect(() => {
    if (sidebarOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [sidebarOpen]);

  return (
    <div className="min-h-screen bg-white">
      <Sidebar
        statii={statii}
        statieActivaId={statieActivaId}
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        permisiuni={permisiuni}
        role={role}
        isAdmin={isAdmin}
      />

      <Header
        userEmail={userEmail}
        userName={userName}
        onMenuToggle={() => setSidebarOpen((v) => !v)}
        menuOpen={sidebarOpen}
        role={role}
        statieId={statieActivaId}
      />

      <main className="lg:ml-[220px] pt-14 min-h-screen">
        <div className="p-4 md:p-6">{children}</div>
      </main>

      {/* Modalul „Cumpără SMS-uri" deschis din banner, toast-uri, Remindere — doar proprietarii cumpără */}
      {role === "owner" && <CumparaSmsHost />}

      {/* Pozele ITP rămase neîncărcate (aplicația închisă de telefon) se reiau la deschidere — proprietar și angajat */}
      <PozeItpReluare />
    </div>
  );
}
