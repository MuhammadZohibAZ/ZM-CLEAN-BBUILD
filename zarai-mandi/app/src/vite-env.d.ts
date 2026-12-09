/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_MARKET_API_URL?: string;
  /** "false" hides the Paddy 1509 updates version switcher (demo feature; on when unset). */
  readonly VITE_SHOW_UPDATES_VARIANT_SWITCHER?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
