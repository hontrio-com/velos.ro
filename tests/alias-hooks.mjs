// Rezolvă „@/x/y” către src/x/y.ts (sau .tsx / index.ts).
const SRC = new URL("../src/", import.meta.url).href;

export async function resolve(specifier, context, next) {
  if (specifier.startsWith("@/")) {
    for (const ext of [".ts", ".tsx", "/index.ts"]) {
      try {
        return await next(SRC + specifier.slice(2) + ext, context);
      } catch {
        // încearcă următoarea extensie
      }
    }
  }
  return next(specifier, context);
}
