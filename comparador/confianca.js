// Confiança da vaga: sinais comuns de golpe e consulta do CNPJ na BrasilAPI (gratuita, sem chave).
import { normalizar } from "./motor.js";

const SINAIS = [
  { nivel: "alto", re: /taxa (?:de )?(?:inscricao|cadastro|administrativa|de material|de treinamento)|pagar (?:uma )?taxa|pague (?:uma )?taxa|deposito (?:inicial|antecipado)|investimento inicial|kit (?:de trabalho|inicial|do vendedor)|curso (?:obrigatorio )?pago|comprar (?:o )?(?:kit|material)/,
    texto: "Pede pagamento (taxa, kit, curso ou depósito). Empresa séria não cobra para contratar." },
  { nivel: "alto", re: /\bpix\b|boleto|transferencia bancaria/,
    texto: "Fala em Pix, boleto ou transferência. Desconfie de qualquer pagamento ligado à vaga." },
  { nivel: "alto", re: /dados bancarios|senha (?:do|da|de)|cartao de credito|numero do cartao/,
    texto: "Pede dados bancários, senha ou cartão. Isso nunca é pedido antes da contratação." },
  { nivel: "atencao", re: /ganhe (?:ate )?r\$|renda extra garantida|ganhos? (?:diarios|semanais) de|trabalhe de casa e ganhe|sem experiencia[^.]{0,60}r\$ ?\d\.?\d{3}|lucro garantido/,
    texto: "Promete ganho alto ou fácil. Confira o salário com vagas parecidas." },
  { nivel: "atencao", re: /\b(?:whatsapp|whats|zap|telegram)\b/,
    texto: "O contato é por WhatsApp ou Telegram. Confira se a empresa existe e tem site ou CNPJ." },
  { nivel: "atencao", re: /@(?:gmail|hotmail|outlook|yahoo|bol)\.com/,
    texto: "Pede envio para um e-mail pessoal (gmail, hotmail...). Empresas costumam usar e-mail próprio." },
  { nivel: "atencao", re: /(?:envie|mande|enviar) (?:seu |o )?(?:cpf|rg|foto do documento|comprovante de residencia)/,
    texto: "Pede documentos pessoais logo no começo. Só envie depois de confirmar a empresa." },
  { nivel: "atencao", re: /ultimas vagas|vagas limitadas|so hoje|responda agora|urgentissimo/,
    texto: "Pressiona para decidir rápido. Golpes costumam usar urgência." },
];

/** Sinais de golpe no texto da vaga. Não é prova de golpe: é motivo para conferir. */
export function sinaisDeGolpe(texto) {
  const alvo = normalizar(texto);
  return SINAIS.filter((s) => s.re.test(alvo)).map(({ nivel, texto: t }) => ({ nivel, texto: t }));
}

function digito(base) {
  const pesos = base.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const soma = base.split("").reduce((t, d, i) => t + Number(d) * pesos[i], 0);
  const resto = soma % 11;
  return resto < 2 ? 0 : 11 - resto;
}

/** Confere os dígitos verificadores de um CNPJ numérico. */
export function cnpjValido(cnpj) {
  const n = String(cnpj).replace(/\D/g, "");
  if (n.length !== 14 || /^(\d)\1+$/.test(n)) return false;
  return digito(n.slice(0, 12)) === Number(n[12]) && digito(n.slice(0, 13)) === Number(n[13]);
}

/** Primeiro CNPJ válido que aparece no texto, só com números. */
export function extrairCnpj(texto) {
  for (const m of texto.matchAll(/\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g)) {
    const n = m[0].replace(/\D/g, "");
    if (cnpjValido(n)) return n;
  }
  return null;
}

/** Resume a resposta da BrasilAPI no que interessa para quem vai se candidatar. */
export function resumirEmpresa(dados) {
  const situacao = (dados.descricao_situacao_cadastral || "").toUpperCase();
  return {
    nome: dados.nome_fantasia || dados.razao_social || "",
    razao: dados.razao_social || "",
    situacao,
    ativa: situacao === "ATIVA",
    abertura: dados.data_inicio_atividade || "",
    cidade: [dados.municipio, dados.uf].filter(Boolean).join(" / "),
    atividade: dados.cnae_fiscal_descricao || "",
    porte: dados.porte || dados.descricao_porte || "",
  };
}

export async function consultarCnpj(cnpj) {
  const r = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${cnpj}`);
  if (r.status === 404) throw new Error("CNPJ não encontrado na Receita Federal.");
  if (!r.ok) throw new Error(`Não consegui consultar agora (erro ${r.status}). Tente de novo mais tarde.`);
  return resumirEmpresa(await r.json());
}
