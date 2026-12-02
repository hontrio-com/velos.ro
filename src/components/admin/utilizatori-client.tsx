"use client";

import { useState, useTransition } from "react";
import { format } from "date-fns";
import { ro } from "date-fns/locale";
import { Search, Shield, ChevronDown, Plus, Check, X, Ban, CheckCircle2, LogIn } from "lucide-react";
import { cn } from "@/lib/utils";
import { updateUserPlan, addSmsCredit, setSmsCredit, toggleAdminRole, suspendUser, unsuspendUser } from "@/lib/actions/admin";
import { startImpersonation } from "@/lib/actions/impersonation";
import { useConfirmare } from "@/components/shared/confirmare-dialog";
import { dataScurtaRo, ziRomania } from "@/lib/plan-oferit";

const PLAN_COLORS: Record<string, string> = {
  trial: "#6B7280",
  basic: "#059669",
  pro: "#1877F2",
  enterprise: "#7C3AED",
};

const PLANS = ["trial", "basic", "pro", "enterprise"];

interface User {
  id: string;
  email: string;
  full_name: string | null;
  plan: string;
  sms_credit: number;
  trial_expires_at: string;
  is_admin: boolean;
  suspended_at: string | null;
  suspend_reason: string | null;
  created_at: string;
  statiiCount: number;
  /** Toate SMS-urile trimise luna aceasta (din mesaje): incluse în plan + din credit. */
  smsTrimise: number;
  /** SMS-uri incluse în plan consumate luna aceasta (sms_quota); null = nu se știe. */
  smsIncluse: number | null;
  smsLimita: number;
  /** Plătește prin Stripe (planul nu se poate oferi cu termen / fără SMS). */
  areAbonamentStripe: boolean;
  /** Planul oferit se încheie la acest moment (ISO); null = fără termen. */
  plan_oferit_pana_la: string | null;
  /** Planul oferit nu include SMS-urile lunare. */
  plan_oferit_fara_sms: boolean;
}

interface EditState {
  userId: string;
  type: "plan" | "credit";
}

