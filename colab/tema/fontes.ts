// ColabSign: Inter (texto) e Outfit (títulos) servidas do próprio repo, como
// no ColabERP. Arquivos: @fontsource-variable/{inter,outfit} 5.3.0,
// subconjunto latin (cobre o português), eixo de peso 100–900. Licença OFL
// 1.1 em fontes/OFL-*.txt. Entra no layout raiz no lugar da Plus Jakarta Sans
// (colab/tema/ganchos.mjs).
import localFont from "next/font/local";

// --font-ui é o nome que o globals.css do SignuDoc lê no body.
const inter = localFont({
  display: "swap",
  src: "./fontes/inter-latin-wght-normal.woff2",
  variable: "--font-ui",
  weight: "100 900",
});

const outfit = localFont({
  display: "swap",
  src: "./fontes/outfit-latin-wght-normal.woff2",
  variable: "--font-titulo",
  weight: "100 900",
});

export const colabFontes = `${inter.variable} ${outfit.variable}`;
