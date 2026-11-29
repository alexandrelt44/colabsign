// ColabSign: confere a camada de tema do ColabOS (colab/tema).
//
//   node --test colab/tema/tema.test.mjs
//
// 1. Os tokens --colab-* da folha são os do design system (cópia de
//    referência em referencia/tokens.css, colabtools docs/design-system,
//    commit 2d9a48b).
// 2. Os pares de cor que a folha usa passam o contraste AA (4,5:1).
// 3. Os ganchos do upstream ainda casam (aplicar.mjs --check).
// 4. A moldura dos e-mails não muda texto nem links.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { colabEmailHtml } from "./email.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const folha = readFileSync(path.join(here, "colabos.css"), "utf8");
const referencia = readFileSync(
  path.join(here, "referencia/tokens.css"),
  "utf8",
);

/** As declarações --nome: valor do primeiro bloco `seletor { ... }`. */
function declaracoes(css, seletor) {
  const inicio = css.indexOf(`${seletor} {`);
  assert.ok(inicio >= 0, `bloco ${seletor} não achado`);
  const corpo = css.slice(inicio, css.indexOf("\n}", inicio));
  const mapa = new Map();
  for (const m of corpo.matchAll(/(--[\w-]+):\s*([^;]+);/g))
    mapa.set(m[1], m[2].trim());
  return mapa;
}

const tokensFolha = declaracoes(folha, ":root");
const tokensRef = declaracoes(referencia, ":root");
const papeis = declaracoes(folha, ":root:root");

test("os tokens --colab-* são os do design system", () => {
  // As famílias de fonte leem as variáveis do next/font; o resto é igual.
  const proprios = new Set(["--colab-fonte-titulo", "--colab-fonte-texto"]);
  let conferidos = 0;
  for (const [nome, valor] of tokensFolha) {
    if (proprios.has(nome)) continue;
    assert.ok(tokensRef.has(nome), `${nome} não existe no design system`);
    assert.equal(valor, tokensRef.get(nome), `${nome} difere do design system`);
    conferidos += 1;
  }
  assert.ok(conferidos > 80, `só ${conferidos} tokens conferidos`);
});

