// Estoque de produtos e materiais, controlado por lote e validade.
//
// Cada entrada cria (ou completa) um lote. Quando um atendimento é marcado como realizado,
// o sistema dá baixa nos materiais do procedimento usando primeiro o lote que vence antes
// (regra PVPS: primeiro que vence, primeiro que sai) e guarda em qual paciente cada lote
// foi usado. Assim é possível responder "quem recebeu o lote X?" em caso de recolhimento.

import { diferencaDias, somarDias } from "./logica.js?v=202612270825";

export const TIPOS_MOVIMENTO = { ENTRADA: "Entrada", SAIDA: "Uso em atendimento", AJUSTE: "Ajuste de inventário", DESCARTE: "Descarte" };
export const DIAS_AVISO_VALIDADE = 30;

const arredondar = (n) => Math.round(n * 1000) / 1000;
const proximo = (lista) => lista.reduce((m, x) => Math.max(m, x.id), 0) + 1;

// "1 frasco", "2 frascos"; abreviações (ml, g, un.) não vão para o plural.
export function formatarQuantidade(n, unidade) {
  const texto = arredondar(n).toLocaleString("pt-BR", { maximumFractionDigits: 2 });
  if (!unidade) return texto;
  const abreviada = unidade.includes(".") || unidade.length <= 2;
  return `${texto} ${Math.abs(n) > 1 && !abreviada && !unidade.endsWith("s") ? `${unidade}s` : unidade}`;
}

// Lotes com saldo e dentro da validade, do que vence primeiro para o último.
export function lotesUtilizaveis(lotes, produtoId, data) {
  return lotes.filter((l) => l.produtoId === produtoId && l.quantidade > 0 && l.validade >= data)
    .sort((a, b) => a.validade.localeCompare(b.validade) || a.id - b.id);
}

export function disponivel(lotes, produtoId, data) {
  return arredondar(lotesUtilizaveis(lotes, produtoId, data).reduce((t, l) => t + l.quantidade, 0));
}

// Situação de cada produto: quantidade utilizável, vencida e se está abaixo do mínimo.
export function situacaoEstoque(dados, hoje, diasAviso = DIAS_AVISO_VALIDADE) {
  return dados.produtos.map((produto) => {
    const lotes = dados.lotes.filter((l) => l.produtoId === produto.id && l.quantidade > 0);
    const validos = lotes.filter((l) => l.validade >= hoje).sort((a, b) => a.validade.localeCompare(b.validade));
    const quantidade = arredondar(validos.reduce((t, l) => t + l.quantidade, 0));
    const vencida = arredondar(lotes.filter((l) => l.validade < hoje).reduce((t, l) => t + l.quantidade, 0));
    const vencendo = validos.filter((l) => diferencaDias(hoje, l.validade) <= diasAviso);
    const situacao = quantidade === 0 ? "ZERADO" : quantidade < produto.minimo ? "BAIXO" : "OK";
    return { produto, quantidade, vencida, proximaValidade: validos[0]?.validade || null, vencendo, situacao };
  });
}

export function lotesEmAlerta(dados, hoje, diasAviso = DIAS_AVISO_VALIDADE) {
  return dados.lotes.filter((l) => l.quantidade > 0 && diferencaDias(hoje, l.validade) <= diasAviso)
    .map((l) => ({ lote: l, produto: dados.produtos.find((p) => p.id === l.produtoId), dias: diferencaDias(hoje, l.validade), vencido: l.validade < hoje }))
    .sort((a, b) => a.lote.validade.localeCompare(b.lote.validade));
}

// Custo médio por unidade, pelas entradas registradas.
export function custoMedio(dados, produtoId) {
  const entradas = dados.lotes.filter((l) => l.produtoId === produtoId);
  const qtd = entradas.reduce((t, l) => t + l.quantidadeInicial, 0);
  return qtd ? entradas.reduce((t, l) => t + l.quantidadeInicial * l.custoUnitario, 0) / qtd : 0;
}

