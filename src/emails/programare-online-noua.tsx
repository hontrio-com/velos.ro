import * as React from "react";
import { EmailLayout, H1, P, Divider, Muted, InfoRow, AlertBox, PrimaryButton } from "./layout";

interface Props {
  numeStatie: string;
  numeClient: string;
  telefonClient: string;
  emailClient?: string;
  nrInmatriculare: string;
  marcaModel?: string;
  dataFormatata: string;
  ora: string;
  observatii?: string;
  clientNou: boolean;
  /** Numărul de înmatriculare era deja în CRM (poate la alt client). */
  vehiculExistent: boolean;
  linkProgramari: string;
}

/** Notificarea pentru stație: o programare nouă făcută de un client din pagina publică. */
export function ProgramareOnlineNouaEmail({
  numeStatie,
  numeClient,
  telefonClient,
  emailClient,
  nrInmatriculare,
  marcaModel,
  dataFormatata,
  ora,
  observatii,
  clientNou,
  vehiculExistent,
  linkProgramari,
}: Props) {
  return (
    <EmailLayout preview={`Programare online nouă: ${nrInmatriculare}, ${dataFormatata} la ${ora}`}>
      <H1>Programare online nouă</H1>
      <P>
        Un client s-a programat din pagina publică a stației <strong>{numeStatie}</strong>. Programarea apare deja în
        calendar.
      </P>

      <div
        style={{
          backgroundColor: "#F7F8FA",
          borderRadius: 10,
          padding: "16px 20px",
          margin: "16px 0",
          border: "1px solid #F3F4F6",
        }}
      >
        <InfoRow label="Data" value={dataFormatata} />
        <InfoRow label="Ora" value={ora} />
        <InfoRow label="Client" value={`${numeClient}${clientNou ? " (client nou)" : ""}`} />
        <InfoRow label="Telefon" value={telefonClient} />
        {emailClient && <InfoRow label="Email" value={emailClient} />}
        <InfoRow
          label="Vehicul"
          value={`${nrInmatriculare}${marcaModel ? ` — ${marcaModel}` : ""}${vehiculExistent ? " (deja în CRM)" : ""}`}
        />
      </div>

      {observatii && (
        <AlertBox color="#374151" bg="#F9FAFB" border="#E5E7EB">
          <strong>Observațiile clientului:</strong> {observatii}
        </AlertBox>
      )}

      <PrimaryButton href={linkProgramari}>Vezi programările</PrimaryButton>

      <Divider />
      <Muted>
        Datele au fost introduse de client în formularul public, fără verificare. Dacă programarea pare falsă, o poți
        anula din calendar. Programările online se pot opri oricând din Setări → Stație → Program.
      </Muted>
    </EmailLayout>
  );
}

export default ProgramareOnlineNouaEmail;
