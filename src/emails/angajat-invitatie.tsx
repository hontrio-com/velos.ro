import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Preview,
  Section,
  Text,
} from "@react-email/components";
import * as React from "react";

interface Props {
  numeAngajat: string;
  numeStatie: string;
  email: string;
  /** Link de unică folosință pentru alegerea parolei. */
  linkParola: string;
  permisiuni: string[];
  appUrl: string;
}

export function AngajatInvitatieEmail({
  numeAngajat,
  numeStatie,
  email,
  linkParola,
  permisiuni,
  appUrl,
}: Props) {
  return (
    <Html>
      <Head />
      <Preview>Ai primit acces pe Velos.ro — {numeStatie}</Preview>
      <Body style={main}>
        <Container style={container}>
          <Section style={headerSection}>
            <Text style={brand}>Velos.ro</Text>
          </Section>

          <Section style={content}>
            <Heading style={heading}>Bun venit pe Velos.ro!</Heading>
            <Text style={para}>
              Salut <strong>{numeAngajat}</strong>,
            </Text>
            <Text style={para}>
              Ai primit acces ca angajat pe platforma <strong>{numeStatie}</strong>.
              Contul tău este <strong>{email}</strong>; alege-ți acum parola.
            </Text>

            <Text style={para}>
              Vei avea acces la secțiunile: <strong>{permisiuni.join(", ")}</strong>.
            </Text>

            <Button href={linkParola} style={button}>
              Alege-ți parola
            </Button>

            <Text style={warning}>
              Linkul e valabil o oră și funcționează o singură dată. Dacă a expirat, intră pe{" "}
              {appUrl}/forgot-password și folosește „Am uitat parola” cu adresa de mai sus.
            </Text>
          </Section>

          <Hr style={hr} />
          <Text style={footer}>Velos.ro — Platformă gestionare ITP</Text>
        </Container>
      </Body>
    </Html>
  );
}

const main = {
  backgroundColor: "#F7F8FA",
  fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
};

const container = {
  maxWidth: "520px",
  margin: "0 auto",
  padding: "24px 16px",
};

const headerSection = {
  backgroundColor: "#1877F2",
  borderRadius: "12px 12px 0 0",
  padding: "20px 24px",
};

const brand = {
  color: "#ffffff",
  fontSize: "20px",
  fontWeight: "700",
  margin: "0",
};

const content = {
  backgroundColor: "#ffffff",
  padding: "24px",
  borderRadius: "0 0 12px 12px",
  border: "1px solid #E5E7EB",
  borderTop: "none",
};

const heading = {
  color: "#111318",
  fontSize: "20px",
  fontWeight: "700",
  margin: "0 0 16px",
};

const para = {
  color: "#374151",
  fontSize: "14px",
  lineHeight: "1.6",
  margin: "0 0 12px",
};

const button = {
  backgroundColor: "#1877F2",
  borderRadius: "8px",
  color: "#ffffff",
  display: "block",
  fontSize: "14px",
  fontWeight: "600",
  padding: "12px 24px",
  textAlign: "center" as const,
  textDecoration: "none",
  margin: "20px 0",
};

const warning = {
  color: "#9CA3AF",
  fontSize: "12px",
  margin: "0",
};

const hr = {
  borderColor: "#E5E7EB",
  margin: "20px 0 12px",
};

const footer = {
  color: "#9CA3AF",
  fontSize: "12px",
  textAlign: "center" as const,
  margin: "0",
};