export function custoMateriais(dados, procedimento) {
  return Math.round((procedimento.materiais || []).reduce((t, m) => t + m.quantidade * custoMedio(dados, m.produtoId), 0) * 100) / 100;
}

export function valorEmEstoque(dados, hoje) {
  return Math.round(dados.lotes.filter((l) => l.validade >= hoje).reduce((t, l) => t + l.quantidade * l.custoUnitario, 0) * 100) / 100;
}

// Planeja a baixa dos materiais de um atendimento sem alterar nada.
// Devolve os lotes que serão usados e o que falta, se faltar.
export function planejarBaixa(dados, atendimento, data) {
  const proc = dados.procedimentos.find((p) => p.id === atendimento.procedimentoId);
  const usos = [];
  const faltas = [];
  for (const m of proc?.materiais || []) {
    const produto = dados.produtos.find((p) => p.id === m.produtoId);
    let resta = m.quantidade;
    for (const lote of lotesUtilizaveis(dados.lotes, m.produtoId, data)) {
      if (resta <= 0) break;
      const usar = Math.min(resta, lote.quantidade);
      usos.push({ produto, lote, quantidade: arredondar(usar) });
      resta = arredondar(resta - usar);
    }
    if (resta > 0) faltas.push({ produto, necessario: m.quantidade, disponivel: arredondar(m.quantidade - resta) });
  }
  return { usos, faltas };
}

export function aplicarBaixa(dados, atendimento, plano, data, usuarioId) {
  if (plano.faltas.length) throw new Error("Estoque insuficiente.");
  for (const u of plano.usos) {
    u.lote.quantidade = arredondar(u.lote.quantidade - u.quantidade);
    dados.movimentos.push({ id: proximo(dados.movimentos), data, tipo: "SAIDA", produtoId: u.produto.id, loteId: u.lote.id, quantidade: -u.quantidade,
      atendimentoId: atendimento.id, pacienteId: atendimento.pacienteId, usuarioId });
  }
}

export function validarEntrada(e, hoje) {
  const erros = [];
  if (!e.produtoId) erros.push("Escolha o produto.");
  if (!String(e.lote || "").trim()) erros.push("Informe o número do lote.");
  if (!(Number(e.quantidade) > 0)) erros.push("Informe a quantidade recebida.");
  if (!e.validade) erros.push("Informe a validade.");
  else if (e.validade <= hoje) erros.push("Não registre entrada de produto vencido.");
  if (!(Number(e.custoUnitario) >= 0)) erros.push("Informe o custo por unidade.");
  return erros;
}

// Mesmo lote do mesmo produto soma na quantidade; lote novo vira um registro novo.
export function registrarEntrada(dados, e, data, usuarioId) {
  const numero = e.lote.trim().toUpperCase();
  const quantidade = Number(e.quantidade);
  let lote = dados.lotes.find((l) => l.produtoId === e.produtoId && l.lote === numero);
  if (lote) {
    if (lote.validade !== e.validade) throw new Error("Este lote já foi cadastrado com outra validade.");
    lote.quantidade = arredondar(lote.quantidade + quantidade);
    lote.quantidadeInicial = arredondar(lote.quantidadeInicial + quantidade);
  } else {
    lote = { id: proximo(dados.lotes), produtoId: e.produtoId, lote: numero, validade: e.validade, quantidade, quantidadeInicial: quantidade,
      custoUnitario: Number(e.custoUnitario), fornecedor: (e.fornecedor || "").trim(), entrada: data };
    dados.lotes.push(lote);
  }
  dados.movimentos.push({ id: proximo(dados.movimentos), data, tipo: "ENTRADA", produtoId: e.produtoId, loteId: lote.id, quantidade, usuarioId });
  return lote;
}

