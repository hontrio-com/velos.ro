import { redirect } from "next/navigation";
import Image from "next/image";
import { Clock, LogOut } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { logoutAction } from "@/lib/actions/auth";
import { areAcces, stareEfectiva } from "@/lib/acces-cont";
import { ImpersonationBanner } from "@/components/layout/impersonation-banner";
import { getImpersonare } from "@/lib/impersonation";

/**
 * Pagina angajaților unei stații fără plan valabil: perioada de probă sau
 * abonamentul PROPRIETARULUI s-a încheiat. Angajatul nu poate alege un plan,
 * deci nu are ce face în platformă până când proprietarul reactivează contul.
 */
export default async function AbonamentExpiratPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const db = createServiceClient();
  const { data: profil } = await db
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  // Proprietarul își alege singur planul, din pagina Abonament.
  if (profil?.role !== "angajat") redirect("/setari/abonament");

  const { data: angajat } = await db
    .from("angajati")
    .select("statii(nume, owner_id)")
    .eq("profile_id", user.id)
    .eq("activ", true)
    .maybeSingle();

  const statieRaw = (angajat as { statii: unknown } | null)?.statii;
  const statie = (Array.isArray(statieRaw) ? statieRaw[0] : statieRaw) as
    | { nume: string; owner_id: string }
    | null
    | undefined;

  if (statie?.owner_id) {
    const { data: owner } = await db
      .from("profiles")
      .select("plan, subscription_status, trial_expires_at, suspended_at")
      .eq("id", statie.owner_id)
      .maybeSingle();
    // Proprietarul are din nou plan valabil → înapoi în platformă.
    if (owner && !owner.suspended_at && areAcces(stareEfectiva(owner))) redirect("/dashboard");
  }

  // Admin conectat temporar în contul angajatului: bannerul îi dă ieșirea din impersonare
  // („Deconectare" ar închide sesiunea contului impersonat).
  const impersonare = await getImpersonare();

  return (
    <>
    {impersonare && (
      <ImpersonationBanner
        targetEmail={impersonare.target_email}
        targetName={impersonare.target_name}
        adminEmail={impersonare.admin_email}
        expiresAt={impersonare.expires_at}
      />
    )}
    <div className="min-h-screen bg-[#F7F8FA] flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-md">
        <div className="flex justify-center mb-8">
          <Image src="/logo441x245.png" alt="Velos" width={140} height={78} className="h-10 w-auto" />
        </div>

        <div className="bg-white rounded-2xl border border-[#F3F4F6] shadow-sm p-8 text-center">
          <div className="h-16 w-16 rounded-full bg-amber-50 flex items-center justify-center mx-auto mb-5">
            <Clock className="h-8 w-8 text-amber-500" />
          </div>

          <h1 className="text-xl font-bold text-[#111318] mb-2">Abonamentul stației nu este activ</h1>

          <p className="text-sm text-[#6B7280] mb-6">
            {statie?.nume ? (
              <>
                Perioada de probă sau abonamentul stației{" "}
                <span className="font-medium text-[#374151]">{statie.nume}</span> s-a încheiat.
              </>
            ) : (
              <>Perioada de probă sau abonamentul stației s-a încheiat.</>
            )}{" "}
            Proprietarul stației trebuie să aleagă un plan din Setări → Abonament. Datele
            stației sunt păstrate, iar accesul tău revine automat după activare.
          </p>

          <form action={logoutAction}>
            <button
              type="submit"
              className="inline-flex items-center gap-2 border border-[#E5E7EB] hover:bg-[#F9FAFB] text-[#374151] text-sm font-medium px-6 py-2.5 rounded-lg transition-colors"
            >
              <LogOut className="h-4 w-4" />
              Deconectare
            </button>
          </form>
        </div>
      </div>
    </div>
    </>
  );
}
