// Análise opcional com IA (Gemini), usando a chave da própria pessoa, guardada só no aparelho.
import { normalizar, anonimizar } from "./motor.js";

export const MODELOS_PADRAO = { gemini: "gemini-3.8-flash", claude: "claude-haiku-5-5", groq: "openai/gpt-oss-20b", openai: "gpt-5.4-mini", openrouter: "openrouter/free" };
export const MODELO_PADRAO = MODELOS_PADRAO.gemini;

export function montarPedido(vaga, curriculo, reconhecidas) {
  return `Você ajuda uma pessoa a se candidatar a uma vaga. Use SOMENTE fatos que estão no currículo. Nunca invente experiência, empresa, número ou resultado.

Responda apenas com JSON neste formato:
{
  "resumo": "resumo profissional em primeira pessoa, até 4 frases, adaptado à vaga, só com fatos do currículo",
  "requisitos_extras": [
    {"requisito": "requisito da vaga que não está na lista abaixo", "atendido": true, "trecho": "trecho copiado exatamente do currículo que mostra isso, ou vazio"}
  ],
  "dicas": ["até 3 ajustes no currículo para esta vaga, usando o que a pessoa já fez"]
}

Competências já analisadas (não repita em requisitos_extras): ${reconhecidas.join(", ") || "nenhuma"}

VAGA:
${vaga}

CURRÍCULO:
${curriculo}`;
}

/** Confere a resposta: formato, tamanho e se cada trecho citado existe mesmo no currículo. */
export function validarRespostaIA(bruto, curriculo) {
  let dados = bruto;
  if (typeof bruto === "string") {
    const limpo = bruto.replace(/^```(?:json)?\s*|\s*```$/g, "").trim();
    try { dados = JSON.parse(limpo); } catch { return null; }
  }
  if (!dados || typeof dados !== "object") return null;
  const cv = normalizar(curriculo).replace(/\s+/g, " ");
  const resumo = typeof dados.resumo === "string" ? dados.resumo.trim().slice(0, 800) : "";
  const extras = (Array.isArray(dados.requisitos_extras) ? dados.requisitos_extras : [])
    .filter((r) => r && typeof r.requisito === "string" && r.requisito.trim())
    .slice(0, 10)
    .map((r) => {
      const trecho = typeof r.trecho === "string" ? r.trecho.trim() : "";
      const confere = trecho.length >= 4 && cv.includes(normalizar(trecho).replace(/\s+/g, " "));
      // Só conta como atendido se o trecho citado estiver de fato no currículo.
      return { requisito: r.requisito.trim().slice(0, 120), atendido: Boolean(r.atendido) && confere, trecho: confere ? trecho : "" };
    });
  const dicas = (Array.isArray(dados.dicas) ? dados.dicas : []).filter((d) => typeof d === "string" && d.trim()).slice(0, 3).map((d) => d.trim());
  if (!resumo && !extras.length && !dicas.length) return null;
  return { resumo, extras, dicas };
}

// Sem limite, um pedido pode ficar parado para sempre se a IA ou a internet travarem.
export const TEMPO_LIMITE_MS = 60000;

/** fetch com tempo limite e com cancelamento pela pessoa (sinal). */
async function pedir(url, opcoes, sinal) {
  const controle = new AbortController();
  let estourou = false;
  const relogio = setTimeout(() => { estourou = true; controle.abort(); }, TEMPO_LIMITE_MS);
  const cancelar = () => controle.abort();
  sinal?.addEventListener("abort", cancelar);
  try {
    return await fetch(url, { ...opcoes, signal: controle.signal });
  } catch (erro) {
    if (sinal?.aborted) { const e = new Error("Cancelado."); e.name = "Cancelado"; throw e; }
    if (estourou) throw new Error(`A IA não respondeu em ${TEMPO_LIMITE_MS / 1000} segundos. Tente de novo; se continuar, troque o modelo ou o provedor em Ajustes.`);
    throw erro;
  } finally {
    clearTimeout(relogio);
    sinal?.removeEventListener("abort", cancelar);
  }
}

