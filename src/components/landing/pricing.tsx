"use client";

import { useState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const PLANS = [
  {
    name: "Trial",
    price: { monthly: 0, yearly: 0 },
    description: "Testezi toate funcțiile 30 de zile, fără risc.",
    duration: "30 de zile gratuit",
    features: [
      "SMS-uri la cerere: 0,05 €/SMS",
      "1 stație ITP",
      "Programări online",
      "CRM complet",
      "Rapoarte de bază",
      "Suport prin email",
    ],
    cta: "Începe gratuit",
    href: "/register",
    highlight: false,
  },
  {
    name: "Basic",
    price: { monthly: 149, yearly: 119 },
    description: "Pentru stațiile cu un singur punct de lucru.",
    duration: null,
    features: [
      "250 SMS-uri / lună",
      "1 stație ITP",
      "Programări online",
      "CRM complet",
      "Rapoarte de bază",
      "Suport prin email",
    ],
    cta: "Alege Basic",
    href: "/register?plan=basic",
    highlight: false,
  },
  {
    name: "Pro",
    price: { monthly: 249, yearly: 199 },
    description: "Cel mai ales de stațiile în creștere.",
    duration: null,
    features: [
      "500 SMS-uri / lună",
      "3 stații ITP",
      "Programări online",
      "CRM complet",
      "Rapoarte avansate",
      "Export PDF și CSV",
      "Suport prioritar",
    ],
    cta: "Alege Pro",
    href: "/register?plan=pro",
    highlight: true,
  },
  {
    name: "Enterprise",
    price: { monthly: 499, yearly: 399 },
    description: "Pentru rețele mari cu nevoi specifice.",
    duration: null,
    features: [
      "1000 SMS-uri / lună",
      "Stații nelimitate",
      "Programări online",
      "CRM complet",
      "Rapoarte avansate",
      "Export PDF și CSV",
      "Suport dedicat",
      "Onboarding personalizat",
    ],
    cta: "Alege Enterprise",
    // Nu există o pagină de contact: discuția pentru Enterprise pornește pe WhatsApp.
    href: "https://wa.me/40757941553?text=" + encodeURIComponent("Bună! Sunt interesat de planul Enterprise Velos."),
    highlight: false,
  },
];

export default function LandingPricing() {
  const [yearly, setYearly] = useState(false);

  return (
    <section id="preturi" className="bg-white py-24 scroll-mt-16">
      <div className="max-w-6xl mx-auto px-6">
        <div className="text-center max-w-2xl mx-auto mb-12">
          <p className="text-sm font-semibold text-[#1877F2] uppercase tracking-widest mb-3">
            Prețuri
          </p>
          <h2 className="text-3xl sm:text-4xl lg:text-5xl font-bold text-[#0A0F1E] leading-tight mb-5">
            Simplu și transparent.
            <br />
            <span className="text-[#6B7280]">Fără surprize.</span>
          </h2>
          <p className="text-lg text-[#6B7280] leading-relaxed">
            Începi cu 30 de zile gratuite, fără card bancar. În perioada de probă
            SMS-urile se cumpără la cerere; planurile plătite includ SMS-uri lunare.
          </p>
        </div>

        {/* Toggle */}
        <div className="flex items-center justify-center gap-3 mb-12">
          <span className={`text-sm font-medium ${!yearly ? "text-[#111318]" : "text-[#6B7280]"}`}>
            Lunar
          </span>
          <Switch
            checked={yearly}
            onCheckedChange={(checked) => setYearly(checked as boolean)}
          />
          <span className={`text-sm font-medium ${yearly ? "text-[#111318]" : "text-[#6B7280]"}`}>
            Anual
          </span>
          {yearly && (
            <Badge variant="secondary" className="text-[#059669] bg-[#059669]/10 border-0">
              Economisești ~20%
            </Badge>
          )}
        </div>

        {/* Plans */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5 pt-5">
          {PLANS.map((plan) => {
            const price = yearly ? plan.price.yearly : plan.price.monthly;
            return (
              <Card
                key={plan.name}
                className={cn(
                  "relative flex flex-col",
                  plan.highlight && "border-2 border-[#1877F2] shadow-lg"
                )}
              >
                <CardContent className={cn("flex flex-col flex-1 gap-5", plan.highlight ? "pt-4" : "pt-6")}>
                  {plan.highlight && (
                    <div className="flex justify-center">
                      <Badge className="px-3 py-1 text-xs font-bold">
                        Recomandat
                      </Badge>
                    </div>
                  )}
                  <div>
                    <h3 className="text-base font-bold text-[#111318] mb-1">{plan.name}</h3>
                    <p className="text-xs text-[#6B7280] leading-relaxed">{plan.description}</p>
                  </div>

                  <div>
                    {plan.duration ? (
                      <p className="text-2xl font-bold text-[#111318]">{plan.duration}</p>
                    ) : (
                      <div className="flex items-end gap-1">
                        <span className="text-3xl font-bold text-[#111318]">{price} lei</span>
                        <span className="text-sm text-[#6B7280] mb-1">/lună</span>
                      </div>
                    )}
                    {yearly && plan.price.monthly > 0 && (
                      <p className="text-xs text-[#6B7280] mt-0.5 line-through">
                        {plan.price.monthly} lei/lună
                      </p>
                    )}
                  </div>

                  <ul className="space-y-2.5 flex-1">
                    {plan.features.map((feature) => (
                      <li key={feature} className="flex items-start gap-2.5">
                        <Check className="h-4 w-4 mt-0.5 shrink-0 text-[#1877F2]" />
                        <span className="text-sm text-[#374151]">{feature}</span>
                      </li>
                    ))}
                  </ul>

                  <Link
                    href={plan.href}
                    className={cn(
                      buttonVariants({
                        variant: plan.highlight ? "default" : "outline",
                        size: "default",
                      }),
                      "w-full justify-center py-2.5 h-auto text-sm font-semibold"
                    )}
                  >
                    {plan.cta}
                  </Link>
                </CardContent>
              </Card>
            );
          })}
        </div>

        <p className="text-center text-sm text-[#6B7280] mt-8">
          Prețurile abonamentelor sunt în lei. SMS-urile cumpărate separat se
          plătesc în euro. Poți anula oricând.
        </p>
      </div>
    </section>
  );
}
