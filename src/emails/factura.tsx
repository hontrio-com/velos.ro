import * as React from "react";
import { EmailLayout, H1, P, PrimaryButton, Divider, Muted, InfoRow } from "./layout";

interface Props {
  numeClient: string;
  serie: string;
  numar: string;
  descriere: string;
  suma: string;
  dataPlatii: string | null;
  /** Factura e atașată în PDF (altfel doar linkul către cont). */
  pdfAtasat: boolean;
  appUrl: string;
}

export function FacturaEmail({ numeClient, serie, numar, descriere, suma, dataPlatii, pdfAtasat, appUrl }: Props) {
  const prenume = numeClient.split(" ")[0] || numeClient;

  return (
    <EmailLayout preview={`Factura ${serie}-${numar} pentru plata ta pe Velos.ro`}>
      <H1>Factura ta Velos.ro</H1>
      <P>Salut, <strong>{prenume}</strong>!</P>
      <P>
        Îți mulțumim pentru plată.{" "}
        {pdfAtasat
          ? "Factura este atașată acestui email, în format PDF."
          : "Factura poate fi descărcată din contul tău, la Setări → Abonament → Facturi."}
      </P>

      <InfoRow label="Factura" value={`${serie}-${numar}`} />
      <InfoRow label="Serviciu" value={descriere} />
      <InfoRow label="Suma" value={suma} />
      {dataPlatii && <InfoRow label="Plătită pe" value={dataPlatii} />}

      <PrimaryButton href={`${appUrl}/setari/abonament#facturi`}>
        Vezi toate facturile
      </PrimaryButton>

      <Divider />

      <Muted>
        Plata a fost încasată online, cu cardul. Toate facturile tale sunt disponibile oricând
        în cont, la Setări → Abonament → Facturi.
      </Muted>
      <Muted>Ai întrebări despre factură? Scrie-ne la support@velos.ro.</Muted>
    </EmailLayout>
  );
}

export default FacturaEmail;
