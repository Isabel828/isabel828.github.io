// Puxa a descrição da vaga a partir do link. O navegador não deixa um site ler outro direto,
// então o app usa o leitor de páginas gratuito da Jina (r.jina.ai): só o link vai para lá, nunca o currículo.
// Sites que pedem login (como o LinkedIn) não deixam ler: aí a pessoa cola o texto, como sempre.

export const LEITOR = "https://r.jina.ai/";
const TEMPO_MS = 30000;

const LOGIN = /fa[cç]a (o )?login|entre (na sua conta|para ver)|sign in to|log in to|join linkedin|crie (sua|uma) conta para|verify you are human|captcha|access denied|acesso negado|enable javascript/i;
const RUIDO = /^(cookies?|aceitar( todos)?|accept( all)?|menu|entrar|login|cadastre-se|compartilhar|share|voltar|back|pular para o conte[uú]do|skip to content|política de privacidade|termos de uso|©.*|todos os direitos reservados.*)$/i;

/** Tira a marcação do texto que o leitor devolve e fica só com o que a pessoa leria na página. */
export function limparTextoDaPagina(bruto = "") {
  let titulo = "";
  const linhas = [];
  let corpo = false;
  for (const original of String(bruto).split(/\r?\n/)) {
    const l = original.trim();
    if (!corpo) {
      const t = l.match(/^Title:\s*(.+)$/);
      if (t) { titulo = t[1].trim(); continue; }
      if (/^(URL Source|Published Time|Warning|Number of Pages):/.test(l)) continue;
      if (/^Markdown Content:/.test(l)) { corpo = true; continue; }
    }
    const texto = l
      .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/^#{1,6}\s*/, "")
      .replace(/^[-*_]{3,}$/, "")
      .replace(/\*\*|__/g, "")
      .replace(/^\s*[*+]\s+/, "- ")
      .replace(/\s+/g, " ")
      .trim();
    if (!texto) { if (linhas.at(-1) !== "") linhas.push(""); continue; }
    if (RUIDO.test(texto) || (/cookie/i.test(texto) && texto.length < 160)) continue;
    linhas.push(texto);
  }
  const texto = linhas.join("\n").replace(/^\n+/, "").replace(/\n{3,}/g, "\n\n").trim().slice(0, 15000);
  return { titulo, texto };
}

/** A página veio sem a vaga: login, verificação de robô ou quase nada de texto. */
export function pareceBloqueada(texto = "") {
  const t = texto.trim();
  if (t.length < 250) return true;
  return t.length < 1500 && LOGIN.test(t);
}

export function linkValido(url = "") {
  try { const u = new URL(url.trim()); return u.protocol === "https:" || u.protocol === "http:"; } catch { return false; }
}

/**
 * Lê a vaga do link. Devolve { texto, titulo } ou lança Error com uma mensagem para a pessoa.
 * fetch é injetável para os testes.
 */
export async function lerVagaDoLink(url, { buscar = globalThis.fetch, sinal } = {}) {
  if (!linkValido(url)) throw new Error("Esse link não parece válido. Ele deve começar com https://");
  const controle = new AbortController();
  const tempo = setTimeout(() => controle.abort(), TEMPO_MS);
  sinal?.addEventListener("abort", () => controle.abort());
  let resposta;
  try {
    resposta = await buscar(LEITOR + url.trim(), { signal: controle.signal });
  } catch (erro) {
    throw new Error(erro?.name === "AbortError" ? "A página demorou demais para responder. Cole o texto da vaga." : "Sem conexão para ler o link agora. Cole o texto da vaga.");
  } finally { clearTimeout(tempo); }
  if (resposta.status === 429) throw new Error("Muitas leituras seguidas. Espere um minuto e tente de novo, ou cole o texto.");
  if (!resposta.ok) throw new Error("Não consegui abrir essa página. Cole o texto da vaga.");
  const { titulo, texto } = limparTextoDaPagina(await resposta.text());
  if (pareceBloqueada(texto)) throw new Error("Esse site pede login ou não deixa ler a vaga de fora (o LinkedIn é assim). Abra a vaga, copie o texto e cole abaixo.");
  const comTitulo = titulo && !texto.toLowerCase().startsWith(titulo.toLowerCase().slice(0, 30)) ? `${titulo}\n${texto}` : texto;
  return { titulo, texto: comTitulo };
}