function mensagemDeErro(status, msg) {
  if (status === 401 || status === 403 || (status === 400 && /api key|x-api-key|authentication/i.test(msg))) return "Chave inválida. Confira a chave nos Ajustes.";
  if (status === 429) return "Limite da IA atingido. Tente de novo mais tarde.";
  if (status === 404) return "Modelo não encontrado. Confira o nome do modelo nos Ajustes.";
  if (status === 400 && /credit|billing|balance/i.test(msg)) return "Sem créditos na conta da API. Confira o saldo no site do provedor.";
  return `A IA não respondeu (erro ${status}).`;
}

async function chamarGemini({ chave, modelo, texto, json, sinal }) {
  const resposta = await pedir(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo || MODELOS_PADRAO.gemini)}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": chave },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: texto }] }],
        generationConfig: json ? { responseMimeType: "application/json", temperature: 0.2 } : { temperature: 0.4 },
      }),
    },
    sinal,
  );
  if (!resposta.ok) {
    const erro = await resposta.json().catch(() => ({}));
    throw new Error(mensagemDeErro(resposta.status, erro?.error?.message || ""));
  }
  const dados = await resposta.json();
  return dados?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
}

async function chamarClaude({ chave, modelo, texto, json, sinal }) {
  const resposta = await pedir("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": chave,
      "anthropic-version": "2023-06-01",
      // A chave é da própria pessoa e fica só no aparelho dela.
      "anthropic-dangerous-direct-browser-access": "true",
    },
    body: JSON.stringify({
      model: modelo || MODELOS_PADRAO.claude,
      max_tokens: 2000,
      temperature: json ? 0.2 : 0.4,
      messages: [{ role: "user", content: json ? `${texto}\n\nResponda apenas com o JSON, sem texto antes ou depois.` : texto }],
    }),
  }, sinal);
  if (!resposta.ok) {
    const erro = await resposta.json().catch(() => ({}));
    throw new Error(mensagemDeErro(resposta.status, erro?.error?.message || ""));
  }
  const dados = await resposta.json();
  return (dados?.content || []).filter((c) => c.type === "text").map((c) => c.text).join("");
}

async function chamarGroq({ chave, modelo, texto, json, sinal }) {
  const resposta = await pedir("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${chave}` },
    body: JSON.stringify({
      model: modelo || MODELOS_PADRAO.groq,
      temperature: json ? 0.2 : 0.4,
      messages: [{ role: "user", content: texto }],
      ...(json ? { response_format: { type: "json_object" } } : {}),
    }),
  }, sinal);
  if (!resposta.ok) {
    const erro = await resposta.json().catch(() => ({}));
    throw new Error(mensagemDeErro(resposta.status, erro?.error?.message || ""));
  }
  const dados = await resposta.json();
  return dados?.choices?.[0]?.message?.content || "";
}

