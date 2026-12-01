/** Datele personale probabile (telefoane, emailuri, CNP-uri) scoase dintr-un mesaj de eroare. */
export function curataMesaj(text: string): string {
  return text
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, "[email]")
    .replace(/\+?\d[\d\s.-]{5,}\d/g, "[număr]")
    .slice(0, 300);
}
