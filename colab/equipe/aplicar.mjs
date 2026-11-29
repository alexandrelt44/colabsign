#!/usr/bin/env node
// ColabSign: aplica a Equipe do ColabOS (PRD-1111) na hora do build.
//
// Roda na cópia do código dentro do Docker (e no job "ColabSign equipe" do
// CI), antes do `next build`, e não grava nada no git. Para se um trecho do
// upstream mudou (troca achada um número diferente de vezes) ou se o
// upstream criou um arquivo num caminho que o fork usa.
//
// Uso:
//   node colab/equipe/aplicar.mjs            # aplica no lugar (só no Docker/CI!)
//   node colab/equipe/aplicar.mjs --check    # confere sem gravar
//   --root DIR   outra raiz (padrão: a raiz do repo)

import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { novos, trocas } from "./ganchos.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const check = args.includes("--check");
const rootIndex = args.indexOf("--root");
const root =
  rootIndex >= 0 ? path.resolve(args[rootIndex + 1]) : path.resolve(here, "../..");

const erros = [];
const gravar = new Map();

function contar(texto, trecho) {
  let n = 0;
  for (let i = texto.indexOf(trecho); i >= 0; i = texto.indexOf(trecho, i + trecho.length)) n += 1;
  return n;
}

for (const [rel, lista] of Object.entries(trocas)) {
  const arquivo = path.join(root, rel);
  let texto = await readFile(arquivo, "utf8");
  if (texto.includes("colabDatabaseHooks")) {
    erros.push(`${rel}: já aplicado (rode numa cópia limpa)`);
    continue;
  }
  for (const [i, [de, para, vezes = 1]] of lista.entries()) {
    const n = contar(texto, de);
    if (n !== vezes) {
      erros.push(`${rel}: troca ${i + 1} achada ${n} vez(es), esperado ${vezes}:\n  ${JSON.stringify(de.slice(0, 120))}`);
      continue;
    }
    texto = texto.split(de).join(para);
  }
  gravar.set(arquivo, texto);
}

for (const [rel, conteudo] of Object.entries(novos)) {
  const arquivo = path.join(root, rel);
  if (existsSync(arquivo)) {
    erros.push(`${rel}: o upstream já tem este arquivo; o fork precisa de outro caminho`);
    continue;
  }
  gravar.set(
    arquivo,
    typeof conteudo === "string"
      ? `// ColabSign: criado no build por colab/equipe/aplicar.mjs.\n${conteudo}`
      : await readFile(path.join(root, conteudo.de), "utf8"),
  );
}

if (erros.length) {
  console.error(`equipe: ${erros.length} gancho(s) do upstream mudaram:\n- ${erros.join("\n- ")}`);
  process.exit(1);
}

if (!check) {
  for (const [arquivo, texto] of gravar) {
    await mkdir(path.dirname(arquivo), { recursive: true });
    await writeFile(arquivo, texto);
  }
}

console.log(`equipe: Equipe do ColabOS ${check ? "conferida" : "aplicada"}: ${gravar.size} arquivos.`);