/** OpenAI (ChatGPT) e OpenRouter usam o mesmo formato de pedido. */
async function chamarCompativel({ url, chave, modelo, texto, json, formatoJson = true, extras = {}, sinal }) {
  const resposta = await pedir(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${chave}`, ...extras },
    body: JSON.stringify({
      model: modelo,
      messages: [{ role: "user", content: json && !formatoJson ? `${texto}\n\nResponda apenas com o JSON, sem texto antes ou depois.` : texto }],
      ...(json && formatoJson ? { response_format: { type: "json_object" } } : {}),
    }),
  }, sinal);
  if (!resposta.ok) {
    const erro = await resposta.json().catch(() => ({}));
    throw new Error(mensagemDeErro(resposta.status, erro?.error?.message || ""));
  }
  const dados = await resposta.json();
  return dados?.choices?.[0]?.message?.content || "";
}
const chamarOpenAI = ({ chave, modelo, texto, json, sinal }) => chamarCompativel({ url: "https://api.openai.com/v1/chat/completions", chave, modelo: modelo || MODELOS_PADRAO.openai, texto, json, sinal });
// Os modelos gratuitos do OpenRouter nem sempre aceitam o formato JSON forçado: o pedido já pede só JSON.
const chamarOpenRouter = ({ chave, modelo, texto, json, sinal }) => chamarCompativel({
  url: "https://openrouter.ai/api/v1/chat/completions", chave, modelo: modelo || MODELOS_PADRAO.openrouter, texto, json, formatoJson: false, sinal,
  extras: { "HTTP-Referer": "https://isabel828.github.io/comparador/", "X-Title": "Vaga x Curriculo" },
});

const CHAMADAS = { gemini: chamarGemini, claude: chamarClaude, groq: chamarGroq, openai: chamarOpenAI, openrouter: chamarOpenRouter };

/** Chama a IA escolhida; se ela falhar e houver outra configurada (reserva), tenta a outra. */
async function chamarIA({ provedor = "gemini", json = true, reserva = null, ...resto }) {
  try {
    return await (CHAMADAS[provedor] || chamarGemini)({ ...resto, json });
  } catch (erro) {
    if (erro.name === "Cancelado" || !reserva?.chave || reserva.provedor === provedor) throw erro;
    return (CHAMADAS[reserva.provedor] || chamarGemini)({ chave: reserva.chave, modelo: reserva.modelo, texto: resto.texto, json, sinal: resto.sinal });
  }
}

export async function analisarComIA({ provedor, reserva, chave, modelo, vaga, curriculo, reconhecidas }) {
  const texto = await chamarIA({ provedor, reserva, chave, modelo, texto: montarPedido(anonimizar(vaga), anonimizar(curriculo), reconhecidas) });
  const validado = validarRespostaIA(texto, curriculo);
  if (!validado) throw new Error("A resposta da IA veio fora do formato. O resultado por regras continua valendo.");
  return validado;
}

const PEDIDOS = {
  mensagem: "Escreva uma mensagem curta (até 5 linhas) para enviar ao recrutador pelo LinkedIn, dizendo que a pessoa se candidatou e destacando 2 ou 3 pontos do currículo ligados à vaga.",
  carta: "Escreva uma carta de apresentação em primeira pessoa, com 4 parágrafos curtos: por que esta vaga e esta empresa; o que já fiz que responde aos requisitos (com os mesmos termos da vaga); um resultado ou projeto do currículo; e a disponibilidade para conversar. Se um requisito não aparece no currículo, não diga que tenho; no máximo diga que estou estudando. Comece com 'Prezada equipe de recrutamento' e termine com 'Atenciosamente,' e o primeiro nome que está no currículo.",
};

/** Mensagem ou carta escrita pela IA, só com fatos do currículo. */
export async function escreverComIA({ tipo, provedor, reserva, chave, modelo, vaga, curriculo }) {
  const texto = await chamarIA({
    provedor, reserva, chave, modelo, json: false,
    texto: `${PEDIDOS[tipo]} Escreva em português do Brasil, em primeira pessoa. Use SOMENTE fatos do currículo; nunca invente experiência, empresa, número ou resultado. Responda só com o texto, sem comentários.\n\nVAGA:\n${anonimizar(vaga)}\n\nCURRÍCULO:\n${anonimizar(curriculo)}`,
  });
  const limpo = texto.replace(/^```\w*\s*|\s*```$/g, "").trim();
  if (limpo.length < 40) throw new Error("A IA não devolveu um texto. Tente de novo.");
  const inventados = numerosNovos(limpo, `${curriculo}\n${vaga}`).filter((n) => !/^(19|20)\d{2}$/.test(n));
  if (inventados.length) throw new Error(`A IA colocou números que não estão no seu currículo (${inventados.slice(0, 3).join(", ")}). Tente de novo ou use o modelo do app.`);
  return limpo.slice(0, 3000);
}

/**
 * Confere a carta antes de enviar: competências citadas que não estão no currículo
 * (a pessoa decide se é algo que ela estuda ou se precisa tirar) e partes entre colchetes para completar.
 */
export function conferirCarta(carta, curriculo, comparador) {
  const noCv = comparador.encontrar(curriculo);
  // Frases como "estou estudando X" são honestas: não contam como dizer que tem X.
  const afirmacoes = carta.split(/(?<=[.!?])\s+|\n+/).filter((f) => !/estud|aprendendo|me capacit|fazendo (?:um )?curso/i.test(f)).join("\n");
  const citadas = [...comparador.encontrar(afirmacoes)].filter((n) => !noCv.has(n));
  const colchetes = carta.match(/\[[^\]]{1,60}\]/g) || [];
  return { citadas, colchetes };
}

export function validarPerguntas(bruto) {
  let dados;
  try { dados = JSON.parse(String(bruto).replace(/^```(?:json)?\s*|\s*```$/g, "").trim()); } catch { return null; }
  const lista = Array.isArray(dados) ? dados : dados?.perguntas;
  if (!Array.isArray(lista)) return null;
  const ok = lista.filter((q) => q && typeof q.pergunta === "string" && q.pergunta.trim())
    .slice(0, 8).map((q) => ({ pergunta: q.pergunta.trim().slice(0, 300), dica: typeof q.dica === "string" ? q.dica.trim().slice(0, 400) : "" }));
  return ok.length ? ok : null;
}

/** Perguntas de entrevista específicas da vaga, com dica de resposta tirada do currículo. */
export async function perguntasComIA({ provedor, reserva, chave, modelo, vaga, curriculo }) {
  const texto = await chamarIA({
    provedor, reserva, chave, modelo,
    texto: `Você prepara uma pessoa para a entrevista desta vaga. Crie 6 perguntas prováveis, específicas da vaga (técnicas e comportamentais). Para cada uma, dê uma dica de resposta citando qual experiência do currículo usar; se o currículo não tiver, diga como responder com honestidade. Nunca invente experiência. Responda só com JSON: {"perguntas": [{"pergunta": "...", "dica": "..."}]}\n\nVAGA:\n${anonimizar(vaga)}\n\nCURRÍCULO:\n${anonimizar(curriculo)}`,
  });
  const v = validarPerguntas(texto);
  if (!v) throw new Error("A resposta da IA veio fora do formato. As perguntas do app continuam valendo.");
  return v;
}

function lerJSON(bruto) {
  try { return JSON.parse(String(bruto).replace(/^```(?:json)?\s*|\s*```$/g, "").trim()); } catch { return null; }
}
const textoCurto = (v, n) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const listaCurta = (v, n, max) => (Array.isArray(v) ? v.filter((x) => typeof x === "string" && x.trim()).slice(0, max).map((x) => x.trim().slice(0, n)) : []);
const numeros = (t) => (String(t).match(/\d+(?:[.,]\d+)?/g) || []).map((n) => n.replace(",", "."));
/** Tira da sugestão qualquer número que não esteja no material de origem (a IA não pode inventar resultado). */
function semNumeroInventado(texto, origem) {
  const ok = new Set(numeros(origem));
  return numeros(texto).every((n) => ok.has(n)) ? texto : "";
}

export function validarAvaliacao(bruto, origem) {
  const d = lerJSON(bruto);
  if (!d || typeof d !== "object") return null;
  const fortes = listaCurta(d.pontos_fortes, 200, 3);
  const melhorar = listaCurta(d.melhorar, 240, 4);
  const sugestao = semNumeroInventado(textoCurto(d.versao_sugerida, 1500), origem);
  if (!fortes.length && !melhorar.length && !sugestao) return null;
  return { fortes, melhorar, sugestao };
}

/** Retorno sobre a resposta de entrevista que a pessoa escreveu ou ditou. */
export async function avaliarRespostaComIA({ provedor, reserva, chave, modelo, pergunta, resposta, vaga, curriculo }) {
  const texto = await chamarIA({
    provedor, reserva, chave, modelo,
    texto: `Você é recrutador e treina uma pessoa para a entrevista desta vaga. Avalie a resposta dela à pergunta abaixo: clareza, método STAR (situação, tarefa, ação, resultado), ligação com a vaga e tamanho para falar em 1 a 2 minutos. Depois reescreva a resposta melhorada em primeira pessoa, em português do Brasil, usando SOMENTE fatos da resposta e do currículo. Nunca invente número, empresa, ferramenta ou resultado; se faltar um resultado, deixe o trecho entre colchetes para a pessoa completar, como [resultado]. Responda só com JSON: {"pontos_fortes": ["..."], "melhorar": ["..."], "versao_sugerida": "..."}\n\nPERGUNTA:\n${pergunta}\n\nRESPOSTA:\n${anonimizar(resposta)}\n\nVAGA:\n${anonimizar(vaga)}\n\nCURRÍCULO:\n${anonimizar(curriculo)}`,
  });
  const v = validarAvaliacao(texto, `${resposta}\n${curriculo}`);
  if (!v) throw new Error("A resposta da IA veio fora do formato. A avaliação do app continua valendo.");
  return v;
}

export function validarLinkedin(bruto, curriculo) {
  const d = lerJSON(bruto);
  if (!d || typeof d !== "object") return null;
  const titulo = semNumeroInventado(textoCurto(d.titulo, 220), curriculo);
  const sobre = semNumeroInventado(textoCurto(d.sobre, 2600), curriculo);
  const competencias = listaCurta(d.competencias, 60, 15);
  if (!titulo && !sobre) return null;
  return { titulo, sobre, competencias };
}

/** Sugestão de título e "Sobre" do LinkedIn, só com fatos do currículo. A pessoa copia e edita no LinkedIn. */
export async function linkedinComIA({ provedor, reserva, chave, modelo, perfil, curriculo, pedidas }) {
  const texto = await chamarIA({
    provedor, reserva, chave, modelo,
    texto: `Você ajuda uma pessoa a melhorar o próprio perfil do LinkedIn para ser encontrada por recrutadores. Escreva em português do Brasil, em primeira pessoa:
1) um título de até 220 caracteres, começando pelo cargo que ela busca e citando 2 a 4 competências que ela TEM no currículo;
2) um "Sobre" de 3 a 4 parágrafos curtos (quem é, o que já fez com resultados, ferramentas, o que busca), até 2000 caracteres;
3) até 12 competências do currículo para a lista de competências do perfil.
Use as competências mais pedidas pelo mercado SÓ se estiverem no currículo. Nunca invente experiência, empresa, número ou resultado. Responda só com JSON: {"titulo": "...", "sobre": "...", "competencias": ["..."]}

