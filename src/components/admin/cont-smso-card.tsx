import { AlertTriangle, CheckCircle2, MessageSquare } from "lucide-react";
import { createServiceClient } from "@/lib/supabase/service";
import { fetchAll } from "@/lib/fetch-all";
import { citesteContSmso } from "@/lib/smso-cont";
import { analizeazaSms } from "@/lib/sms-utils";
import { MESAJ_TRIMITERE_AMANATA } from "@/lib/sms-disponibil-shared";

// Componentă de server (fără "use client"): citește contul SMSO și istoricul de
// trimiteri la fiecare deschidere a paginii /admin/sms.

const ZI_MS = 24 * 3600 * 1000;

function dataOra(iso: string): string {
  return new Date(iso).toLocaleString("ro-RO", {
    timeZone: "Europe/Bucharest",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** SMS-urile reușite de luna aceasta și segmentele lor (din coloana segmente sau din text). */
async function trimiseLunaAceasta(supabase: ReturnType<typeof createServiceClient>, luna: string) {
  const cuSegmente = await fetchAll<{ mesaj: string; segmente: number | null }>((from, to) =>
    supabase
      .from("mesaje")
      .select("mesaj, segmente")
      .eq("tip", "sms")
      .eq("status", "trimis")
      .gte("created_at", `${luna}T00:00:00Z`)
      .order("id", { ascending: true })
      .range(from, to)
  ).catch(() => null);

  // Fără migrația 015 coloana segmente lipsește: segmentele se calculează din text.
  const randuri =
    cuSegmente ??
    (await fetchAll<{ mesaj: string }>((from, to) =>
      supabase
        .from("mesaje")
        .select("mesaj")
        .eq("tip", "sms")
        .eq("status", "trimis")
        .gte("created_at", `${luna}T00:00:00Z`)
        .order("id", { ascending: true })
        .range(from, to)
    ).catch(() => [] as { mesaj: string }[]));

  let segmente = 0;
  for (const r of randuri as { mesaj: string; segmente?: number | null }[]) {
    // Mesajele vechi au fost trimise cu diacritice: le socotim cum le-a facturat operatorul.
    segmente += r.segmente ?? analizeazaSms(r.mesaj ?? "").segmenteFaraNormalizare;
  }
  return { mesaje: randuri.length, segmente };
}

export async function ContSmsoCard() {
  const supabase = createServiceClient();
  const acum = new Date().getTime();
  const luna = new Date().toISOString().substring(0, 7) + "-01";
  const deLa7Zile = new Date(acum - 7 * ZI_MS).toISOString();

  const [cont, { data: ultimul }, { count: refuzuri402 }, { count: amanate }, luniaAceasta, { data: ultim402 }] = await Promise.all([
    citesteContSmso(),
    supabase
      .from("mesaje")
      .select("created_at")
      .eq("tip", "sms")
      .eq("status", "trimis")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("remindere")
      .select("id", { count: "exact", head: true })
      .like("eroare", "SMSO 402%")
      .gte("created_at", deLa7Zile),
    supabase
      .from("remindere")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending")
      .eq("eroare", MESAJ_TRIMITERE_AMANATA),
    trimiseLunaAceasta(supabase, luna),
    supabase
      .from("remindere")
      .select("created_at")
      .like("eroare", "SMSO 402%")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const sender =
    cont.senders.find((s) => String(s.id) === cont.senderFolosit || s.name === cont.senderFolosit) ??
    cont.senders[0];
  const zileDeLaUltimul = ultimul?.created_at
    ? Math.floor((acum - new Date(ultimul.created_at).getTime()) / ZI_MS)
    : null;
  // Problema e actuală dacă așteaptă remindere amânate sau dacă după ultimul refuz
  // 402 nu a mai plecat niciun SMS (după o reîncărcare, alerta dispare la prima trimitere).
  const faraCredit =
    (amanate ?? 0) > 0 ||
    (!!ultim402?.created_at &&
      (!ultimul?.created_at || new Date(ultim402.created_at) > new Date(ultimul.created_at)));
  const inactiv = zileDeLaUltimul != null && zileDeLaUltimul >= 3;

  return (
    <div className="bg-white border border-[#F3F4F6] rounded-xl p-4 space-y-3">
      <div className="flex items-center gap-2">
        <MessageSquare className="h-4 w-4 text-[#1877F2]" />
        <p className="text-sm font-semibold text-[#111318]">Cont SMSO (furnizorul SMS al platformei)</p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div>
          <p className="text-[11px] text-[#6B7280]">Credit raportat de SMSO</p>
          <p className="text-lg font-bold text-[#111318]">
            {cont.credit != null ? cont.credit.toLocaleString("ro-RO") : "—"}
          </p>
        </div>
        <div>
          <p className="text-[11px] text-[#6B7280]">Preț per SMS (segment)</p>
          <p className="text-lg font-bold text-[#111318]">
            {sender?.pricePerMessage != null ? sender.pricePerMessage.toLocaleString("ro-RO") : "—"}
          </p>
          {sender && <p className="text-[10px] text-[#6B7280]">sender {sender.name} (id {sender.id})</p>}
        </div>
        <div>
          <p className="text-[11px] text-[#6B7280]">Ultimul SMS trimis cu succes</p>
          <p className="text-sm font-semibold text-[#111318]">
            {ultimul?.created_at ? dataOra(ultimul.created_at) : "niciunul"}
          </p>
          {zileDeLaUltimul != null && zileDeLaUltimul > 0 && (
            <p className="text-[10px] text-[#6B7280]">acum {zileDeLaUltimul} zile</p>
          )}
        </div>
        <div>
          <p className="text-[11px] text-[#6B7280]">Luna aceasta</p>
          <p className="text-sm font-semibold text-[#111318]">
            {luniaAceasta.mesaje.toLocaleString("ro-RO")} mesaje · {luniaAceasta.segmente.toLocaleString("ro-RO")} segmente
          </p>
          <p className="text-[10px] text-[#6B7280]">SMSO facturează pe segment</p>
        </div>
      </div>

      {faraCredit ? (
        <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
          <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
          <span>
            SMSO a refuzat trimiterea pentru credit insuficient (402)
            {(refuzuri402 ?? 0) > 0 ? ` de ${refuzuri402} ori în ultimele 7 zile` : ""}
            {(amanate ?? 0) > 0 ? `; ${amanate} remindere așteaptă în coadă` : ""}. Reîncarcă creditul din
            app.smso.ro — reminderele amânate pleacă la următoarea rulare (cele expirate se anulează).
          </span>
        </div>
      ) : inactiv ? (
        <div className="flex items-start gap-2 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-700">
          <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
          <span>Niciun SMS trimis cu succes de {zileDeLaUltimul} zile. Verifică reminderele și contul SMSO.</span>
        </div>
      ) : (
        <div className="flex items-center gap-2 text-xs text-[#059669]">
          <CheckCircle2 className="h-3.5 w-3.5" />
          Trimiterile funcționează.
        </div>
      )}

      {cont.eroare && <p className="text-[10px] text-red-600">Nu am putut citi contul SMSO: {cont.eroare}</p>}
      <p className="text-[10px] text-[#6B7280]">
        Creditul și prețul sunt afișate exact cum le raportează SMSO (unitatea nu e documentată în API).
      </p>
    </div>
  );
}
