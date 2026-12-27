// Análise opcional com IA (Gemini), usando a chave da própria pessoa, guardada só no aparelho.
import { normalizar, anonimizar } from "./motor.js";

export const MODELO_PADRAO = "gemini-3.8-flash";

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

async function chamarGemini({ chave, modelo, texto, json = true }) {
  const resposta = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo || MODELO_PADRAO)}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": chave },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: texto }] }],
        generationConfig: json ? { responseMimeType: "application/json", temperature: 0.2 } : { temperature: 0.4 },
      }),
    },
  );
  if (!resposta.ok) {
    const erro = await resposta.json().catch(() => ({}));
    const msg = erro?.error?.message || "";
    if (resposta.status === 400 && /api key/i.test(msg)) throw new Error("Chave inválida. Confira a chave nos Ajustes.");
    if (resposta.status === 429) throw new Error("Limite gratuito da IA atingido. Tente de novo mais tarde.");
    if (resposta.status === 404) throw new Error("Modelo não encontrado. Confira o nome do modelo nos Ajustes.");
    throw new Error(`A IA não respondeu (erro ${resposta.status}).`);
  }
  const dados = await resposta.json();
  return dados?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
}

export async function analisarComIA({ chave, modelo, vaga, curriculo, reconhecidas }) {
  const texto = await chamarGemini({ chave, modelo, texto: montarPedido(anonimizar(vaga), anonimizar(curriculo), reconhecidas) });
  const validado = validarRespostaIA(texto, curriculo);
  if (!validado) throw new Error("A resposta da IA veio fora do formato. O resultado por regras continua valendo.");
  return validado;
}

const PEDIDOS = {
  mensagem: "Escreva uma mensagem curta (até 5 linhas) para enviar ao recrutador pelo LinkedIn, dizendo que a pessoa se candidatou e destacando 2 ou 3 pontos do currículo ligados à vaga.",
  carta: "Escreva uma carta de apresentação em primeira pessoa, com 4 parágrafos curtos, ligando a experiência do currículo aos requisitos da vaga. Termine com 'Atenciosamente,'.",
};

/** Mensagem ou carta escrita pela IA, só com fatos do currículo. */
export async function escreverComIA({ tipo, chave, modelo, vaga, curriculo }) {
  const texto = await chamarGemini({
    chave, modelo, json: false,
    texto: `${PEDIDOS[tipo]} Escreva em português do Brasil, em primeira pessoa. Use SOMENTE fatos do currículo; nunca invente experiência, empresa, número ou resultado. Responda só com o texto, sem comentários.\n\nVAGA:\n${anonimizar(vaga)}\n\nCURRÍCULO:\n${anonimizar(curriculo)}`,
  });
  const limpo = texto.replace(/^```\w*\s*|\s*```$/g, "").trim();
  if (limpo.length < 40) throw new Error("A IA não devolveu um texto. Tente de novo.");
  return limpo.slice(0, 3000);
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
export async function perguntasComIA({ chave, modelo, vaga, curriculo }) {
  const texto = await chamarGemini({
    chave, modelo,
    texto: `Você prepara uma pessoa para a entrevista desta vaga. Crie 6 perguntas prováveis, específicas da vaga (técnicas e comportamentais). Para cada uma, dê uma dica de resposta citando qual experiência do currículo usar; se o currículo não tiver, diga como responder com honestidade. Nunca invente experiência. Responda só com JSON: {"perguntas": [{"pergunta": "...", "dica": "..."}]}\n\nVAGA:\n${anonimizar(vaga)}\n\nCURRÍCULO:\n${anonimizar(curriculo)}`,
  });
  const v = validarPerguntas(texto);
  if (!v) throw new Error("A resposta da IA veio fora do formato. As perguntas do app continuam valendo.");
  return v;
}