COMPETÊNCIAS MAIS PEDIDAS NAS VAGAS QUE ELA COMPAROU: ${pedidas.join(", ") || "nenhuma"}

PERFIL ATUAL:
Título: ${perfil.titulo || ""}
Sobre: ${anonimizar(perfil.sobre || "")}
Competências: ${perfil.competencias || ""}

CURRÍCULO:
${anonimizar(curriculo)}`,
  });
  const v = validarLinkedin(texto, `${curriculo}\n${perfil.sobre || ""}\n${perfil.titulo || ""}`);
  if (!v) throw new Error("A resposta da IA veio fora do formato. Tente de novo.");
  return v;
}

export function validarFrases(bruto, fatos) {
  const d = lerJSON(bruto);
  const lista = Array.isArray(d) ? d : d?.frases;
  if (!Array.isArray(lista)) return null;
  const ok = lista.filter((f) => typeof f === "string" && f.trim()).map((f) => f.trim().slice(0, 300)).filter((f) => semNumeroInventado(f, fatos)).slice(0, 3);
  return ok.length ? ok : null;
}

/** Três versões da frase de conquista, só com os fatos que a pessoa escreveu. */
export async function frasesComIA({ provedor, reserva, chave, modelo, fatos }) {
  const texto = await chamarIA({
    provedor, reserva, chave, modelo,
    texto: `Transforme os fatos abaixo em 3 versões de uma frase de conquista para currículo, em português do Brasil, em primeira pessoa no passado (ex.: "Desenvolvi...", "Organizei..."), cada uma com até 2 linhas, no formato ação + o que + como (ferramenta) + resultado. Use SOMENTE os fatos dados; nunca invente número, porcentagem, ferramenta ou resultado. Se não houver resultado, termine pela ação. Responda só com JSON: {"frases": ["...", "...", "..."]}\n\nFATOS:\n${anonimizar(fatos)}`,
  });
  const v = validarFrases(texto, fatos);
  if (!v) throw new Error("A IA não devolveu frases sem dados inventados. Use a frase montada pelo app.");
  return v;
}

// Meses (01 a 12) podem aparecer na tradução porque as datas viram MM/AAAA.
function numerosNovos(saida, origem) {
  const ok = new Set(numeros(origem));
  return numeros(saida).filter((n) => !ok.has(n) && !/^(0?[1-9]|1[0-2])$/.test(n));
}

export function validarTraducao(bruto, curriculo, resumo, nomes) {
  const d = lerJSON(bruto);
  if (!d || typeof d !== "object" || typeof d.curriculo !== "string") return null;
  const texto = d.curriculo.trim();
  if (texto.length < curriculo.length * 0.5 || texto.length > curriculo.length * 2 + 200) return null;
  if (numerosNovos(texto, curriculo).length) return null;
  const resumoEn = typeof d.resumo === "string" && !numerosNovos(d.resumo, `${resumo}\n${curriculo}`).length ? d.resumo.trim().slice(0, 1200) : "";
  const mapa = {};
  for (const n of nomes) if (typeof d.competencias?.[n] === "string" && d.competencias[n].trim()) mapa[n] = d.competencias[n].trim().slice(0, 40);
  return { texto, resumo: resumoEn, competencias: mapa };
}

/** Currículo em inglês, só com o que já está nele. Os títulos das seções ficam em português: o PDF traduz os títulos. */
const IDIOMAS = {
  en: { nome: "inglês", atual: "Present", exemplo: "\"Comunicação\" → \"Communication\"" },
  es: { nome: "espanhol", atual: "Actualidad", exemplo: "\"Comunicação\" → \"Comunicación\"" },
};
export async function traduzirCurriculoComIA({ provedor, reserva, chave, modelo, curriculo, resumo, competencias, idioma = "en" }) {
  const alvo = IDIOMAS[idioma] || IDIOMAS.en;
  const texto = await chamarIA({
    provedor, reserva, chave, modelo,
    texto: `Traduza para o ${alvo.nome} profissional (de currículo) o currículo e o resumo abaixo. Regras:
