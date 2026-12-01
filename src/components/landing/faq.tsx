"use client";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";

const FAQ_ITEMS = [
  {
    question: "Ce include perioada de probă de 30 de zile?",
    answer:
      "Timp de 30 de zile folosești gratuit platforma: programări online, CRM, remindere automate, rapoarte. Nu este necesar niciun card bancar. Perioada de probă nu include SMS-uri: le cumperi din cont, la 0,05 € / SMS, doar când ai nevoie, iar creditul cumpărat nu expiră.",
  },
  {
    question: "Ce se întâmplă după expirarea trial-ului?",
    answer:
      "La sfârșitul perioadei de trial, contul tău trece în starea inactivă. Nu se șterge nimic. Poți alege oricând un plan plătit și îți reia activitatea de unde ai lăsat-o, cu toate datele intacte.",
  },
  {
    question: "Cum funcționează SMS-urile cumpărate?",
    answer:
      "Cumperi pachete de SMS-uri direct din cont, cu cardul. În perioada de probă sunt singura sursă de SMS-uri; în planurile plătite se consumă după ce se termină cota lunară inclusă. SMS-urile cumpărate nu expiră.",
  },
  {
    question: "Pot gestiona mai multe stații ITP dintr-un singur cont?",
    answer:
      "Da, începând cu planul Pro poți adăuga până la 3 stații. Planul Enterprise permite stații nelimitate. Fiecare stație are clienții, programările și setările ei separate, dar le gestionezi din același dashboard.",
  },
  {
    question: "Datele clienților mei sunt în siguranță?",
    answer:
      "Toate datele sunt stocate pe servere securizate în Europa, conforme GDPR. Conexiunile sunt criptate SSL. Nu vindem sau partajăm datele tale cu terți. Ai control complet și poți exporta sau șterge datele oricând.",
  },
  {
    question: "Funcționează și pentru stații RAR sau alte tipuri de inspecții?",
    answer:
      "Platforma este construită cu accent pe ITP, dar funcționează pentru orice business care lucrează cu programări periodice și dorește să trimită remindere automate clienților. Templateurile SMS sunt complet personalizabile.",
  },
  {
    question: "Pot importa clienții pe care îi am deja?",
    answer:
      "Da. Poți importa clienții existenți printr-un fișier CSV cu câmpurile: nume, telefon, număr de înmatriculare și data expirării ITP. După import, platforma generează automat reminderele viitoare.",
  },
];

export default function LandingFaq() {
  return (
    <section id="faq" className="bg-[#F7F8FA] py-24 scroll-mt-16">
      <div className="max-w-3xl mx-auto px-6">
        <div className="text-center mb-14">
          <p className="text-sm font-semibold text-[#1877F2] uppercase tracking-widest mb-3">
            Întrebări frecvente
          </p>
          <h2 className="text-3xl sm:text-4xl font-bold text-[#0A0F1E] leading-tight mb-4">
            Ai întrebări?
            <br />
            <span className="text-[#6B7280]">Avem răspunsurile.</span>
          </h2>
        </div>

        <div className="bg-white border border-[#E5E7EB] rounded-2xl overflow-hidden divide-y divide-[#F3F4F6]">
          <Accordion multiple={false}>
            {FAQ_ITEMS.map((item, i) => (
              <AccordionItem key={i} value={String(i)} className="border-b-0 px-6">
                <AccordionTrigger className="py-5 text-sm font-semibold text-[#111318] hover:no-underline">
                  {item.question}
                </AccordionTrigger>
                <AccordionContent className="pb-5 text-sm text-[#6B7280] leading-relaxed">
                  {item.answer}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>

        <div className="text-center mt-10">
          <p className="text-sm text-[#6B7280]">
            Nu ai găsit răspunsul?{" "}
            <a href="mailto:contact@velos.ro" className="text-[#1877F2] hover:underline font-medium">
              Scrie-ne pe email
            </a>{" "}
            și îți răspundem în maxim 24 de ore.
          </p>
        </div>
      </div>
    </section>
  );
}
