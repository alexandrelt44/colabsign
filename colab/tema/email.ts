// ColabSign: a moldura da marca do ColabOS nos e-mails.
//
// O SignuDoc monta o HTML de cada e-mail como parágrafos simples (<p>, <a>,
// <hr> do rodapé), sem estilo. No build, src/lib/services/email.ts passa a
// mandar o HTML por esta função (colab/tema/ganchos.mjs). Ela não muda o
// texto nem os links: só põe o fundo creme, o cartão branco, a fonte e as
// cores, e transforma o link de ação (um parágrafo que é só um link, como
// "Revisar e assinar o documento") no botão rosa. O texto simples do e-mail
// não passa por aqui.
//
// Estilos inline e tabelas, porque os programas de e-mail ignoram <style>
// e CSS moderno.

const FUNDO = "#F5F2EA";
const CARTAO = "#FFFFFF";
const BORDA = "#E2DCCE";
const TEXTO = "#1C1A17";
const SUAVE = "#5E5A52";
const ACAO = "#BE185D";
const LINK = "#9D174D";
const FONTE =
  "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

// O separador do rodapé, como email-legal-footer.ts escreve.
const HR_RODAPE =
  '<hr style="margin:24px 0;border:none;border-top:1px solid #e2e2e2;" />';

const ESTILO_P = `margin:0 0 16px;font-family:${FONTE};font-size:15px;line-height:1.55;color:${TEXTO};`;
const ESTILO_P_RODAPE = `margin:0;font-family:${FONTE};font-size:13px;line-height:1.5;color:${SUAVE};`;
const ESTILO_LINK = `color:${LINK};text-decoration:underline;`;
const ESTILO_BOTAO = [
  "display:inline-block",
  `background-color:${ACAO}`,
  "color:#FFFFFF",
  `font-family:${FONTE}`,
  "font-size:15px",
  "font-weight:600",
  "line-height:20px",
  "padding:12px 20px",
  "border-radius:10px",
  "text-decoration:none",
].join(";");

function estilizarTrecho(html: string, rodape: boolean): string {
  let botaoFeito = rodape;

  return (
    html
      // O primeiro parágrafo que é só um link vira o botão principal.
      .replace(
        /<p><a href="([^"]*)">([^<]*)<\/a><\/p>/g,
        (trecho, href: string, texto: string) => {
          if (botaoFeito) {
            return trecho;
          }
          botaoFeito = true;
          return `<p style="margin:8px 0 24px;"><a style="${ESTILO_BOTAO}" href="${href}">${texto}</a></p>`;
        },
      )
      .replaceAll("<p>", `<p style="${rodape ? ESTILO_P_RODAPE : ESTILO_P}">`)
      .replace(/<a href="/g, `<a style="${ESTILO_LINK}" href="`)
  );
}

/** O HTML do SignuDoc dentro da moldura do ColabOS; sem HTML, nada muda. */
export function colabEmailHtml(html: string | undefined): string | undefined {
  if (!html) {
    return html;
  }

  const [corpo, ...resto] = html.split(HR_RODAPE);
  const rodape = resto.join(HR_RODAPE);
  const conteudo = [
    estilizarTrecho(corpo, false),
    rodape
      ? `<hr style="margin:24px 0;border:none;border-top:1px solid ${BORDA};" />${estilizarTrecho(rodape, true)}`
      : "",
  ].join("");

  return [
    "<!doctype html>",
    '<html><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /></head>',
    `<body style="margin:0;padding:0;background-color:${FUNDO};">`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${FUNDO};">`,
    '<tr><td align="center" style="padding:32px 16px;">',
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background-color:${CARTAO};border:1px solid ${BORDA};border-radius:12px;">`,
    `<tr><td style="padding:32px 28px;font-family:${FONTE};font-size:15px;line-height:1.55;color:${TEXTO};">`,
    conteudo,
    "</td></tr></table>",
    "</td></tr></table>",
    "</body></html>",
  ].join("");
}
