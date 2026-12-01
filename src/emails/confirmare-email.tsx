import * as React from "react";
import { EmailLayout, H1, P, PrimaryButton, Divider, Muted, AlertBox } from "./layout";

interface Props {
  numeComplet: string;
  confirmareUrl: string;
  /**
   * Contul exista deja, neconfirmat (reînregistrare sau retrimiterea linkului): linkul
   * confirmă adresa și cere alegerea parolei, ca parola s-o stabilească doar cine
   * deține căsuța de email.
   */
  alegeParola?: boolean;
}

/** Confirmarea adresei de email la crearea contului (înainte de prima autentificare). */
export function ConfirmareEmail({ numeComplet, confirmareUrl, alegeParola = false }: Props) {
  const prenume = numeComplet?.split(" ")[0] || "acolo";

  return (
    <EmailLayout preview="Confirmă adresa de email ca să intri în contul Velos.ro">
      <H1>{alegeParola ? "Confirmă adresa și alege parola" : "Confirmă adresa de email"}</H1>
      <P>
        Salut, <strong>{prenume}</strong>!
      </P>
      {alegeParola ? (
        <P>
          Contul Velos.ro pentru această adresă nu a fost confirmat încă. Din linkul de mai jos confirmi că adresa
          îți aparține și îți alegi parola (poate fi aceeași pe care ai ales-o la înregistrare).
        </P>
      ) : (
        <P>
          Mai ai un singur pas până la perioada de probă de 30 de zile: confirmă că adresa aceasta îți aparține.
        </P>
      )}

      <PrimaryButton href={confirmareUrl}>
        {alegeParola ? "Confirmă și alege parola" : "Confirmă și intră în cont"}
      </PrimaryButton>

      <AlertBox color="#92400E" bg="#FFFBEB" border="#FDE68A">
        Linkul este valabil <strong>60 de minute</strong> și funcționează o singură dată. Dacă a expirat, cere
        altul din pagina de autentificare.
      </AlertBox>

      <Divider />

      <Muted>Dacă nu ți-ai creat un cont pe Velos.ro, ignoră acest email: contul nu va fi activat.</Muted>
    </EmailLayout>
  );
}

export default ConfirmareEmail;
