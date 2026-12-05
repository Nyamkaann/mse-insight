/// <reference types="astro/client" />

interface ImportMetaEnv {
  readonly PUBLIC_QUOTES_URL?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
