// Comparar propostas CLT x PJ com as tabelas de 2026 (INSS e Imposto de Renda, Lei 15.270/2025).
// É uma conta aproximada para ajudar a conversar com o recrutador. Não substitui um contador.

export const TABELAS = {
  ano: 2026,
  inss: [[1621.0, 0.075], [2902.84, 0.09], [4354.27, 0.12], [8475.55, 0.14]],
  tetoInss: 8475.55,
  irrf: [[2428.8, 0, 0], [2826.65, 0.075, 182.16], [3751.05, 0.15, 394.16], [4664.68, 0.225, 675.49], [Infinity, 0.275, 908.73]],
  descontoSimplificado: 607.2,
  porDependente: 189.59,
  isencao: 5000,
  fimRedutor: 7350,
  redutor: [978.62, 0.133145],
  inssProLabore: 0.11,
  fgts: 0.08,
};

const centavos = (v) => Math.round(v * 100 + 1e-6) / 100;

/** INSS do empregado, progressivo por faixa, até o teto. */
export function inssClt(bruto) {
  let resto = Math.max(0, Math.min(bruto, TABELAS.tetoInss));
  let anterior = 0;
  let total = 0;
  for (const [limite, aliquota] of TABELAS.inss) {
    const faixa = Math.min(resto, limite - anterior);
    if (faixa <= 0) break;
    total += faixa * aliquota;
    resto -= faixa;
    anterior = limite;
  }
  return centavos(total);
}

/** Imposto pela tabela progressiva sobre a base já com as deduções. */
export function impostoTabela(base) {
  if (base <= 0) return 0;
  const [, aliquota, deduzir] = TABELAS.irrf.find(([limite]) => base <= limite);
  return centavos(Math.max(0, base * aliquota - deduzir));
}

/** IRRF mensal de 2026: tabela, depois o redutor de quem ganha até R$ 7.350. */
export function irrf(rendimento, { inss = 0, dependentes = 0 } = {}) {
  const legais = inss + dependentes * TABELAS.porDependente;
  const base = rendimento - Math.max(legais, TABELAS.descontoSimplificado);
  const imposto = impostoTabela(base);
  let reducao = 0;
  if (rendimento <= TABELAS.isencao) reducao = imposto;
  else if (rendimento <= TABELAS.fimRedutor) reducao = Math.max(0, TABELAS.redutor[0] - TABELAS.redutor[1] * rendimento);
  return centavos(Math.max(0, imposto - reducao));
}

function liquidoDoMes(valor, dependentes) {
  const inss = inssClt(valor);
  return { inss, ir: irrf(valor, { inss, dependentes }), liquido: centavos(valor - inss - irrf(valor, { inss, dependentes })) };
}

/**
 * CLT em um ano: 11 meses de salário, 1 mês de férias com 1/3, o 13º, o FGTS depositado e os benefícios.
 * beneficios = valor mensal do que a empresa paga além do salário (vale-alimentação, plano de saúde...).
 */
export function calcularClt({ bruto, beneficios = 0, dependentes = 0 }) {
  const mes = liquidoDoMes(bruto, dependentes);
  const ferias = liquidoDoMes(bruto * (4 / 3), dependentes);
  const decimo = liquidoDoMes(bruto, dependentes);
  const fgts = centavos(TABELAS.fgts * bruto * (13 + 1 / 3));
  const anual = centavos(mes.liquido * 11 + ferias.liquido + decimo.liquido + fgts + beneficios * 12);
  return { mensal: mes, ferias: ferias.liquido, decimo: decimo.liquido, fgts, beneficiosAno: centavos(beneficios * 12), anual, porMes: centavos(anual / 12) };
}

/**
 * PJ pelo Simples Nacional: imposto sobre o faturamento, contador, e o pró-labore
 * (que paga 11% de INSS e conta para o Fator R do Anexo III).
 */
export function calcularPj({ faturamento, aliquota = 0.06, contador = 250, proLabore = 0.28, meses = 12, dependentes = 0 }) {
  const imposto = centavos(faturamento * aliquota);
  const pl = faturamento * proLabore;
  const inss = centavos(Math.min(pl, TABELAS.tetoInss) * TABELAS.inssProLabore);
  const ir = irrf(pl, { inss, dependentes });
  const liquidoMes = centavos(faturamento - imposto - contador - inss - ir);
  const anual = centavos(liquidoMes * meses);
  return { imposto, inss, ir, contador, liquidoMes, anual, porMes: centavos(anual / 12) };
}

/** Quanto a PJ precisa faturar por mês para render o mesmo que a CLT no ano. */
export function faturamentoParaEmpatar(clt, opcoesPj) {
  let baixo = 0;
  let alto = Math.max(1000, clt.anual);
  for (let i = 0; i < 60; i++) {
    const meio = (baixo + alto) / 2;
    if (calcularPj({ ...opcoesPj, faturamento: meio }).anual < clt.anual) baixo = meio; else alto = meio;
  }
  return Math.ceil(alto);
}