// Ajuste de contagem (quebra, perda, diferença no inventário) ou descarte de lote vencido.
export function ajustarLote(dados, loteId, novaQuantidade, motivo, data, usuarioId, tipo = "AJUSTE") {
  const lote = dados.lotes.find((l) => l.id === loteId);
  const diferenca = arredondar(novaQuantidade - lote.quantidade);
  if (novaQuantidade < 0) throw new Error("A quantidade não pode ser negativa.");
  if (!diferenca) return null;
  lote.quantidade = arredondar(novaQuantidade);
  const mov = { id: proximo(dados.movimentos), data, tipo, produtoId: lote.produtoId, loteId, quantidade: diferenca, motivo: motivo.trim(), usuarioId };
  dados.movimentos.push(mov);
  return mov;
}

// Rastreabilidade: pacientes que receberam um lote e lotes que um paciente recebeu.
export function pacientesDoLote(dados, loteId) {
  return dados.movimentos.filter((m) => m.loteId === loteId && m.tipo === "SAIDA")
    .map((m) => ({ data: m.data, paciente: dados.pacientes.find((p) => p.id === m.pacienteId), quantidade: -m.quantidade }))
    .sort((a, b) => b.data.localeCompare(a.data));
}

export function lotesDoPaciente(dados, pacienteId) {
  return dados.movimentos.filter((m) => m.pacienteId === pacienteId && m.tipo === "SAIDA")
    .map((m) => {
      const lote = dados.lotes.find((l) => l.id === m.loteId);
      return { data: m.data, produto: dados.produtos.find((p) => p.id === m.produtoId), lote, quantidade: -m.quantidade };
    })
    .sort((a, b) => b.data.localeCompare(a.data));
}

export function consumoNoPeriodo(dados, inicio, fim) {
  return Math.round(dados.movimentos.filter((m) => m.tipo === "SAIDA" && m.data >= inicio && m.data <= fim)
    .reduce((t, m) => t + -m.quantidade * (dados.lotes.find((l) => l.id === m.loteId)?.custoUnitario || 0), 0) * 100) / 100;
}

// ---------- Demonstração ----------

export const PRODUTOS_PADRAO = [
  { id: 1, nome: "Toxina botulínica 100U", unidade: "frasco", minimo: 3, custo: 690, validadeDias: 300, compra: 4 },
  { id: 2, nome: "Ácido hialurônico 1 ml", unidade: "seringa", minimo: 3, custo: 420, validadeDias: 540, compra: 6 },
  { id: 3, nome: "Cartucho de microagulhamento", unidade: "un.", minimo: 10, custo: 19, validadeDias: 720, compra: 30 },
  { id: 4, nome: "Sérum calmante pós-procedimento", unidade: "sachê", minimo: 15, custo: 9.5, validadeDias: 365, compra: 40 },
  { id: 5, nome: "Ácido glicólico 70%", unidade: "ml", minimo: 30, custo: 1.4, validadeDias: 365, compra: 100 },
  { id: 6, nome: "Kit descartável de limpeza de pele", unidade: "kit", minimo: 8, custo: 24, validadeDias: 720, compra: 20 },
  { id: 7, nome: "Gel condutor para laser", unidade: "ml", minimo: 200, custo: 0.09, validadeDias: 400, compra: 1000 },
  { id: 8, nome: "Anestésico tópico", unidade: "g", minimo: 40, custo: 0.95, validadeDias: 365, compra: 120 },
  { id: 9, nome: "Agulha 30G", unidade: "un.", minimo: 20, custo: 1.6, validadeDias: 900, compra: 100 },
];

export const MATERIAIS_PADRAO = {
  2: [{ produtoId: 6, quantidade: 1 }],
  3: [{ produtoId: 5, quantidade: 5 }],
  4: [{ produtoId: 1, quantidade: 1 }, { produtoId: 9, quantidade: 2 }],
  5: [{ produtoId: 2, quantidade: 1 }, { produtoId: 9, quantidade: 2 }, { produtoId: 8, quantidade: 5 }],
  6: [{ produtoId: 3, quantidade: 1 }, { produtoId: 4, quantidade: 1 }, { produtoId: 8, quantidade: 5 }],
  7: [{ produtoId: 7, quantidade: 20 }, { produtoId: 4, quantidade: 1 }],
};

