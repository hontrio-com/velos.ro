import { MessageSquare, CalendarCheck, Users, BarChart3, Building2, Zap, Globe } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

const FEATURES = [
  {
    icon: MessageSquare,
    color: "#1877F2",
    bg: "#EFF6FF",
    title: "SMS Remindere Automate",
    description:
      "Clientul tău nu va uita niciodată că ITP-ul îi expiră. Velos trimite automat un SMS personalizat cu numele lui și numărul de înmatriculare la 30, 15 și 7 zile înainte de expirare. El reacționează, se programează și revine la tine.",
    tag: "Cel mai folosit",
  },
  {
    icon: Globe,
    color: "#0891B2",
    bg: "#ECFEFF",
    title: "ITP Smart Page",
    description:
      "Fiecare stație primește un mini-site complet, optimizat SEO, cu URL propriu. Conține: calendar de programări sincronizat în timp real cu platforma, galerie foto, listă servicii cu prețuri, locație interactivă cu deschidere directă în Google Maps și Waze, program de lucru și date de contact. Clienții te găsesc pe Google și se programează instant.",
    tag: "Mini-site inclus",
  },
  {
    icon: CalendarCheck,
    color: "#059669",
    bg: "#ECFDF5",
    title: "Programări Online",
    description:
      "Clienții se programează de pe telefon în 30 de secunde, direct din pagina ta Smart Page sau din linkul trimis prin SMS. Tu primești notificare instantanee și calendarul se actualizează automat.",
    tag: "Fără costuri extra",
  },
  {
    icon: Users,
    color: "#7C3AED",
    bg: "#F5F3FF",
    title: "CRM Complet",
    description:
      "Istoricul fiecărui client: vehicule, toate programările, conversații SMS, note interne. Tot ce ai nevoie să știi despre un client este la un click distanță, oricând.",
    tag: "Import CSV inclus",
  },
  {
    icon: BarChart3,
    color: "#EA580C",
    bg: "#FFF7ED",
    title: "Rapoarte și Statistici",
    description:
      "Venituri per angajat, rata de revenire a clienților, SMS-uri trimise. Decizii de business bazate pe date reale, nu pe estimări sau intuiție.",
    tag: "Export PDF și CSV",
  },
  {
    icon: Building2,
    color: "#6D28D9",
    bg: "#F5F3FF",
    title: "Gestionare Multi-Stații",
    description:
      "Ai mai multe locații? Controlezi toate stațiile dintr-un singur cont. Echipe și date separate pentru fiecare locație, un singur dashboard pentru tine.",
    tag: "Dashboard centralizat",
  },
  {
    icon: Zap,
    color: "#D97706",
    bg: "#FFFBEB",
    title: "Automatizare Totală",
    description:
      "Configurezi o singură dată: template-uri SMS, orele de trimitere, planul de remindere. De atunci, platforma lucrează complet autonom. Zero efort zilnic din partea ta.",
    tag: "Setup o singură dată",
  },
];

export default function LandingFeatures() {
  return (
    <section id="functii" className="bg-[#F7F8FA] py-24 scroll-mt-16">
      <div className="max-w-6xl mx-auto px-6">
        <div className="text-center max-w-2xl mx-auto mb-16">
          <p className="text-sm font-semibold text-[#1877F2] uppercase tracking-widest mb-3">
            Funcții
          </p>
          <h2 className="text-3xl sm:text-4xl lg:text-5xl font-bold text-[#0A0F1E] leading-tight mb-5">
            Tot ce ai nevoie
            <br />
            <span className="text-[#6B7280]">într-un singur loc.</span>
          </h2>
          <p className="text-lg text-[#6B7280] leading-relaxed">
            Velos nu este un simplu tool de SMS-uri. Este platforma completă care
            transformă modul în care îți gestionezi stația ITP.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {FEATURES.map((f, i) => {
            const Icon = f.icon;
            return (
              <Card key={i} className="bg-white hover:shadow-md transition-shadow duration-200">
                <CardContent className="pt-6 flex flex-col gap-4">
                  <div
                    className="h-11 w-11 rounded-xl flex items-center justify-center shrink-0"
                    style={{ backgroundColor: f.bg }}
                  >
                    <Icon className="h-5 w-5" style={{ color: f.color }} />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-[#111318] mb-2">{f.title}</h3>
                    <p className="text-sm text-[#6B7280] leading-relaxed">{f.description}</p>
                  </div>
                  <Badge
                    variant="secondary"
                    className="w-fit text-xs"
                    style={{ backgroundColor: f.bg, color: f.color }}
                  >
                    {f.tag}
                  </Badge>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>
    </section>
  );
}
