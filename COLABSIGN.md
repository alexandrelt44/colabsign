# ColabSign

Fork do [SignuDoc](https://github.com/NYLLON-SOFTWARE/signudoc) (MIT) para
rodar nas VPS do Colaboratório, em Docker, fora da Vercel. Criado em
27/11/2026.

Regra do fork: **nada do código do upstream foi alterado no git.** Tudo o
que é nosso fica em arquivos novos (`colab/`, este arquivo e um workflow).
A tradução e o design system do ColabOS entram **na hora do build da
imagem**, numa cópia do código, por pontos de entrada conferidos (o build
para se o upstream mudar um deles). Assim a atualização do upstream não tem
conflito.

## Arquivos do fork

| Arquivo                                    | Para quê                                                                                                              |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| `COLABSIGN.md`                             | Este guia.                                                                                                            |
| `colab/Dockerfile`                         | Imagem Node 24: `npm ci`, `next build`, só dependências de produção no final.                                         |
| `colab/Dockerfile.dockerignore`            | O que fica fora da imagem (BuildKit lê este arquivo para o Dockerfile acima).                                         |
| `colab/docker-entrypoint.sh`               | `start` aplica as migrations (`node db/migrate.mjs`) e sobe o Next; `scheduler` roda o agendador.                     |
| `colab/scheduler.mjs`                      | Substitui os crons do `vercel.json`: limpeza diária e fila de webhooks.                                               |
| `colab/compose.yml`                        | App + Postgres 17 + agendador, app só em `127.0.0.1`.                                                                 |
| `colab/.env.example`                       | Variáveis do compose.                                                                                                 |
| `colab/brand/colabsign-logo.png`           | Logo (marca do ColabOS + "ColabSign") para subir em Settings › Organization.                                          |
| `colab/docs/webhook-payloads-exemplo.json` | Entregas reais de webhook do teste (para a T6).                                                                       |
| `colab/test/*`                             | Teste na vps-wp-old: compose extra (Dex, receptor de webhooks, e-mail capturado) e roteiros do Playwright.            |
| `colab/equipe/*`                           | Equipe do ColabOS: API de pessoas e trava de login de quem saiu (seção "Equipe do ColabOS").                                      |
| `colab/i18n/*`                             | Tradução para português do Brasil, aplicada no build da imagem (seção "Português").                                   |
| `colab/tema/*`                             | Design system do ColabOS (folha, fontes, casca, topo, e-mails), aplicado no build (seção "Design system do ColabOS"). |
| `.github/workflows/colab-image.yml`        | Constrói a imagem no PR e publica em `ghcr.io/alexandrelt44/colabsign` na main.                                       |

## Rodar em Docker

```sh
cp colab/.env.example colab/.env      # preencha; segredos com openssl rand -hex 32
docker compose -f colab/compose.yml --env-file colab/.env up -d --build
```

- **Banco:** Postgres 17 no serviço `db`, volume `db`. O app aplica as
  migrations novas a cada start (`npm run db:migrate`).
- **Arquivos:** PDFs, cópias seladas e certificados em disco, no volume
  `data` (`STORAGE_LOCAL_DIR=/data/storage`).
- **Endereço:** `APP_URL` é o endereço público em HTTPS. O app escuta em
  `127.0.0.1:${APP_PORT}`; o proxy da VPS (Caddy/Nginx) faz o HTTPS e manda
  `X-Forwarded-For`.
- **Segredos:** `BETTER_AUTH_SECRET` (sessões e a chave que cifra a chave do
  selo e os segredos dos webhooks: não pode mudar depois),
  `RETENTION_JOB_SECRET` (fecha `/api/internal/*`), `SETUP_TOKEN` (pedido no
  `/setup` do primeiro acesso), `POSTGRES_PASSWORD`.
- **Agendador** (serviço `scheduler`, mesma imagem): chama
  `/api/internal/retention` uma vez por dia (`RETENTION_AT_UTC`, padrão
  09:00 UTC, como no `vercel.json`) e `/api/internal/webhooks` a cada
  `WEBHOOKS_EVERY_MINUTES` (padrão 5), com o segredo. O backup diário do
  upstream (`/api/internal/backup`) só existe para Vercel Blob, então não é
  chamado: veja Backup.
- **Memória:** o app usou ~125 MB parado; o build pede até ~2,5 GB.

### Backup

Dois itens: o banco e o volume de arquivos. Exemplo diário na VPS:

```sh
docker compose -p colabsign exec -T db pg_dump -U colabsign -Fc colabsign > colabsign-$(date +%F).dump
docker run --rm -v colabsign_data:/data -v "$PWD":/b alpine tar czf /b/colabsign-data-$(date +%F).tgz -C /data storage
```

## Login pelo ColabAuth (WorkOS) via OIDC

O SignuDoc já tem SSO OIDC (`src/lib/auth/sso.ts`); basta configurar.

**No WorkOS de produção: já criado (27/11/2026, T1b).** App OAuth de
primeira parte "ColabSign (produção)" (`connect_app_01M8F6CT2REFDE3YA9K32MW3WK`),
igual ao do ColabTasks, com redirect
`https://sign.colaborato.rio/api/auth/callback/sso` (o comentário em
`sso.ts` fala em `/oauth2/callback/sso`, mas o caminho real é este). As
`SSO_*` prontas para o `.env` estão no Mac em
`~/.config/colabsign/workos-prod.env` (permissão 600). O AuthKit já aceita o
client e o redirect (o início do login responde 302 para a tela do
ColabAuth); o login completo só dá para provar com o DNS no ar.

**No `.env` do ColabSign:**

```sh
SSO_ISSUER=https://<domínio do AuthKit>   # o mesmo issuer do ColabTasks/ColabCRM
SSO_CLIENT_ID=...
SSO_CLIENT_SECRET=...
SSO_NAME=ColabAuth                        # o botão diz "Continue with ColabAuth"
# Depois que funcionar, desligar a senha (menos 1 ou 2 e-mails de emergência):
PASSWORD_SIGN_IN=off
PASSWORD_SIGN_IN_ALLOWED_EMAILS=<e-mail do admin>
```

Como funciona: quem entra pela primeira vez ganha conta conforme a regra de
cadastro (Settings › Organization › Who can create an account). **Só
membros:** o SignuDoc não tem convite de usuários, então a regra é
"domínios" com `colaborato.rio` e `desenro.la` (quem tem conta no WorkOS
de produção e e-mail desses domínios). Quem já tem conta com o mesmo e-mail entra nela,
**desde que o WorkOS mande `email_verified: true` no ID token** (o app exige;
conferir no primeiro login em produção). O SSO não passa pela verificação em
duas etapas do app: a do WorkOS vale. O issuer precisa ser `https://`
(só `127.0.0.1`/`localhost` podem ser `http`).

**Prova local:** na vps-wp-old usei o Dex como provedor OIDC de teste
(`colab/test/dex.yml`). A administradora criada com senha entrou pelo
botão "Continue with ColabAuth (teste)", voltou por
`/api/auth/callback/sso`, e a conta `sso` ficou ligada à conta existente
(`emailVerified: true`). Nada foi criado no WorkOS.

## E-mail

O SignuDoc manda e-mail só pelo Resend (`src/lib/services/email.ts`), ou
grava em disco com `EMAIL_DRIVER=capture` (só aceito quando `APP_URL` é
`127.0.0.1`/`localhost`). Convites, lembretes e a cópia final (com o PDF
selado e o certificado anexos) dependem disso.

| Opção                                                                 | O que precisa                                                                                                                                                                                                                    | Esforço                                                                                                               | Fork                                                                    |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| **Resend com domínio colaborato.rio** (recomendada)                   | Conta Resend, chave com permissão total, "Send email from" = `assinaturas@sign.colaborato.rio` em Settings › Organization. O app mostra e confere os registros DNS (SPF/DKIM) para pôr no Cloudflare. `RESEND_REGION=sa-east-1`. | ~30 min + propagação do DNS. Grátis até 100/dia e 3.000/mês (≈20 envelopes de 2 signatários por dia); Pro US$ 20/mês. | Sem mudança.                                                            |
| **Driver SMTP no fork** (serve Brevo, SES, Google Workspace, Mailpit) | `nodemailer`, um driver novo em `email.ts`, um estado novo em `email-status.ts` e na tela `organization-settings.tsx` (que hoje só conhece Resend), remetente sem a verificação automática de domínio, testes.                   | ~1 dia.                                                                                                               | Mexe em 3–4 arquivos centrais do upstream: conflito a cada atualização. |
| **Brevo**                                                             | Via SMTP (depende do driver acima) ou driver HTTP próprio (mesmo esforço, ainda mais específico). Domínio verificado no Brevo.                                                                                                   | ~1 dia + DNS. Grátis até 300/dia.                                                                                     | Igual ao SMTP.                                                          |

**Pronto para o Resend (T1b):** o compose passa `RESEND_FROM_EMAIL`
(remetente, padrão no `.env.example`: `ColabSign <assinar@colaborato.rio>`)
e `SUPPORT_EMAIL` (para onde vão as respostas; confirmar a caixa). Quando a
conta existir: criar a chave "Full access", verificar o domínio
`colaborato.rio` no Resend (registros SPF/DKIM no Cloudflare), pôr
`RESEND_API_KEY` no `.env`, subir e usar "Send test email" em Settings ›
Organization. Os textos dos e-mails já saem em português.

Decisão da T1: **não implementei o driver SMTP**, porque ele não fica
pequeno nem isolado (toca a tela e o estado do e-mail, não só o envio). O
Mailpit da vps-infra não entrega para fora, então não serve para produção.
Recomendo o Resend com o domínio colaborato.rio, que não muda o fork.

## API e webhooks

A API (`/api/v1`, chaves `sdk_…` em Settings › Organization › API keys) e
os webhooks (Settings › Organization › Webhooks, padrão Standard Webhooks,
segredo `whsec_…`) estão em `docs/api.md`. Pontos que importam para a T6:

- A chave age como a administradora que a criou. Para o Backoffice, criar
  uma conta de administrador própria ("Backoffice") e a chave nela.
- `POST /api/v1/envelopes` (multipart: `file` + `data` JSON) cria e envia
  numa chamada; `metadata` (até 2 KB) volta em todo evento: use o id da
  proposta. `Idempotency-Key` evita envelope duplicado.
- Eventos: `envelope.sent`, `signer.viewed`, `signer.signed`,
  `envelope.completed`, `envelope.declined`, `envelope.voided`,
  `envelope.expired`.
- Corpo: `{ type, timestamp, data: { envelope, owner, signer? } }`.
  `data.envelope` é o mesmo objeto da API. Em `envelope.completed`,
  `data.envelope.files.signed` e `.certificate` são caminhos da API para
  baixar o PDF selado e o certificado (com a chave).
- Cabeçalhos: `webhook-id` (`msg_…`, igual em toda nova tentativa: use para
  não processar duas vezes), `webhook-timestamp`, `webhook-signature`
  (`v1,<base64 HMAC-SHA256 de "{id}.{timestamp}.{corpo}">` com a chave em
  base64 depois de `whsec_`). Responder 2xx em até 10 s.
- Novas tentativas: 1 min, 5 min, 30 min, 2 h, 8 h, 24 h, 24 h; aqui elas
  saem pelo agendador. O que se perdeu pode ser relido em
  `GET /api/v1/webhook-deliveries?since=…`.
- A URL do webhook precisa ser `https://` e pública. Para o Backoffice na
  mesma VPS por rede interna (`http://backoffice:3000/...`) seria preciso
  `WEBHOOK_ALLOW_PRIVATE_URLS=1`; prefira o endereço HTTPS público.

Exemplos reais de cada evento: `colab/docs/webhook-payloads-exemplo.json`.

## Marca

O nome e o logo vêm das configurações (Configurações › Organização). As
cores, a fonte, a lateral e o ícone da aba vêm do tema do ColabOS (seção
"Design system do ColabOS"), que fixa o rosa: a "Cor da marca" das
configurações deixa de mudar o painel e as páginas públicas. O logo aparece
nas páginas públicas (login, assinatura) e no alto dos e-mails; a lateral do
painel desenha a marca do ColabOS com o nome "ColabSign" (como "ColabOS" e
"ColabERP" nas deles) e mostra o nome da organização numa caixa "Empresa"
logo abaixo, porque o logo tem texto escuro e a lateral é escura.

Valores em produção:

- Organization name: `ColabSign`.
- Logo: `colab/brand/colabsign-logo.png` (marca do ColabOS, quadrado rosa
  `#EC4899` com a grade 2×2, e "ColabSign" em Outfit 700).
- Brand color: `#BE185D` (cor das ações principais no protótipo do ColabOS).

O rodapé continua com "Powered by SignuDoc" e a tela "Check for updates"
aponta para o SignuDoc: é a licença/atribuição do upstream e ajuda a saber
quando atualizar.

## Pontos de atenção

- **Idioma:** a imagem sai em português (seção abaixo). Ainda em inglês:
  a documentação da API e as páginas /terms e /privacy do serviço
  hospedado (não usadas aqui). As telas de Configurações foram traduzidas
  no PRD-979 (`colab/i18n/pt-BR/configuracoes.json`, por arquivo).
- **Selo:** sem `SEAL_P12_BASE64`, o app cria um certificado autoassinado
  ("ColabSign document seal"). O PDF selado valida (`pdfsig`: "Signature is
  Valid"), mas leitores mostram "emissor desconhecido". Para selo confiável,
  um certificado de uma AC em `.p12` e, se quiser carimbo do tempo,
  `SEAL_TIMESTAMP_URL`.
- `BETTER_AUTH_SECRET` não pode mudar depois do primeiro uso.

## Teste na vps-wp-old (27/11/2026)

Tudo em `127.0.0.1`, dados fictícios, derrubado no fim:

```sh
docker compose -f colab/compose.yml -f colab/test/compose.test.yml \
  --env-file colab/test/test.env up -d --build
# navegador: contêiner mcr.microsoft.com/playwright:v1.49.1-noble em ws://127.0.0.1:3200
node colab/test/e2e/01-setup.mjs            # /setup: organização ColabSign + admin
node colab/test/e2e/02-marca.mjs            # logo + cor em Settings › Organization
node colab/test/e2e/03-sso.mjs              # login OIDC pelo Dex
node colab/test/e2e/04-chave-e-webhook.mjs  # chave de API + endpoint de webhook
node colab/test/e2e/05-pdf.mjs && colab/test/e2e/06-enviar-pela-api.sh
node colab/test/e2e/08-assinar.mjs bruno.ficticio@example.com contratante
ASSINAR_EM=390 node colab/test/e2e/08-assinar.mjs carla.ficticia@example.com contratada
colab/test/e2e/09-baixar-pela-api.sh        # PDF selado, certificado, eventos
node colab/test/e2e/11-telas.mjs            # capturas do painel e da tela de envio
```

(Os roteiros esperam o `playwright-core` 1.49 em `node_modules` ao lado e
o outbox do e-mail capturado em `/root/colabsign-test/outbox`.)

## Plano de deploy (quando o Alexandre aprovar)

1. Merge do PR na main: o workflow publica
   `ghcr.io/alexandrelt44/colabsign:<sha>`.
2. Na VPS de produção: pasta `/opt/colabsign` com `colab/compose.yml` e o
   `.env` (segredos novos, `APP_URL=https://sign.colaborato.rio`,
   `COLABSIGN_IMAGE=ghcr.io/alexandrelt44/colabsign:<sha>`, `SETUP_TOKEN`).
3. DNS `sign.colaborato.rio` + bloco no proxy da VPS para `127.0.0.1:3000`.
4. `docker compose up -d`; abrir `/setup` com o `SETUP_TOKEN`, criar a
   organização e o admin; aplicar a marca (seção Marca).
5. E-mail: Resend com o domínio (seção E-mail) e "Send test email".
6. WorkOS: o app já existe; copiar as `SSO_*` de
   `~/.config/colabsign/workos-prod.env` para o `.env`, testar o login,
   depois `PASSWORD_SIGN_IN=off`.
7. Conta "Backoffice" (admin), chave de API e webhook para o Backoffice (T6).
8. Backup diário (seção Backup).

## Português (pt-BR)

O SignuDoc não tem estrutura de idiomas. Para não alterar o upstream (e não
ter conflito a cada atualização), a tradução é aplicada **na hora do build
da imagem**, numa cópia do código: `colab/Dockerfile` roda
`node colab/i18n/aplicar.mjs` antes do `next build`. Nada muda no git.

- `colab/i18n/pt-BR/*.json`: glossário inglês → português. `por-arquivo.json`
  tem entradas que valem só num arquivo (palavras curtas que em outro lugar
  podem ser valores de código; uma entrada igual ao original impede a
  tradução naquele arquivo).
- `colab/i18n/trocas.mjs`: trocas exatas de trechos de código (datas em
  pt-BR no fuso `America/Sao_Paulo`, "(horário de Brasília)" no
  certificado, rótulos montados a partir de códigos internos, versão do
  aviso de documentos eletrônicos `2026-11-13-pt-BR`).
- `colab/i18n/escopo.json`: arquivos que o glossário percorre.
- `colab/i18n/ignorar.json`: textos em inglês que não aparecem para
  ninguém (logs, SQL, cabeçalhos de API).

O script lê cada arquivo com o parser do TypeScript e só troca texto de
tela: texto de JSX, atributos como title/label/placeholder e textos entre
aspas. Nunca troca texto usado em comparação (`===`, `case`, `.includes`),
chaves de objeto, tipos ou atributos técnicos; se algum texto do glossário
for comparado em qualquer lugar de `src/`, o build para. O build também
para se uma troca de `trocas.mjs` não for achada (o upstream mudou o
trecho), e a checagem de tipos do `next build` pega rótulos que viraram
tipos literais.

```sh
node colab/i18n/aplicar.mjs --check --faltando   # lista o que falta traduzir
node colab/i18n/aplicar.mjs --check --estrito    # falha se faltar (CI)
docker build -f colab/Dockerfile --build-arg COLAB_LANG=en .   # SignuDoc em inglês
```

A imagem também define `TZ=America/Sao_Paulo`. Inglês continua disponível
como imagem separada (`COLAB_LANG=en`); não dá para trocar de idioma por
usuário, porque o upstream não tem essa estrutura.

**Custo de manter:** a cada release do upstream, o CI (`colab-image.yml`)
roda a checagem estrita e o build. Frase nova ou alterada aparece na lista
do `--faltando`; acrescente no glossário (minutos por release, conforme o
tamanho da mudança). Nenhum arquivo do upstream foi tocado; a tradução
alcança 105 arquivos na cópia do build (com as Configurações e a casca do tema).

**Páginas legais do signatário** (aviso de privacidade, "Assinaturas
eletrônicas"): traduzidas com as referências ao GDPR trocadas pelas da LGPD
e a lista de provedores ajustada (servidor próprio + Resend). Precisam de
revisão jurídica; o ideal é pôr a política do Colaboratório em Settings ›
Organization (Privacy URL).

## Design system do ColabOS (PRD-979)

O ColabSign segue o design system do ColabOS, e não só a cor do botão e a
fonte: fundo creme e neutros de areia, lateral escura de 232 px com o item
atual em chip creme e a conta no rodapé, título da página em Outfit, campos
de 44 px, selos nos tons do ColabOS, um botão rosa por tela e e-mails com a
mesma marca. Fonte dos valores: `docs/design-system/` do
`alexandrelt44/colabtools` (`tokens.css` e `componentes.md`, commit
`2d9a48b`); cópia de referência em `colab/tema/referencia/tokens.css`.

Só o modo claro: o SignuDoc não tem modo escuro e o ColabOS ainda não tem
modo escuro de conteúdo.

### Como é feito

Como a tradução, **na hora do build**: `colab/Dockerfile` roda
`node colab/tema/aplicar.mjs` antes da tradução e do `next build`. Nada muda
no git. Os pontos de entrada no código do SignuDoc estão em
`colab/tema/ganchos.mjs`, de três tipos, e todos param o build se o
upstream mudar:

- **trocas**: trecho exato, achado o número de vezes esperado;
- **substituir**: o arquivo do upstream vira um reexport de um arquivo do
  fork, se o sha256 do original for o esperado;
- **copiar**: o arquivo do upstream é trocado por uma cópia do fork, com o
  mesmo cuidado do sha256.

| Gancho                                  | Tipo       | O que entra                                                                                                                   |
| --------------------------------------- | ---------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `src/app/layout.tsx`                    | trocas (4) | `colab/tema/colabos.css` depois do `globals.css`; Inter e Outfit locais (`fontes.ts`) no lugar da Plus Jakarta Sans do Google |
| `src/lib/services/email.ts`             | trocas (2) | O HTML de todo e-mail passa por `colab/tema/email.ts` (vale para o Resend e para o e-mail capturado do teste)                 |
| `src/components/layout/app-shell.tsx`   | substituir | `colab/tema/casca.tsx`: a casca do ColabOS, com as mesmas props                                                               |
| `src/components/shared/page-header.tsx` | substituir | `colab/tema/cabecalho.tsx`: rótulo, título em Outfit 34 (28 no celular), subtítulo e ações à direita                          |
| `src/app/icon.svg`                      | copiar     | `colab/tema/icone.svg`: a marca do ColabOS no ícone da aba                                                                    |

Os arquivos do fork:

| Arquivo                    | O que é                                                                                                                                                                                                                                                                                                                                                                                              |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `colab/tema/colabos.css`   | A folha, fora das camadas do Tailwind (ganha das utilidades sem disputa de especificidade). Quatro partes: tokens `--colab-*`; papéis do SignuDoc (`--page`, `--paper`, `--fg`, `--secondary`, `--accent`…) na areia e no rosa; peças do SignuDoc; casca do fork                                                                                                                                     |
| `colab/tema/fontes.ts`     | Inter (`--font-ui`, o nome que o `globals.css` já lê) e Outfit (`--font-titulo`) por `next/font/local`; arquivos e licenças OFL em `colab/tema/fontes/`                                                                                                                                                                                                                                              |
| `colab/tema/casca.tsx`     | Lateral de 232 px: marca do ColabOS com "ColabSign", caixa "Empresa" com o nome da organização, Documentos, Modelos, Novo documento e Configurações com ícones Lucide de 18 px, conta no rodapé ("Conectado como", avatar, nome, e-mail, "Sair"). Até 768 px: barra escura de 56 px e o menu em gaveta à esquerda (`min(300px, 86vw)`, véu 60%, Esc fecha). Mantém o aviso de e-mail não configurado |
| `colab/tema/cabecalho.tsx` | O topo de página do ColabOS no lugar do cartão branco do SignuDoc (Documentos, Modelos, Novo documento, Configurações)                                                                                                                                                                                                                                                                               |
| `colab/tema/email.ts`      | Moldura dos e-mails: fundo creme, cartão branco com borda de areia, Inter, links em `#9D174D`, rodapé em 13 px, e o link de ação (o primeiro parágrafo que é só um link) vira o botão rosa. Não muda texto nem links; o texto simples não passa por aqui                                                                                                                                             |
| `colab/tema/aplicar.mjs`   | Aplica os ganchos (`--check` só confere)                                                                                                                                                                                                                                                                                                                                                             |
| `colab/tema/tema.test.mjs` | Tokens iguais aos do design system, contraste AA dos pares usados, nenhum roxo fora da KATIA, ganchos casando e a moldura do e-mail. Roda no CI                                                                                                                                                                                                                                                      |

Decisões:

- **O rosa fica fixo.** Os papéis de cor usam `:root:root`, que ganha da
  regra que o SignuDoc monta com a "Cor da marca" das configurações: o painel
  usa `#BE185D` na ação, `#9D174D` no hover, em texto e em links,
  `#FDF2F8`/`#FCE7F3` nos fundos suaves. O roxo do SignuDoc sai de tudo,
  inclusive do hover do botão secundário (`#ddd8fb` fixo no upstream) e da
  cor do 2º signatário (agora `#0E7490`): **o roxo é só da KATIA**, que aqui
  aparece só no avatar da conta, como na lateral do ColabOS.
- **Texto terciário** em `#68635A` (entre o secundário `#5E5A52` e o
  apagado `#8A8478` do ColabOS, que não passa AA): 5,3:1 no creme.
- **Botões** do componente `Button` pelos atributos estáveis `data-slot`,
  `data-variant` e `data-size`: raio 10 (9 no compacto), 600; principal rosa;
  contorno neutro com borda `#D6CFC0`; secundário rosa-50 com texto rosa-800.
  Campos de 44 px, borda 1 px `#CFC6B4`, raio 8; busca idem, com a lupa.
- **Foco**: contorno de 2 px afastado 2 px, rosa no claro e rosa-300 na
  lateral; nunca só cor.
- **Cartões** (`.panel`, `Card`): brancos com borda de areia e raio 14; poços
  (`.well`) em creme e raio 12; selos de 24 px e 12 px 600 nos tons do
  ColabOS; segmentado com trilho `#E9E4D8` e botões de 40 px.
- **Títulos** (`h1`, `h2`, `h3`) em Outfit; pesos 800 do SignuDoc viram 700,
  e 700 vira 600, como no ColabOS.
- **Lista de documentos** continua em cartões com a miniatura do PDF (é o
  que o SignuDoc tem de melhor para achar um documento), agora nos tokens.
  O detalhe do envelope continua página, não gaveta.
- **Empresa sem lista** na lateral: a caixa do seletor de empresa do ColabOS
  mostra o nome da organização, sem abrir (o SignuDoc tem uma só). A marca e
  o rótulo acima do título dizem "ColabSign" (`colab/tema/produto.ts`).

### O que ficou de fora

- As telas internas do SignuDoc (detalhe do envelope, editor de campos,
  assinatura) mantêm a estrutura do upstream; mudaram cores, fonte, raios,
  campos, botões e selos.
- As sombras definidas no `@theme inline` do Tailwind (`shadow-sm` etc.) são
  embutidas nas utilidades e não leem variáveis; ficaram as do SignuDoc, que
  são suaves (`rgba(28,29,43,…)`, quase iguais ao escuro da marca).
- Telas da landing page e do serviço hospedado (não usadas aqui).

### Custo de manter

Cinco arquivos do upstream servem de gancho. Numa release que mexa num
deles, o CI ("ColabSign pt-BR") e o build param com a mensagem do gancho.
O que fazer:

- **troca não achada** (`layout.tsx`, `email.ts`): ajustar o trecho em
  `ganchos.mjs`;
- **sha256 diferente** (`app-shell.tsx`, `page-header.tsx`, `icon.svg`):
  ler o diff do upstream nesse arquivo, levar para `casca.tsx` ou
  `cabecalho.tsx` o que for comportamento novo (props, itens de menu,
  avisos) e atualizar o sha256.

Uma classe do SignuDoc renomeada (`.panel`, `.pill-*`, `.segmented`,
`.field-input`, `.btn-quiet`, `.notice-*`, `data-slot="button"`) não quebra
nada: aquela peça volta ao desenho do SignuDoc até a folha acompanhar.

### Como conferir

```sh
node colab/tema/aplicar.mjs --check
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test colab/tema/tema.test.mjs
```

Capturas 1440 e 390 ao lado do ColabOS: PR do PRD-979 e o roteiro
`colab/test/e2e/13-design-system.mjs` (painel, detalhe, envio, modelos,
configurações, menu do celular, login, assinatura e e-mails).

Para ver o tema rodando sem Docker, numa cópia do repo (nunca no checkout):

```sh
rsync -a --exclude node_modules --exclude .git ./ /tmp/colabsign-tema/
cd /tmp/colabsign-tema && npm ci
node colab/tema/aplicar.mjs && node colab/i18n/aplicar.mjs && npm run dev
```

## Equipe do ColabOS (PRD-1111)

A Equipe do ColabOS põe e tira pessoas de todos os apps de uma vez, pelo ColabAuth. O SignuDoc não tem convite nem API de pessoas: as rotas de admin pedem sessão. Por isso o fork ganha uma API própria e uma trava de login. Tudo fica em `colab/equipe/` e é aplicado no build por `colab/equipe/aplicar.mjs` (passo do `colab/Dockerfile`, depois da tradução).

**API** (`/api/colab/v1/people`): a chave de API precisa ser de um administrador. Use a chave "ColabOS (equipe)", com escopo `write`.

| Rota | O que faz |
|---|---|
| `GET ?email=` | A conta com aquele e-mail: `active`, `role`, `signedInWithSso`. Se não houver, 404 |
| `POST {email, name?, role?: admin\|user}` | Procura antes, sem diferenciar maiúsculas. Se a conta não existe, cria com o e-mail confirmado e sem senha (201): o 1º login pelo botão do ColabAuth cai nela, pela ligação de e-mail verificado do `sso.ts`. Quem saiu volta (200 `reactivated`). Quem já está fica como está (200 `noop`), com o papel que tem |
| `DELETE /{id}` | Tira a pessoa da equipe. A conta e os envelopes ficam. As sessões acabam, as chaves de API são revogadas e o admin volta a conta comum (a regra do app recusa o último admin e passa os registros adiante). O evento `sessions_revoked` entra na auditoria com `reason: colabos_removed`. Quem saiu ou não existe dá 404; a própria chave tentando sair dá 409 |

**Trava de login:**
- Quem está em `colab_removed_people` não ganha sessão nova, seja pelo SSO, por senha ou por 2FA. A trava é um `databaseHooks.session.create.before` do Better Auth (`colab/equipe/session-gate.ts`).
- É **o único trecho em arquivo do upstream:** 1 import e 2 linhas em `src/lib/auth/server.ts`, postos no build.
- A sessão que já estava no cache do cookie pode durar até 5 min depois da saída.

**Ganchos** (`colab/equipe/ganchos.mjs`):
- **Trocas** em `src/lib/auth/server.ts`.
- **Arquivos novos:**
  - as duas rotas, que só reexportam `colab/equipe/rotas/`;
  - a migration `db/migrations/20261129120000_colab_removed_people.sql`.
- O build para se uma troca não casar ou se o upstream criar um arquivo num desses caminhos.

**Teste que quebra se o upstream mudar:**
- O job "ColabSign equipe" (`.github/workflows/colab-image.yml`, com Postgres) aplica na cópia do CI e roda `colab/equipe/equipe.dbtest.ts`.
- O teste entra pelo `/sign-in/email` de verdade, tira a pessoa, confere que o login seguinte é recusado e que ela volta com o `POST`.
- Também cobre as rotas com chave de admin e de membro.

Para rodar fora do CI, numa cópia:

```sh
node colab/equipe/aplicar.mjs
E2E_DATABASE_URL=postgres://…/signudoc_e2e node --test --test-concurrency=1 colab/equipe/equipe.dbtest.ts
```

**Desfazer:**
- Pela API, `POST` com o e-mail de quem saiu.
- Na mão, `delete from colab_removed_people where user_id = '…'`. As chaves revogadas não voltam.
- Para tirar a função toda: imagem anterior. A tabela fica sem uso e não atrapalha.

## Atualizar do upstream

O upstream traz `.github/workflows/update-signudoc.yml`, que toda segunda
abre um PR com a release nova. Como o fork não muda arquivos do upstream, o
merge deve entrar limpo. Se uma release mexer num gancho do tema ou numa troca da
tradução, o check "ColabSign pt-BR" e o build param e dizem qual: ajuste
`colab/tema/ganchos.mjs` (ou `colab/i18n/trocas.mjs`) e confira a tela. Antes do merge: o check "ColabSign image" verde
(o Dockerfile ainda constrói) e uma subida rápida na vps-wp-old.
