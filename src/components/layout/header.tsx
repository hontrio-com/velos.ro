"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { logoutAction } from "@/lib/actions/auth";
import {
  ChevronDown,
  LogOut,
  Settings,
  User,
  Menu,
  Search,
  Building2,
  MessageSquare,
  CreditCard,
} from "lucide-react";
import { CumparaSmsModal } from "@/components/sms/cumpara-sms-modal";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SearchCommand } from "./search-command";
import { NotificationsBell } from "./notifications-bell";
import { cn } from "@/lib/utils";

interface HeaderProps {
  userEmail?: string;
  userName?: string;
  onMenuToggle?: () => void;
  /** Starea meniului lateral pe mobil (pentru aria-expanded pe hamburger). */
  menuOpen?: boolean;
  role?: "owner" | "angajat";
  /** Stația activă (comutator): căutarea globală caută doar în ea. */
  statieId?: string | null;
}

export function Header({ userEmail, userName, onMenuToggle, menuOpen = false, role = "owner", statieId = null }: HeaderProps) {
  const isEmployee = role === "angajat";
  const router = useRouter();
  const [searchOpen, setSearchOpen] = useState(false);
  const [smsModalOpen, setSmsModalOpen] = useState(false);

  const initials = userName
    ? userName
        .split(" ")
        .map((n) => n[0])
        .join("")
        .toUpperCase()
        .slice(0, 2)
    : userEmail?.slice(0, 2).toUpperCase() ?? "?";

  const displayName = userName
    ? userName.split(" ")[0]
    : userEmail?.split("@")[0] ?? "";

  async function handleLogout() {
    // Pe server: închide doar sesiunea din acest browser și curăță impersonarea
    // (tokenurile adminului puse deoparte nu rămân în urmă).
    await logoutAction();
  }

  // ⌘K shortcut
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setSearchOpen(true);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <>
      <header className="fixed top-0 left-0 right-0 lg:left-[220px] z-30 h-14 border-b border-[#E5E7EB] bg-white flex items-center justify-between px-4 md:px-6">
        {/* Left: hamburger (mobile) + search */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onMenuToggle}
            aria-label={menuOpen ? "Închide meniul" : "Deschide meniul"}
            aria-expanded={menuOpen}
            aria-controls="meniu-principal"
            className="lg:hidden flex h-10 w-10 items-center justify-center rounded-lg hover:bg-muted transition-colors"
          >
            <Menu className="h-5 w-5" aria-hidden />
          </button>

          {/* Search trigger */}
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className={cn(
              "hidden sm:flex items-center gap-2 h-[34px] w-[280px] px-3 rounded-lg",
              "border border-[#E5E7EB] bg-[#F9FAFB] text-[#6B7280] text-[13px]",
              "hover:border-[#D1D5DB] transition-colors"
            )}
          >
            <Search className="h-3.5 w-3.5 shrink-0" />
            <span className="flex-1 text-left">Caută client, vehicul...</span>
            <span className="flex items-center justify-center px-1.5 py-0.5 rounded bg-[#F7F8FA] text-[#6B7280] text-[11px] font-mono leading-none">
              ⌘K
            </span>
          </button>
        </div>

        {/* Right: buy SMS + bell + user */}
        <div className="flex items-center gap-1.5">
          {/* Cumpără SMS-uri — owners only */}
          {!isEmployee && (
            <button
              type="button"
              onClick={() => setSmsModalOpen(true)}
              className="hidden sm:flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#EFF6FF] hover:bg-[#DBEAFE] text-[#1877F2] text-[13px] font-medium transition-colors"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              <span>Cumpără SMS-uri</span>
            </button>
          )}

          {/* Bell */}
          <NotificationsBell />

          {/* User menu */}
          <DropdownMenu>
            <DropdownMenuTrigger
              className="flex items-center gap-2 h-8 px-2 rounded-lg hover:bg-[#F9FAFB] transition-colors outline-none"
            >
              <Avatar className="h-7 w-7">
                <AvatarFallback className="text-xs bg-[#1877F2] text-white font-semibold">
                  {initials}
                </AvatarFallback>
              </Avatar>
              <span className="text-sm font-medium text-[#374151] hidden md:block max-w-[120px] truncate">
                {displayName}
              </span>
              <ChevronDown className="h-3 w-3 text-[#6B7280] hidden md:block" />
            </DropdownMenuTrigger>

            <DropdownMenuContent align="end" className="w-56 p-1">
              {/* User info card */}
              <div className="flex items-center gap-3 px-3 py-2.5 mb-1">
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#1877F2] text-white text-sm font-bold shrink-0">
                  {initials}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#111318] truncate">{userName || displayName}</p>
                  <p className="text-xs text-[#6B7280] truncate">{userEmail}</p>
                </div>
              </div>

              {!isEmployee && (
                <>
                  <div className="h-px bg-[#F3F4F6] mx-1 mb-1" />
                  <DropdownMenuGroup>
                    <DropdownMenuItem onClick={() => router.push("/setari/profil")} className="rounded-lg">
                      <User className="h-4 w-4 text-[#6B7280]" />
                      <span>Profilul meu</span>
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => router.push("/setari/statii")} className="rounded-lg">
                      <Building2 className="h-4 w-4 text-[#6B7280]" />
                      <span>Stațiile mele</span>
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => router.push("/setari/abonament")} className="rounded-lg">
                      <CreditCard className="h-4 w-4 text-[#6B7280]" />
                      <span>Abonament</span>
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => router.push("/setari/statii")} className="rounded-lg">
                      <Settings className="h-4 w-4 text-[#6B7280]" />
                      <span>Setări</span>
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                </>
              )}

              <div className="h-px bg-[#F3F4F6] mx-1 my-1" />
              <DropdownMenuItem variant="destructive" onClick={handleLogout} className="rounded-lg">
                <LogOut className="h-4 w-4" />
                <span>Deconectare</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      <SearchCommand open={searchOpen} onOpenChange={setSearchOpen} statieId={statieId} />
      <CumparaSmsModal open={smsModalOpen} onClose={() => setSmsModalOpen(false)} />
    </>
  );
}
