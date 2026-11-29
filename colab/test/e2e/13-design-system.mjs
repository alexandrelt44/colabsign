// Capturas do design system do ColabOS (PRD-979), em 1440 e 390: painel,
// detalhe do envelope, envio (rascunho), modelos, configurações, menu do
// celular, login, assinatura pública e os e-mails. Precisa dos envelopes
// fictícios já enviados (06-enviar-pela-api.sh ou outro) e da chave de API.
import { readFileSync, readdirSync } from "node:fs";
import {
  OUT,
  OUTBOX,
  SITE,
  connect,
  newPage,
  shot,
  signInWithPassword,
} from "./lib.mjs";

const DIR = `${OUT}/design-system`;
const key = readFileSync(
  `${process.env.TESTE_DIR || "/root/colabsign-test"}/secrets/api-key`,
  "utf8",
).trim();
const api = (path, init = {}) =>
  fetch(`${SITE}/api/v1${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${key}`, ...(init.headers || {}) },
  }).then((r) => r.json());

// Um rascunho para a tela de envio.
const form = new FormData();
form.append(
  "file",
  new Blob([readFileSync(`${OUT}/contrato-teste.pdf`)], {
    type: "application/pdf",
  }),
  "contrato-teste.pdf",
);
form.append(
  "data",
  JSON.stringify({
    title: "Proposta Mercado Bom Preço (rascunho)",
    signers: [
      {
        ref: "a",
        name: "Gabriela Fictícia",
        email: "gabriela.ficticia@example.com",
      },
      { ref: "b", name: "Carla Fictícia", email: "carla.ficticia@example.com" },
    ],
    fields: [
      {
        signer: "a",
        type: "signature",
        page: 1,
        x: 0.08,
        y: 0.62,
        width: 0.36,
        height: 0.06,
      },
      {
        signer: "b",
        type: "signature",
        page: 1,
        x: 0.55,
        y: 0.62,
        width: 0.36,
        height: 0.06,
      },
    ],
  }),
);
const draft = await api("/envelopes", { method: "POST", body: form });
const lista = await api("/envelopes?limit=50");
const envelopes = lista.data ?? lista.envelopes ?? lista;
const concluido = envelopes.find((e) => e.status === "completed");
const enviado = envelopes.find(
  (e) => e.status === "sent" || e.status === "in_progress",
);

// Um convite ainda não assinado, para a página pública.
const convite = readdirSync(OUTBOX)
  .filter((f) => f.endsWith(".json"))
  .sort()
  .map((f) => JSON.parse(readFileSync(`${OUTBOX}/${f}`, "utf8")))
  .filter((m) => m.template === "signing_invitation")
  .find((m) => m.to?.[0] === "diego.exemplo@example.com");
const linkConvite = convite?.text?.match(/https?:\/\/\S+\/sign\/\S+/)?.[0];
const conclusao = readdirSync(OUTBOX)
  .filter((f) => f.endsWith(".json"))
  .sort()
  .map((f) => JSON.parse(readFileSync(`${OUTBOX}/${f}`, "utf8")))
  .filter(
    (m) =>
      m.template === "completion_notification" ||
      m.template === "signer_completion_copy",
  )
  .at(-1);

const browser = await connect();

for (const largura of [1440, 390]) {
  const altura = largura === 390 ? 844 : 900;
  const { page, context } = await newPage(browser, largura, altura);
  await signInWithPassword(page);
  const telas = [
    ["painel", "/dashboard"],
    ["detalhe-concluido", concluido ? `/envelopes/${concluido.id}` : null],
    ["detalhe-enviado", enviado ? `/envelopes/${enviado.id}` : null],
    ["envio-revisao", draft?.id ? `/envelopes/${draft.id}/review` : null],
    ["envio-signatarios", draft?.id ? `/envelopes/${draft.id}/signers` : null],
    ["novo", "/envelopes/new"],
    ["modelos", "/templates"],
    ["configuracoes", "/settings"],
  ];
  for (const [nome, rota] of telas) {
    if (!rota) {
      console.log(`[pulei] ${nome}`);
      continue;
    }
    await page.goto(`${SITE}${rota}`);
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(800);
    await page.screenshot({
      path: `${DIR}-${nome}-${largura}.png`,
      fullPage: false,
    });
    console.log(`[shot] ${nome}-${largura}`);
  }
  if (largura === 390) {
    await page.goto(`${SITE}/dashboard`);
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: /menu/i }).first().click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${DIR}-menu-${largura}.png` });
    console.log(`[shot] menu-${largura}`);
  }
  await context.close();

  // Sem sessão: login e a página pública de assinatura.
  const anon = await newPage(browser, largura, altura);
  await anon.page.goto(`${SITE}/login`);
  await anon.page.waitForLoadState("networkidle");
  await anon.page.screenshot({ path: `${DIR}-login-${largura}.png` });
  if (linkConvite) {
    await anon.page.goto(linkConvite.replace(/^https?:\/\/[^/]+/, SITE));
    await anon.page.waitForLoadState("networkidle");
    await anon.page.waitForTimeout(1500);
    await anon.page.screenshot({ path: `${DIR}-assinatura-${largura}.png` });
    console.log(`[shot] assinatura-${largura}`);
  }
  for (const [nome, msg] of [
    ["email-convite", convite],
    ["email-concluido", conclusao],
  ]) {
    if (!msg?.html) continue;
    await anon.page.setContent(msg.html);
    await anon.page.screenshot({
      path: `${DIR}-${nome}-${largura}.png`,
      fullPage: true,
    });
    console.log(`[shot] ${nome}-${largura}`);
  }
  await anon.context.close();
}

await browser.close();
void shot;
