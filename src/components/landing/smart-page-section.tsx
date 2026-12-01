import Link from "next/link";
import {
  Search,
  CalendarCheck,
  ImageIcon,
  MapPin,
  Wrench,
  Clock,
  ArrowRight,
  CheckCircle2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { BookingMockup } from "@/components/landing/booking-mockup";

const FEATURES = [
  {
    icon: Search,
    title: "Optimizat SEO",
    description:
      "Pagina ta apare pe Google când cineva caută \"ITP\" + orașul tău. Clienți noi, fără publicitate plătită.",
  },
  {
    icon: CalendarCheck,
    title: "Calendar sincronizat",
    description:
      "Clienții se programează direct din pagină. Rezervările apar instant în platformă, fără dubluri.",
  },
  {
    icon: ImageIcon,
    title: "Galerie foto",
    description:
      "Prezintă stația ta cu imagini. Clienții văd spațiul înainte să vină și capătă încredere.",
  },
  {
    icon: Wrench,
    title: "Servicii și prețuri",
    description:
      "Lista completă: ITP auto, ITP moto, service, înlocuire piese. Fiecare cu prețul afișat.",
  },
  {
    icon: MapPin,
    title: "Locație interactivă",
    description:
      "Un click deschide direct Google Maps sau Waze cu ruta către tine. Fără să caute adresa manual.",
  },
  {
    icon: Clock,
    title: "Program de lucru",
    description:
      "Clienții știu exact când ești deschis, inclusiv sâmbăta și duminica. Fără apeluri inutile.",
  },
];

export default function LandingSmartPage() {
  return (
    <section className="bg-white py-24">
      <div className="max-w-6xl mx-auto px-6">

        {/* Header */}
        <div className="text-center max-w-2xl mx-auto mb-16">
          <Badge
            variant="outline"
            className="text-[#0891B2] border-[#A5F3FC] bg-[#ECFEFF] px-4 py-1 rounded-full text-xs font-semibold tracking-wide h-auto mb-4"
          >
            Funcție exclusivă
          </Badge>
          <h2 className="text-3xl sm:text-4xl lg:text-5xl font-bold text-[#0A0F1E] leading-tight mb-5">
            Mini-site-ul tău ITP,
            <br />
            <span className="text-[#0891B2]">gata în 5 minute.</span>
          </h2>
          <p className="text-lg text-[#6B7280] leading-relaxed">
            Fiecare stație primește automat o pagină de prezentare completă, cu URL propriu
            și optimizată pentru Google. Clienții te găsesc, citesc, și se programează direct.
            Tu nu faci nimic.
          </p>
        </div>

        {/* Main content: mockup + features */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center mb-16">

          {/* Interactive booking mockup */}
          <div className="order-2 lg:order-1">
            <BookingMockup />
            <p className="text-xs text-center text-[#6B7280] mt-3">
              Demo interactiv. Pagina ta va arăta similar, personalizată cu datele stației tale.
            </p>
          </div>

          {/* Feature list */}
          <div className="order-1 lg:order-2 space-y-5">
            {FEATURES.map((f, i) => {
              const Icon = f.icon;
              return (
                <div key={i} className="flex items-start gap-4">
                  <div className="h-9 w-9 rounded-xl bg-[#ECFEFF] flex items-center justify-center shrink-0 mt-0.5">
                    <Icon className="h-4 w-4 text-[#0891B2]" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-[#111318] mb-1">{f.title}</h4>
                    <p className="text-sm text-[#6B7280] leading-relaxed">{f.description}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Bottom proof bar */}
        <div className="border border-[#E5E7EB] rounded-2xl bg-[#F9FAFB] px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-6">
          <div className="flex flex-col sm:flex-row items-center gap-6 text-sm">
            {[
              "URL propriu: velos.ro/itp/numele-statiei",
              "Optimizat pentru mobile",
              "Fără costuri suplimentare",
            ].map((item) => (
              <div key={item} className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-[#059669] shrink-0" />
                <span className="text-[#374151] font-medium text-sm">{item}</span>
              </div>
            ))}
          </div>
          <Link
            href="/register"
            className={cn(
              buttonVariants({ size: "lg" }),
              "gap-2 px-7 h-11 shrink-0"
            )}
          >
            Creează pagina ta
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

      </div>
    </section>
  );
}
