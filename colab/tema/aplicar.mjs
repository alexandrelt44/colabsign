#!/usr/bin/env node
// ColabSign: aplica o tema do ColabOS na hora do build.
//
// Como a tradução (colab/i18n), roda na cópia do código dentro do Docker,
// antes do `next build`, e não grava nada no git. Os pontos de entrada estão
// em ganchos.mjs; a folha, a casca e o resto em colab/tema/.
//
// O build para se o upstream mudou um gancho: troca não achada (ou achada
// um número diferente de vezes) ou arquivo substituído com outro sha256.
//
// Uso:
//   node colab/tema/aplicar.mjs            # aplica no lugar (só no Docker!)
//   node colab/tema/aplicar.mjs --check    # confere sem gravar (CI)
//   --root DIR   outra raiz (padrão: a raiz do repo)

import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { copiar, substituir, trocas } from "./ganchos.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const check = args.includes("--check");
const rootIndex = args.indexOf("--root");
const root =
  rootIndex >= 0
    ? path.resolve(args[rootIndex + 1])
    : path.resolve(here, "../..");

const erros = [];
const gravar = new Map();

function sha256(texto) {
  return createHash("sha256").update(texto).digest("hex");
}

function contar(texto, trecho) {
  let n = 0;
  for (
    let i = texto.indexOf(trecho);
    i >= 0;
    i = texto.indexOf(trecho, i + trecho.length)
  )
    n += 1;
  return n;
}

// Caminho de import de `de` (arquivo do upstream) até `para` (do fork), sem
// extensão, sempre começando com ./ ou ../.
function importRelativo(de, para) {
  let rel = path.relative(path.dirname(de), para).split(path.sep).join("/");
  rel = rel.replace(/\.(tsx?|mjs)$/, "");
  return rel.startsWith(".") ? rel : `./${rel}`;
}

for (const [rel, lista] of Object.entries(trocas)) {
  const arquivo = path.join(root, rel);
  let texto = await readFile(arquivo, "utf8");
  for (const [i, [de, para, vezes = 1]] of lista.entries()) {
    const n = contar(texto, de);
    if (n !== vezes) {
      erros.push(
        `${rel}: troca ${i + 1} achada ${n} vez(es), esperado ${vezes}:\n  ${JSON.stringify(de.slice(0, 120))}`,
      );
      continue;
    }
    texto = texto.split(de).join(para);
  }
  gravar.set(arquivo, texto);
}

for (const [rel, { sha256: esperado, por, exporta }] of Object.entries(
  substituir,
)) {
  const arquivo = path.join(root, rel);
  const atual = sha256(await readFile(arquivo, "utf8"));
  if (atual !== esperado) {
    erros.push(
      `${rel}: o upstream mudou este arquivo (sha256 ${atual}). Confira se ${por} precisa acompanhar e atualize o sha256 em colab/tema/ganchos.mjs.`,
    );
    continue;
  }
  const destino = importRelativo(rel, por);
  gravar.set(
    arquivo,
    `// ColabSign: substituído no build por ${por} (colab/tema/aplicar.mjs).\nexport { ${exporta.join(", ")} } from "${destino}";\n`,
  );
}

for (const [rel, { sha256: esperado, de }] of Object.entries(copiar)) {
  const arquivo = path.join(root, rel);
  const atual = sha256(await readFile(arquivo));
  if (atual !== esperado) {
    erros.push(
      `${rel}: o upstream mudou este arquivo (sha256 ${atual}). Confira e atualize colab/tema/ganchos.mjs.`,
    );
    continue;
  }
  gravar.set(arquivo, await readFile(path.join(root, de), "utf8"));
}

if (erros.length) {
  console.error(
    `tema: ${erros.length} gancho(s) do upstream mudaram:\n- ${erros.join("\n- ")}`,
  );
  process.exit(1);
}

if (!check) {
  for (const [arquivo, texto] of gravar) await writeFile(arquivo, texto);
}

const total =
  Object.values(trocas).reduce((n, lista) => n + lista.length, 0) +
  Object.keys(substituir).length +
  Object.keys(copiar).length;
console.log(
  `tema: ColabOS ${check ? "conferido" : "aplicado"}: ${total} ganchos em ${gravar.size} arquivos.`,
);