const FORNECEDORES = ["Dermo Distribuidora", "MedEstética Suprimentos", "Nordeste Hospitalar"];

// Reconstrói seis meses de compras e consumo a partir dos atendimentos realizados,
// e deixa alguns alertas para a demonstração (estoque baixo, lote vencendo e lote vencido).
export function adicionarEstoqueDemonstracao(dados, hoje) {
  dados.produtos = PRODUTOS_PADRAO.map(({ id, nome, unidade, minimo }) => ({ id, nome, unidade, minimo }));
  dados.lotes = [];
  dados.movimentos = [];
  for (const p of dados.procedimentos) p.materiais = (MATERIAIS_PADRAO[p.id] || []).map((m) => ({ ...m }));
  let contador = 0;
  const comprar = (base, data) => {
    contador += 1;
    const sufixo = String(1000 + ((contador * 7919) % 9000));
    registrarEntrada(dados, { produtoId: base.id, lote: `${base.nome.normalize("NFD").replace(/[^A-Za-z]/g, "").slice(0, 2).toUpperCase()}${data.slice(2, 4)}${sufixo}`, quantidade: base.compra,
      validade: somarDias(data, base.validadeDias), custoUnitario: base.custo, fornecedor: FORNECEDORES[contador % FORNECEDORES.length] }, data, 1);
  };
  const inicio = somarDias(hoje, -185);
  for (const base of PRODUTOS_PADRAO) comprar(base, inicio);

  const realizados = dados.atendimentos.filter((a) => a.status === "REALIZADO").sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora));
  for (const a of realizados) {
    let plano = planejarBaixa(dados, a, a.data);
    for (const f of plano.faltas) comprar(PRODUTOS_PADRAO.find((b) => b.id === f.produto.id), somarDias(a.data, -2));
    if (plano.faltas.length) plano = planejarBaixa(dados, a, a.data);
    aplicarBaixa(dados, a, plano, a.data, 2);
    // Reposição quando o estoque fica abaixo do mínimo (a toxina não é reposta no último mês)
    for (const m of dados.procedimentos.find((p) => p.id === a.procedimentoId).materiais) {
      const base = PRODUTOS_PADRAO.find((b) => b.id === m.produtoId);
      if (base.id === 1 && a.data > somarDias(hoje, -30)) continue;
      if (disponivel(dados.lotes, base.id, a.data) < base.minimo) comprar(base, somarDias(a.data, 1) > hoje ? hoje : somarDias(a.data, 1));
    }
  }
  // Toxina perto do fim: se ainda houver 3 frascos, um deles foi danificado (ajuste de inventário)
  const toxina = lotesUtilizaveis(dados.lotes, 1, hoje);
  if (disponivel(dados.lotes, 1, hoje) === 3) ajustarLote(dados, toxina[0].id, toxina[0].quantidade - 1, "Frasco danificado na contagem do inventário", somarDias(hoje, -3), 1);
  // Sérum com lote vencendo em 18 dias e ácido glicólico com lote vencido esquecido no armário
  const serum = PRODUTOS_PADRAO[3];
  const dataSerum = somarDias(hoje, -(serum.validadeDias - 18));
  registrarEntrada(dados, { produtoId: 4, lote: `SE${dataSerum.slice(2, 4)}A118`, quantidade: 12, validade: somarDias(dataSerum, serum.validadeDias), custoUnitario: 8.9, fornecedor: FORNECEDORES[0] }, dataSerum, 1);
  const dataAcido = somarDias(hoje, -375);
  registrarEntrada(dados, { produtoId: 5, lote: `AC${dataAcido.slice(2, 4)}B072`, quantidade: 40, validade: somarDias(dataAcido, 365), custoUnitario: 1.3, fornecedor: FORNECEDORES[2] }, dataAcido, 1);
  dados.movimentos.sort((a, b) => a.data.localeCompare(b.data) || a.id - b.id);
  return dados;
}