/** Resolve var(--x) pelos tokens da folha e devolve "#rrggbb". */
function cor(valor) {
  let v = valor;
  for (let i = 0; i < 5 && v.startsWith("var("); i += 1) {
    const nome = v.slice(4, -1).trim();
    v = papeis.get(nome) ?? tokensFolha.get(nome);
    assert.ok(v, `${valor} não resolve`);
  }
  assert.match(v, /^#[0-9a-f]{6}$/i, `${valor} não é uma cor sólida`);
  return v.toLowerCase();
}

function luminancia(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contraste(a, b) {
  const [x, y] = [luminancia(a), luminancia(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

const PARES = [
  ["texto no fundo", "var(--fg)", "var(--page)"],
  ["secundário no fundo", "var(--secondary)", "var(--page)"],
  ["secundário no cartão", "var(--secondary)", "#ffffff"],
  ["terciário no fundo", "var(--tertiary)", "var(--page)"],
  ["terciário no poço", "var(--tertiary)", "var(--surface)"],
  ["terciário no trilho", "var(--tertiary)", "var(--colab-areia-coluna)"],
  [
    "secundário no segmentado",
    "var(--colab-texto-suave)",
    "var(--colab-areia-segmento)",
  ],
  ["branco no botão principal", "#ffffff", "var(--accent)"],
  ["branco no hover do principal", "#ffffff", "var(--accent-hover)"],
  ["texto rosa no fundo suave", "var(--accent-ink)", "var(--accent-soft)"],
  [
    "texto rosa no hover suave",
    "var(--accent-ink)",
    "var(--accent-soft-hover)",
  ],
  ["link no fundo", "var(--colab-link)", "var(--page)"],
  ["ação no fundo (foco, links)", "var(--accent)", "var(--page)"],
  ["perigo", "var(--danger)", "var(--danger-soft)"],
  ["sucesso", "var(--success)", "var(--success-soft)"],
  ["aviso", "var(--warning)", "var(--warning-soft)"],
  ["aviso suave", "var(--colab-aviso-forte)", "var(--colab-aviso-fundo-suave)"],
  ["selo neutro", "var(--colab-neutro-texto)", "var(--colab-neutro-fundo)"],
  ["selo rosa", "var(--colab-rosa-800)", "var(--colab-rosa-50)"],
  ["item da lateral", "var(--colab-lateral-item)", "var(--colab-lateral)"],
  ["rótulo da lateral", "var(--colab-lateral-rotulo)", "var(--colab-lateral)"],
  [
    "e-mail na conta",
    "var(--colab-lateral-rotulo)",
    "var(--colab-lateral-superficie)",
  ],
  [
    "chip creme (item atual)",
    "var(--colab-lateral-ativo-texto)",
    "var(--colab-lateral-ativo-fundo)",
  ],
  ["iniciais no avatar", "#ffffff", "var(--colab-katia-600)"],
  ["signatário 1", "var(--signer-1)", "#ffffff"],
  ["signatário 2", "var(--signer-2)", "#ffffff"],
  ["signatário 3", "var(--signer-3)", "#ffffff"],
  ["signatário 4", "var(--signer-4)", "#ffffff"],
];

test("as famílias de fonte são declaradas no body", () => {
  // --font-ui/--font-titulo vêm das classes do next/font no <body>; no
  // :root o var() ficaria inválido e a fonte cairia na do sistema.
  assert.ok(!tokensFolha.has("--colab-fonte-texto"));
  assert.ok(!tokensFolha.has("--colab-fonte-titulo"));
  const bloco = folha.match(/\nbody \{([^}]*--colab-fonte-texto[^}]*)\}/);
  assert.ok(bloco, "bloco body com as famílias não achado");
  const body = new Map(
    [...bloco[1].matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [
      m[1],
      m[2].trim(),
    ]),
  );
  assert.match(body.get("--colab-fonte-texto") ?? "", /^var\(--font-ui\)/);
  assert.match(body.get("--colab-fonte-titulo") ?? "", /^var\(--font-titulo\)/);
});

test("contraste AA nos pares usados", () => {
  for (const [nome, frente, fundo] of PARES) {
    const razao = contraste(cor(frente), cor(fundo));
    assert.ok(razao >= 4.5, `${nome}: ${razao.toFixed(2)}:1`);
  }
});

test("sem roxo fora da KATIA", () => {
  // O roxo do SignuDoc (#5340d6 e tons) não pode sobrar nos papéis.
  for (const [nome, valor] of papeis) {
    assert.doesNotMatch(valor, /#(5340d6|4433b8|ece9fd|9333ea)/i, nome);
  }
  // O roxo da KATIA só no avatar da conta.
  const usos = [...folha.matchAll(/var\(--colab-katia-600\)/g)].length;
  assert.equal(usos, 1);
});

test("os ganchos do upstream casam", () => {
  const saida = execFileSync(
    process.execPath,
    [path.join(here, "aplicar.mjs"), "--check"],
    {
      encoding: "utf8",
    },
  );
  assert.match(saida, /conferido/);
});

test("a moldura do e-mail mantém texto e links e faz o botão", () => {
  const html = [
    "<p>Olá, Bruno,</p>",
    '<p><a href="https://sign.example/sign/abc?x=1&amp;y=2">Revise e assine o documento</a></p>',
    '<p>Outro <a href="https://sign.example/ajuda">link</a>.</p>',
    '<hr style="margin:24px 0;border:none;border-top:1px solid #e2e2e2;" />',
    '<p><a href="https://sign.example/signer-privacy">Aviso de privacidade</a></p>',
  ].join("");
  const saida = colabEmailHtml(html);
  assert.ok(saida);
  for (const trecho of [
    "Olá, Bruno,",
    'href="https://sign.example/sign/abc?x=1&amp;y=2"',
    "Revise e assine o documento",
    'href="https://sign.example/ajuda"',
    'href="https://sign.example/signer-privacy"',
  ]) {
    assert.ok(saida.includes(trecho), trecho);
  }
  // Um botão só (o primeiro link sozinho no parágrafo), rosa, e o link do
  // rodapé continua link.
  assert.equal([...saida.matchAll(/background-color:#BE185D/g)].length, 1);
  assert.doesNotMatch(saida, /<a [^>]*style="[^"]*"[^>]*style=/);
  assert.match(saida, /#F5F2EA/);
  assert.equal(colabEmailHtml(undefined), undefined);
});