export function UtilizatoriClient({ users: initialUsers }: { users: User[] }) {
  const [search, setSearch] = useState("");
  const [planFilter, setPlanFilter] = useState("all");
  const [editState, setEditState] = useState<EditState | null>(null);
  const [creditInput, setCreditInput] = useState("");
  // Formularul planului: planul, termenul (zi, ora României) și „fără SMS incluse”.
  const [planNou, setPlanNou] = useState("trial");
  const [panaLaNou, setPanaLaNou] = useState("");
  const [faraSmsNou, setFaraSmsNou] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ id: string; text: string; ok: boolean } | null>(null);
  const [confirma, dialogConfirmare, cereText] = useConfirmare();

  const filtered = initialUsers.filter((u) => {
    const matchSearch =
      u.email.toLowerCase().includes(search.toLowerCase()) ||
      (u.full_name ?? "").toLowerCase().includes(search.toLowerCase());
    const matchPlan = planFilter === "all" || u.plan === planFilter;
    return matchSearch && matchPlan;
  });

  function showMsg(id: string, text: string, ok: boolean) {
    setMessage({ id, text, ok });
    setTimeout(() => setMessage(null), 3000);
  }

  function deschideEditarePlan(user: User) {
    setPlanNou(user.plan);
    setPanaLaNou(user.plan_oferit_pana_la ? ziRomania(user.plan_oferit_pana_la) : "");
    setFaraSmsNou(user.plan_oferit_fara_sms);
    setEditState({ userId: user.id, type: "plan" });
  }

  function handlePlanChange(user: User) {
    // Termenul și SMS-urile doar pentru un plan plătit oferit (fără abonament Stripe).
    const oferit = planNou !== "trial" && !user.areAbonamentStripe;
    startTransition(async () => {
      try {
        const r = await updateUserPlan(user.id, planNou, {
          panaLa: oferit && panaLaNou ? panaLaNou : null,
          faraSms: oferit && faraSmsNou,
        });
        if (r?.error) showMsg(user.id, r.error, false);
        else showMsg(user.id, `Plan schimbat: ${planNou}`, true);
      } catch {
        showMsg(user.id, "Eroare la schimbare plan", false);
      }
      setEditState(null);
    });
  }

  function handleAddCredit(userId: string) {
    const amount = parseInt(creditInput, 10);
    if (!amount || amount <= 0) return;
    startTransition(async () => {
      try {
        await addSmsCredit(userId, amount);
        showMsg(userId, `+${amount} credite adăugate`, true);
      } catch {
        showMsg(userId, "Eroare la adăugare credite", false);
      }
      setEditState(null);
      setCreditInput("");
    });
  }

  function handleSetCredit(userId: string) {
    // Câmp gol sau text: parseInt dă NaN, care trecea de „amount < 0” și apărea
    // „Credit setat: NaN SMS” ca succes.
    const amount = Number(creditInput.trim());
    if (creditInput.trim() === "" || !Number.isInteger(amount) || amount < 0) {
      showMsg(userId, "Introdu un număr întreg de SMS-uri (0 sau mai mult).", false);
      return;
    }
    startTransition(async () => {
      try {
        await setSmsCredit(userId, amount);
        showMsg(userId, `Credit setat: ${amount} SMS`, true);
      } catch {
        showMsg(userId, "Eroare la setare credit", false);
      }
      setEditState(null);
      setCreditInput("");
    });
  }

  async function handleImpersonate(user: User) {
    const ok = await confirma({
      titlu: `Te conectezi în contul ${user.full_name ?? user.email}?`,
      descriere:
        "Vei vedea platforma exact ca acest utilizator, timp de maximum 60 de minute. " +
        "Acțiunea se înregistrează în jurnalul de audit, iar SMS-urile trimise consumă creditul lui.",
      actiune: "Conectează-te în cont",
    });
    if (!ok) return;
    startTransition(async () => {
      try {
        await startImpersonation(user.id);
      } catch (e) {
        showMsg(user.id, e instanceof Error ? e.message : "Eroare la conectare", false);
      }
    });
  }

  async function handleToggleAdmin(userId: string, current: boolean) {
    const ok = await confirma({
      titlu: current ? "Elimini drepturile de admin?" : "Acorzi drepturi de admin?",
      descriere: current
        ? "Utilizatorul nu va mai avea acces la panoul de admin."
        : "Utilizatorul va avea acces complet la panoul de admin: toate conturile, plățile și setările.",
      actiune: current ? "Elimină drepturile" : "Acordă drepturile",
      periculos: !current,
    });
    if (!ok) return;
    startTransition(async () => {
      try {
        await toggleAdminRole(userId, !current);
        showMsg(userId, current ? "Admin eliminat" : "Admin acordat", true);
      } catch {
        showMsg(userId, "Eroare", false);
      }
    });
  }

  async function handleSuspend(userId: string, isSuspended: boolean) {
    if (isSuspended) {
      const ok = await confirma({ titlu: "Reactivezi acest cont?", actiune: "Reactivează contul" });
      if (!ok) return;
      startTransition(async () => {
        try {
          await unsuspendUser(userId);
          showMsg(userId, "Cont reactivat", true);
        } catch {
          showMsg(userId, "Eroare", false);
        }
      });
    } else {
      const reason = await cereText({
        titlu: "Suspenzi acest cont?",
        descriere: "Utilizatorul nu mai poate folosi platforma până la reactivare. Motivul îl vede pe pagina contului suspendat.",
        eticheta: "Motivul suspendării",
        placeholder: "ex. plată restantă, abuz de SMS",
        obligatoriu: true,
        actiune: "Suspendă contul",
        periculos: true,
      });
      if (!reason) return;
      startTransition(async () => {
        try {
          await suspendUser(userId, reason);
          showMsg(userId, "Cont suspendat", true);
        } catch {
          showMsg(userId, "Eroare", false);
        }
      });
    }
  }

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#6B7280]" />
          <input
            type="text"
            placeholder="Caută după email sau nume..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2 text-sm border border-[#E5E7EB] rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#1877F2]/20 focus:border-[#1877F2]"
          />
        </div>
        <select
          value={planFilter}
          onChange={(e) => setPlanFilter(e.target.value)}
          className="px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#1877F2]/20 focus:border-[#1877F2]"
        >
          <option value="all">Toate planurile</option>
          {PLANS.map((p) => <option key={p} value={p}>{p.charAt(0).toUpperCase() + p.slice(1)}</option>)}
        </select>
      </div>

      {/* Table */}
      <div className="bg-white border border-[#F3F4F6] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#F3F4F6] bg-[#F9FAFB]">
                <th className="text-left px-4 py-3 text-xs font-semibold text-[#6B7280]">Utilizator</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-[#6B7280]">Plan</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-[#6B7280]">SMS Credit</th>
                <th
                  className="text-left px-4 py-3 text-xs font-semibold text-[#6B7280]"
                  title="Toate SMS-urile trimise luna aceasta: incluse în plan + plătite din credit"
                >
                  SMS Luna
                </th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-[#6B7280]">Stații</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-[#6B7280]">Înregistrat</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-[#6B7280]">Acțiuni</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="text-center py-8 text-[#6B7280] text-sm">
                    Niciun utilizator găsit
                  </td>
                </tr>
              )}
              {filtered.map((user) => {
                const isEditing = editState?.userId === user.id;
                const msg = message?.id === user.id ? message : null;
                // SMS-urile peste cele incluse, plătite din credit (0 dacă nu se știe).
                const dinCredit = user.smsIncluse == null ? 0 : Math.max(0, user.smsTrimise - user.smsIncluse);

                return (
                  <tr key={user.id} className="border-b border-[#F9FAFB] hover:bg-[#F9FAFB] transition-colors">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        {user.is_admin && (
                          <Shield className="h-3.5 w-3.5 text-[#1877F2] shrink-0" />
                        )}
                        <div className="min-w-0">
                          <p className="font-medium text-[#111318] truncate max-w-[180px]">
                            {user.full_name || user.email}
                          </p>
                          {user.full_name && (
                            <p className="text-xs text-[#6B7280] truncate max-w-[180px]">{user.email}</p>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* Plan cell */}
                    <td className="px-4 py-3">
                      {isEditing && editState?.type === "plan" ? (
                        <div className="flex flex-col gap-1.5">
                          <div className="flex items-center gap-1">
                            <select
                              value={planNou}
                              onChange={(e) => setPlanNou(e.target.value)}
                              disabled={isPending}
                              autoFocus
                              aria-label="Planul"
                              className="text-xs border border-[#E5E7EB] rounded px-2 py-1 focus:outline-none focus:border-[#1877F2]"
                            >
                              {PLANS.map((p) => <option key={p} value={p}>{p}</option>)}
                            </select>
                            <button
                              aria-label="Salvează planul"
                              onClick={() => handlePlanChange(user)}
                              disabled={isPending}
                              className="text-[#1877F2] hover:text-[#1565D8]"
                            >
                              <Check className="h-3.5 w-3.5" aria-hidden />
                            </button>
                            <button aria-label="Renunță" onClick={() => setEditState(null)} className="text-[#6B7280] hover:text-[#111318]">
                              <X className="h-3.5 w-3.5" aria-hidden />
                            </button>
                          </div>
                          {planNou !== "trial" && !user.areAbonamentStripe && (
                            <>
                              <label className="flex items-center gap-1.5 text-[10px] text-[#6B7280] whitespace-nowrap">
                                Oferit până la
                                <input
                                  type="date"
                                  value={panaLaNou}
                                  onChange={(e) => setPanaLaNou(e.target.value)}
                                  disabled={isPending}
                                  className="text-[11px] border border-[#E5E7EB] rounded px-1 py-0.5 focus:outline-none focus:border-[#1877F2]"
                                />
                              </label>
                              <label className="flex items-center gap-1.5 text-[10px] text-[#6B7280] whitespace-nowrap">
                                <input
                                  type="checkbox"
                                  checked={faraSmsNou}
                                  onChange={(e) => setFaraSmsNou(e.target.checked)}
                                  disabled={isPending}
                                />
                                Fără SMS incluse (doar din credit)
                              </label>
                              <p className="text-[10px] text-[#6B7280]">Fără dată, planul nu expiră.</p>
                            </>
                          )}
                        </div>
                      ) : (
                        <div>
                          <button
                            onClick={() => deschideEditarePlan(user)}
                            className="flex items-center gap-1 group"
                            title="Click pentru a schimba planul"
                          >
                            <span
                              className="text-[10px] font-semibold px-2 py-0.5 rounded-full text-white"
                              style={{ background: PLAN_COLORS[user.plan] ?? "#6B7280" }}
                            >
                              {user.plan}
                            </span>
                            <ChevronDown className="h-3 w-3 text-[#6B7280] opacity-0 group-hover:opacity-100" />
                          </button>
                          {user.plan !== "trial" && !user.areAbonamentStripe && (user.plan_oferit_pana_la || user.plan_oferit_fara_sms) && (
                            <p className="text-[10px] text-[#6B7280] mt-0.5 whitespace-nowrap">
                              {[
                                user.plan_oferit_pana_la ? `oferit până la ${dataScurtaRo(user.plan_oferit_pana_la)}` : null,
                                user.plan_oferit_fara_sms ? "fără SMS incluse" : null,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </p>
                          )}
                        </div>
                      )}
                    </td>

                    {/* Credit cell */}
                    <td className="px-4 py-3">
                      {isEditing && editState?.type === "credit" ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            min="0"
                            step="10"
                            placeholder="Cantitate"
                            value={creditInput}
                            onChange={(e) => setCreditInput(e.target.value)}
                            autoFocus
                            className="w-20 text-xs border border-[#E5E7EB] rounded px-2 py-1 focus:outline-none focus:border-[#1877F2]"
                          />
                          <button
                            onClick={() => handleAddCredit(user.id)}
                            disabled={isPending}
                            title="Adaugă"
                            className="text-[#059669] hover:text-[#047857]"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={() => handleSetCredit(user.id)}
                            disabled={isPending}
                            title="Setează exact"
                            className="text-[#1877F2] hover:text-[#1565D8]"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                          <button aria-label="Renunță" onClick={() => { setEditState(null); setCreditInput(""); }} className="text-[#6B7280] hover:text-[#111318]">
                            <X className="h-3.5 w-3.5" aria-hidden />
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => setEditState({ userId: user.id, type: "credit" })}
                          className="flex items-center gap-1 group text-sm"
                          title="Click pentru a modifica credite"
                        >
                          <span className={cn("font-medium", user.sms_credit > 0 ? "text-[#1877F2]" : "text-[#6B7280]")}>
                            {user.sms_credit}
                          </span>
                          <ChevronDown className="h-3 w-3 text-[#6B7280] opacity-0 group-hover:opacity-100" />
                        </button>
                      )}
                      {msg && (
                        <p className={cn("text-[10px] mt-0.5", msg.ok ? "text-[#059669]" : "text-red-500")}>
                          {msg.text}
                        </p>
                      )}
                    </td>

                    <td className="px-4 py-3">
                      <span className="text-sm text-[#374151]">
                        {user.smsTrimise}
                        {user.smsLimita > 0 && (
                          <span className="text-[#6B7280]">
                            {user.smsIncluse !== user.smsTrimise && ` · incluse ${user.smsIncluse ?? 0}`} / {user.smsLimita === 9999 ? "∞" : user.smsLimita}
                          </span>
                        )}
                        {dinCredit > 0 && <span className="text-[#1877F2]"> · din credit {dinCredit}</span>}
                      </span>
                    </td>

                    <td className="px-4 py-3 text-sm text-[#374151]">{user.statiiCount}</td>

                    <td className="px-4 py-3 text-xs text-[#6B7280]">
                      {format(new Date(user.created_at), "d MMM yyyy", { locale: ro })}
                    </td>

                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        {!user.is_admin && (
                          <button
                            onClick={() => handleImpersonate(user)}
                            disabled={isPending}
                            title="Conectare temporară în acest cont (60 min)"
                            className="flex items-center gap-1 text-[10px] px-2 py-1 rounded-md font-medium bg-[#B45309]/10 text-[#B45309] hover:bg-[#B45309]/20 transition-colors"
                          >
                            <LogIn className="h-3 w-3" />
                            Conectare
                          </button>
                        )}
                        <button
                          onClick={() => handleToggleAdmin(user.id, user.is_admin)}
                          disabled={isPending}
                          className={cn(
                            "flex items-center gap-1 text-[10px] px-2 py-1 rounded-md font-medium transition-colors",
                            user.is_admin
                              ? "bg-[#1877F2]/10 text-[#1877F2] hover:bg-[#1877F2]/20"
                              : "bg-[#F3F4F6] text-[#6B7280] hover:bg-[#E5E7EB]"
                          )}
                        >
                          <Shield className="h-3 w-3" />
                          {user.is_admin ? "Admin" : "Normal"}
                        </button>
                        <button
                          onClick={() => handleSuspend(user.id, !!user.suspended_at)}
                          disabled={isPending}
                          className={cn(
                            "flex items-center gap-1 text-[10px] px-2 py-1 rounded-md font-medium transition-colors",
                            user.suspended_at
                              ? "bg-green-50 text-[#059669] hover:bg-green-100"
                              : "bg-red-50 text-red-500 hover:bg-red-100"
                          )}
                        >
                          {user.suspended_at
                            ? <><CheckCircle2 className="h-3 w-3" />Reactivează</>
                            : <><Ban className="h-3 w-3" />Suspendă</>}
                        </button>
                      </div>
                      {user.suspended_at && (
                        <p className="text-[10px] text-red-500 mt-0.5">
                          Suspendat {format(new Date(user.suspended_at), "d MMM", { locale: ro })}
                        </p>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <p className="text-xs text-[#6B7280]">
        {filtered.length} din {initialUsers.length} utilizatori
      </p>
      {dialogConfirmare}
    </div>
  );
}