- Traduza fielmente. Não acrescente, não tire e não melhore fatos: nenhuma experiência, número, ferramenta ou resultado novo.
- Mantenha os TÍTULOS DAS SEÇÕES exatamente em português, como estão (ex.: Experiência, Formação, Competências, Projetos, Idiomas), cada um sozinho na sua linha.
- Mantenha nome, e-mail, telefone e links como estão. Mantenha a mesma ordem e as mesmas quebras de linha.
- Datas no formato MM/AAAA (ex.: 03/2024 – 06/2025); trabalho atual termina em "${alvo.atual}".
- Nomes de instituições e empresas ficam no original; cursos e cargos vão para o ${alvo.nome}.
- Traduza também cada competência da lista, curta (ex.: ${alvo.exemplo}; ferramentas como SQL e Power BI ficam iguais).
Responda só com JSON: {"curriculo": "...", "resumo": "...", "competencias": {"nome em português": "nome em ${alvo.nome}"}}

COMPETÊNCIAS: ${competencias.join(" | ")}

RESUMO:
${resumo || ""}

CURRÍCULO:
${curriculo}`,
  });
  const v = validarTraducao(texto, curriculo, resumo, competencias);
  if (!v) throw new Error("A tradução veio fora do formato ou com dados que não estão no currículo. Tente de novo.");
  return v;
}

export function validarAjuste(bruto, curriculo) {
  const d = lerJSON(bruto);
  if (!d || typeof d !== "object" || typeof d.curriculo !== "string") return null;
  const texto = d.curriculo.trim();
  if (texto.length < curriculo.length * 0.6 || texto.length > curriculo.length * 1.6 + 300) return null;
  if (numeros(texto).some((n) => !new Set(numeros(curriculo)).has(n))) return null;
  const resumo = typeof d.resumo === "string" && semNumeroInventado(d.resumo, curriculo) ? d.resumo.trim().slice(0, 900) : "";
  return { texto, resumo, mudancas: listaCurta(d.mudancas, 220, 8) };
}

/**
 * Currículo reescrito para a vaga, só com o que já está nele: destaca o que a vaga pede e a pessoa tem,
 * usa as palavras da vaga e reordena os itens. Nunca acrescenta experiência, ferramenta ou número.
 */
export async function ajustarCurriculoComIA({ provedor, reserva, chave, modelo, curriculo, vaga, atendidos, faltando, confirmadas = [], sinal }) {
  // O que a pessoa confirmou que tem (e contou onde usou) vira fato permitido; o resto que falta continua proibido.
  const nomesConfirmados = new Set(confirmadas.map((c) => c.nome));
  const fatos = confirmadas.map((c) => `- ${c.termo || c.nome}${c.onde ? `: em ${c.onde}` : ""}${c.fez ? `; o que fiz: ${c.fez}` : ""}${c.resultado ? `; resultado: ${c.resultado}` : ""}`).join("\n");
  const texto = await chamarIA({
    provedor, reserva, chave, modelo, sinal,
    texto: `Você é especialista em currículos e sistemas de recrutamento (ATS). Ajuste o currículo abaixo para a vaga, em português do Brasil, em primeira pessoa no passado nas experiências. Regras obrigatórias:
- Use SOMENTE fatos que já estão no currículo${fatos ? " ou na lista de fatos confirmados pela pessoa" : ""}. Nunca invente experiência, empresa, cargo, curso, ferramenta, número ou resultado.
- Destaque o que a vaga pede e o currículo já mostra (${atendidos.join(", ") || "nada"}), usando as mesmas palavras da vaga.
${fatos ? `- A pessoa confirmou que também tem o que está abaixo. Coloque cada item nas competências e, quando ela contou onde e o que fez, numa linha da experiência ou dos projetos, com as palavras da vaga:\n${fatos}\n` : ""}- NÃO coloque o que falta e a pessoa não confirmou (${faltando.filter((f) => !nomesConfirmados.has(f)).join(", ") || "nada"}): ela ainda não tem.
- Reescreva os itens de experiência e projetos começando por verbo de ação, mais claros e diretos; coloque primeiro os itens mais ligados à vaga.
- Mantenha nome, contatos, datas, empresas e os títulos das seções como estão, um por linha. Use "- " no começo dos itens.
- Escreva também um resumo profissional de 2 a 3 frases para esta vaga.
- Liste em "mudancas" o que você mudou, em frases curtas.
Responda só com JSON: {"resumo": "...", "curriculo": "texto completo do currículo ajustado", "mudancas": ["..."]}

VAGA:
${anonimizar(vaga)}

CURRÍCULO:
${anonimizar(curriculo)}`,
  });
  const v = validarAjuste(texto, anonimizar(fatos ? `${curriculo}\n${fatos}` : curriculo));
  if (!v) throw new Error("O ajuste da IA veio fora do formato ou com dados que não estão no seu currículo. Tente de novo.");
  return v;
}
