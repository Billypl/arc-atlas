// Wartości, które do strony wstawia budowanie.
interface ImportMetaEnv {
  /** nazwy plików z assets/models bez rozszerzenia (assets-plugin.ts) */
  readonly MODEL_FILES: string[];
  /** 1: build z mapą łupu */
  readonly VITE_LOOT?: string;
}
