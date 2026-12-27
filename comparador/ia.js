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

export async function analisarComIA({ chave, modelo, vaga, curriculo, reconhecidas }) {
  const resposta = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo || MODELO_PADRAO)}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": chave },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: montarPedido(anonimizar(vaga), anonimizar(curriculo), reconhecidas) }] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0.2 },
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
  const json = await resposta.json();
  const texto = json?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
  const validado = validarRespostaIA(texto, curriculo);
  if (!validado) throw new Error("A resposta da IA veio fora do formato. O resultado por regras continua valendo.");
  return validado;
}
