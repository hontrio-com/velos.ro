// Încărcat cu „node --import ./tests/alias.mjs”: importurile „@/...” ale proiectului
// se rezolvă către src/ (ca în tsconfig), pentru testele unitare rulate direct în Node.
import { register } from "node:module";

register("./alias-hooks.mjs", import.meta.url);
