// ColabSign: os pontos em que o tema do ColabOS entra no código do SignuDoc.
//
// Nada disto muda o git: colab/tema/aplicar.mjs aplica na cópia que vai ser
// compilada, dentro do Docker, antes da tradução (colab/i18n). Se o upstream
// mudar um destes trechos, o build para e avisa qual (ver COLABSIGN.md,
// "Design system do ColabOS").
//
// Dois tipos:
// - trocas: [trecho original, trecho novo, vezes]. O original precisa ser
//   achado exatamente o número de vezes indicado (padrão 1).
// - substituir: o arquivo inteiro do upstream vira um reexport de um arquivo
//   do fork. O sha256 do original é conferido: se o upstream mudou o
//   arquivo, o build para, para alguém conferir se o do fork precisa
//   acompanhar (props novas, comportamento novo).

export const trocas = {
  // Folha do tema e fontes Inter/Outfit locais no layout raiz. Sem
  // next/font/google, o build também deixa de buscar fonte na internet.
  "src/app/layout.tsx": [
    [
      'import { Plus_Jakarta_Sans } from "next/font/google";\n',
      'import { colabFontes } from "../../colab/tema/fontes";\n',
    ],
    [
      `const plusJakartaSans = Plus_Jakarta_Sans({
  display: "swap",
  subsets: ["latin"],
  variable: "--font-ui",
  weight: ["400", "500", "600", "700", "800"],
});
`,
      "",
    ],
    [
      'import "./globals.css";\n',
      'import "./globals.css";\nimport "../../colab/tema/colabos.css";\n',
    ],
    [
      "className={`${plusJakartaSans.variable} antialiased`}",
      "className={`${colabFontes} antialiased`}",
    ],
  ],

  // E-mails: o HTML de todo envio passa pela moldura da marca
  // (colab/tema/email.ts). Vale para o Resend e para o e-mail capturado
  // do teste, que usam a mesma função.
  "src/lib/services/email.ts": [
    [
      'import { CAPTURED_MESSAGE_ID_PREFIX } from "./captured-email.ts";\n',
      'import { CAPTURED_MESSAGE_ID_PREFIX } from "./captured-email.ts";\nimport { colabEmailHtml } from "../../../colab/tema/email.ts";\n',
    ],
    [
      "    html: message.htmlBody,\n",
      "    html: colabEmailHtml(message.htmlBody),\n",
    ],
  ],
};

export const substituir = {
  // A casca: lateral escura de 232 px, menu em gaveta no celular.
  "src/components/layout/app-shell.tsx": {
    sha256: "b99a4dfd6dd63166550c62439941c6218a62a311be5104c66ddcdaf0b68404a3",
    por: "colab/tema/casca.tsx",
    exporta: ["AppShell"],
  },
  // O topo da página: rótulo, título em Outfit e as ações à direita.
  "src/components/shared/page-header.tsx": {
    sha256: "7e9673fdb8f37955305cce36a4aae4ad00fa58cf4a12109a0661331398ec8f47",
    por: "colab/tema/cabecalho.tsx",
    exporta: ["PageHeader"],
  },
};

// Arquivos que o fork troca inteiros por uma cópia sua (o sha256 do
// original também é conferido).
export const copiar = {
  // Ícone da aba: a marca do ColabOS (quadrado rosa com a grade 2×2).
  "src/app/icon.svg": {
    sha256: "7b9cf761549e68e5af0daf9b7224bd3416eb878c5b6e35eea7016dd79dc26ac9",
    de: "colab/tema/icone.svg",
  },
};
