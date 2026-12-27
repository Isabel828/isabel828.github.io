// Regras do sistema de gestão do consultório, sem dependência da página
// (usadas pelo app.js e pelos testes em testes/logica.test.mjs).

export const STATUS_ORCAMENTO = { ABERTO: "Aberto", APROVADO: "Aprovado", RECUSADO: "Recusado" };
export const STATUS_ATENDIMENTO = { AGENDADO: "Agendado", REALIZADO: "Realizado", FALTOU: "Faltou" };
export const FORMAS_PAGAMENTO = ["Pix", "Cartão de crédito", "Cartão de débito", "Dinheiro"];
export const ORIGENS = ["Instagram", "Indicação", "Google", "Convênio", "Outro"];

// ---------- Perfis de acesso ----------

export const PERFIS = {
  SECRETARIA: { nome: "Secretária", areas: ["agenda", "pacientes", "orcamentos", "financeiro", "retornos", "satisfacao"] },
  GESTOR: { nome: "Gestora", areas: ["painel", "agenda", "pacientes", "orcamentos", "financeiro", "retornos", "satisfacao", "fidelizacao", "estoque", "procedimentos", "usuarios"] },
};

export function pode(perfil, area) {
  return Boolean(PERFIS[perfil]?.areas.includes(area));
}

// ---------- Formatação ----------

export function formatarMoeda(valor) {
  return (valor || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function formatarData(iso) {
  if (!iso) return "-";
  const [a, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${a}`;
}

export function somarDias(iso, dias) {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export function diferencaDias(inicio, fim) {
  return Math.round((Date.parse(`${fim.slice(0, 10)}T12:00:00Z`) - Date.parse(`${inicio.slice(0, 10)}T12:00:00Z`)) / 86400000);
}

export function percentual(parte, total) {
  return total ? Math.round((1000 * parte) / total) / 10 : 0;
}

// ---------- Telefone e WhatsApp ----------

// Aceita "(98) 99123-4567", "+55 98 99123-4567" ou "098991234567" e devolve "98991234567".
export function normalizarTelefone(texto) {
  let n = String(texto || "").replace(/\D/g, "");
  if (n.length >= 12 && n.startsWith("55")) n = n.slice(2);
  if (n.length === 12 && n.startsWith("0")) n = n.slice(1);
  if (n.length === 11 && n.startsWith("0")) n = n.slice(1);
  return n;
}

export function telefoneValido(texto) {
  const n = normalizarTelefone(texto);
  return /^[1-9]{2}9?\d{8}$/.test(n) && (n.length === 10 || n[2] === "9");
}

export function formatarTelefone(texto) {
  const n = normalizarTelefone(texto);
  if (n.length === 11) return `(${n.slice(0, 2)}) ${n.slice(2, 7)}-${n.slice(7)}`;
  if (n.length === 10) return `(${n.slice(0, 2)}) ${n.slice(2, 6)}-${n.slice(6)}`;
  return texto || "";
}

// Link que abre o WhatsApp com a mensagem já escrita; a pessoa só confirma o envio.
export function linkWhatsApp(telefone, mensagem) {
  return `https://wa.me/55${normalizarTelefone(telefone)}?text=${encodeURIComponent(mensagem)}`;
}

function primeiroNome(nome) {
  return (nome || "").trim().split(/\s+/)[0] || "";
}

// Formato pensado para o WhatsApp: *texto* fica em negrito, linhas em branco separam os blocos
// e os itens não começam com "-", que o WhatsApp transforma em lista recuada.
export function mensagemOrcamento(clinica, paciente, orcamento, procedimentos) {
  const linhas = orcamento.itens.map((i) => {
    const p = procedimentos.find((x) => x.id === i.procedimentoId);
    return `${p?.nome || "Procedimento"}${i.quantidade > 1 ? ` (${i.quantidade}x)` : ""}: ${formatarMoeda(i.preco * i.quantidade)}`;
  });
  const partes = [`Olá, ${primeiroNome(paciente.nome)}!`, "", `Segue o seu orçamento da *${clinica}*:`, "", ...linhas, ""];
  if (orcamento.desconto > 0) partes.push(`Desconto: ${formatarMoeda(orcamento.desconto)}`);
  partes.push(`*Total: ${formatarMoeda(totalOrcamento(orcamento))}*`, "");
  partes.push(`Válido até ${formatarData(somarDias(orcamento.data, orcamento.validadeDias || 15))}.`);
  partes.push("Qualquer dúvida, é só responder esta mensagem.");
  return partes.join("\n").replace(/\u00a0/g, " ");
}

export function mensagemRetorno(clinica, paciente, procedimento) {
  return `Olá, ${primeiroNome(paciente.nome)}! Aqui é da *${clinica}*.\n\nEstá na hora do seu retorno (${procedimento.nome.toLowerCase()}). ` +
    "Quer que a gente agende um horário para você?";
}

export function mensagemLembrete(clinica, paciente, atendimento, procedimento) {
  return `Olá, ${primeiroNome(paciente.nome)}! Lembrete da *${clinica}*:\n\n` +
    `Seu horário de ${procedimento.nome.toLowerCase()} é em *${formatarData(atendimento.data)} às ${atendimento.hora}*.\n\n` +
    "Por favor, confirme sua presença respondendo esta mensagem.";
}

export function mensagemCobranca(clinica, paciente, saldo) {
  return `Olá, ${primeiroNome(paciente.nome)}! Aqui é da *${clinica}*.\n\nConsta um saldo em aberto de *${formatarMoeda(saldo)}* ` +
    "referente ao seu tratamento. Se preferir, podemos enviar a chave Pix para pagamento.";
}

// ---------- Validação ----------

export function validarPaciente(p) {
  const erros = [];
  if (!p.nome || p.nome.trim().split(/\s+/).length < 2) erros.push("Informe nome e sobrenome.");
  if (!telefoneValido(p.telefone)) erros.push("Informe um celular com DDD, por exemplo (98) 99123-4567.");
  if (p.nascimento && !/^\d{4}-\d{2}-\d{2}$/.test(p.nascimento)) erros.push("Data de nascimento inválida.");
  return erros;
}

export function telefoneDuplicado(pacientes, telefone, idIgnorado) {
  const n = normalizarTelefone(telefone);
  return pacientes.some((p) => p.id !== idIgnorado && normalizarTelefone(p.telefone) === n);
}

// ---------- Orçamentos e pagamentos ----------

export function totalOrcamento(o) {
  const bruto = o.itens.reduce((s, i) => s + i.preco * i.quantidade, 0);
  return Math.max(0, Math.round((bruto - (o.desconto || 0)) * 100) / 100);
}

export function valorPago(orcamentoId, pagamentos) {
  return Math.round(pagamentos.filter((p) => p.orcamentoId === orcamentoId).reduce((s, p) => s + p.valor, 0) * 100) / 100;
}

export function saldoOrcamento(o, pagamentos) {
  return Math.max(0, Math.round((totalOrcamento(o) - valorPago(o.id, pagamentos)) * 100) / 100);
}

export function situacaoPagamento(o, pagamentos) {
  if (o.status !== "APROVADO") return "-";
  const pago = valorPago(o.id, pagamentos);
  if (pago <= 0) return "Pendente";
  return pago + 0.005 >= totalOrcamento(o) ? "Pago" : "Parcial";
}

export function orcamentoVencido(o, hoje) {
  return o.status === "ABERTO" && diferencaDias(o.data, hoje) > (o.validadeDias || 15);
}

export function proximoId(lista) {
  return lista.reduce((m, x) => Math.max(m, x.id), 0) + 1;
}

// ---------- Retornos ----------

// Para cada procedimento realizado com retorno previsto, verifica se o paciente voltou
// (outro atendimento realizado ou agendado a partir de 7 dias antes da data prevista).
export function retornosPendentes(dados, hoje, antecedencia = 7) {
  const lista = [];
  for (const a of dados.atendimentos) {
    if (a.status !== "REALIZADO") continue;
    const proc = dados.procedimentos.find((p) => p.id === a.procedimentoId);
    if (!proc || !proc.retornoDias) continue;
    const previsto = somarDias(a.data, proc.retornoDias);
    if (diferencaDias(hoje, previsto) > antecedencia) continue;   // Ainda falta muito
    const voltou = dados.atendimentos.some((x) => x.id !== a.id && x.pacienteId === a.pacienteId &&
      x.status !== "FALTOU" && x.data > a.data && diferencaDias(previsto, x.data) >= -antecedencia);
    if (voltou) continue;
    const paciente = dados.pacientes.find((p) => p.id === a.pacienteId);
    if (!paciente) continue;
    lista.push({
      atendimentoId: a.id, paciente, procedimento: proc, previsto,
      diasAtraso: Math.max(0, diferencaDias(previsto, hoje)),
      contatadoEm: dados.contatos?.[a.id] || null,
    });
  }
  return lista.sort((x, y) => y.diasAtraso - x.diasAtraso || x.previsto.localeCompare(y.previsto));
}

// ---------- Indicadores ----------

function noPeriodo(data, inicio, fim) {
  return data >= inicio && data <= fim;
}

export function indicadores(dados, inicio, fim, hoje) {
  const pagamentos = dados.pagamentos.filter((p) => noPeriodo(p.data, inicio, fim));
  const faturamento = Math.round(pagamentos.reduce((s, p) => s + p.valor, 0) * 100) / 100;
  const orcamentos = dados.orcamentos.filter((o) => noPeriodo(o.data, inicio, fim));
  const decididos = orcamentos.filter((o) => o.status !== "ABERTO");
  const aprovados = orcamentos.filter((o) => o.status === "APROVADO");
  const pacientesPagantes = new Set(pagamentos.map((p) => dados.orcamentos.find((o) => o.id === p.orcamentoId)?.pacienteId));
  const aReceber = dados.orcamentos.filter((o) => o.status === "APROVADO")
    .reduce((s, o) => s + saldoOrcamento(o, dados.pagamentos), 0);
  const atendimentos = dados.atendimentos.filter((a) => noPeriodo(a.data, inicio, fim) && a.data <= hoje);
  const realizados = atendimentos.filter((a) => a.status === "REALIZADO").length;
  const faltas = atendimentos.filter((a) => a.status === "FALTOU").length;
  return {
    faturamento,
    ticketMedio: pacientesPagantes.size ? Math.round((faturamento / pacientesPagantes.size) * 100) / 100 : 0,
    orcamentos: orcamentos.length,
    aprovados: aprovados.length,
    conversao: percentual(aprovados.length, decididos.length),
    valorAprovado: Math.round(aprovados.reduce((s, o) => s + totalOrcamento(o), 0) * 100) / 100,
    aReceber: Math.round(aReceber * 100) / 100,
    novosPacientes: dados.pacientes.filter((p) => noPeriodo(p.criadoEm, inicio, fim)).length,
    realizados,
    faltas,
    taxaFaltas: percentual(faltas, realizados + faltas),
  };
}

export function faturamentoPorMes(pagamentos, hoje, meses = 6) {
  const lista = [];
  const [a, m] = hoje.split("-").map(Number);
  for (let i = meses - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(a, m - 1 - i, 1));
    const chave = d.toISOString().slice(0, 7);
    const total = pagamentos.filter((p) => p.data.startsWith(chave)).reduce((s, p) => s + p.valor, 0);
    lista.push({ mes: chave, total: Math.round(total * 100) / 100 });
  }
  return lista;
}

export function rankingProcedimentos(dados, inicio, fim) {
  const mapa = new Map();
  for (const a of dados.atendimentos) {
    if (a.status !== "REALIZADO" || !noPeriodo(a.data, inicio, fim)) continue;
    const orc = dados.orcamentos.find((o) => o.id === a.orcamentoId);
    const item = orc?.itens.find((i) => i.procedimentoId === a.procedimentoId);
    const atual = mapa.get(a.procedimentoId) || { quantidade: 0, receita: 0 };
    atual.quantidade++;
    atual.receita += item?.preco || 0;
    mapa.set(a.procedimentoId, atual);
  }
  return [...mapa.entries()].map(([id, v]) => ({
    procedimento: dados.procedimentos.find((p) => p.id === id)?.nome || `Procedimento ${id}`,
    quantidade: v.quantidade, receita: Math.round(v.receita * 100) / 100,
  })).sort((x, y) => y.receita - x.receita);
}

export function conversaoPorOrigem(dados, inicio, fim) {
  const mapa = new Map(ORIGENS.map((o) => [o, { emitidos: 0, aprovados: 0, decididos: 0 }]));
  for (const o of dados.orcamentos) {
    if (!noPeriodo(o.data, inicio, fim)) continue;
    const origem = dados.pacientes.find((p) => p.id === o.pacienteId)?.origem || "Outro";
    const c = mapa.get(origem) || mapa.get("Outro");
    c.emitidos++;
    if (o.status !== "ABERTO") c.decididos++;
    if (o.status === "APROVADO") c.aprovados++;
  }
  return [...mapa.entries()].filter(([, c]) => c.emitidos > 0)
    .map(([origem, c]) => ({ origem, ...c, conversao: percentual(c.aprovados, c.decididos) }))
    .sort((x, y) => y.emitidos - x.emitidos);
}

// ---------- Retornos, comparecimento e fidelização ----------

const PROCEDIMENTOS_DE_CONSULTA = new Set(["Consulta de avaliação", "Consulta de retorno"]);

// Resultado de cada retorno previsto entre "inicio" e "fim" (até hoje): compareceu, faltou,
// está agendado ou não voltou.
export function historicoRetornos(dados, inicio, fim, hoje, antecedencia = 7) {
  const limite = fim < hoje ? fim : hoje;
  const contagem = { previstos: 0, compareceram: 0, faltaram: 0, agendados: 0, naoVoltaram: 0 };
  for (const a of dados.atendimentos) {
    if (a.status !== "REALIZADO") continue;
    const proc = dados.procedimentos.find((p) => p.id === a.procedimentoId);
    if (!proc || !proc.retornoDias) continue;
    const previsto = somarDias(a.data, proc.retornoDias);
    if (previsto < inicio || previsto > limite) continue;
    const seguintes = dados.atendimentos.filter((x) => x.id !== a.id && x.pacienteId === a.pacienteId && x.data > a.data &&
      diferencaDias(previsto, x.data) >= -antecedencia);
    contagem.previstos++;
    if (seguintes.some((x) => x.status === "REALIZADO")) contagem.compareceram++;
    else if (seguintes.some((x) => x.status === "AGENDADO")) contagem.agendados++;
    else if (seguintes.some((x) => x.status === "FALTOU")) contagem.faltaram++;
    else contagem.naoVoltaram++;
  }
  return { ...contagem, taxaRetorno: percentual(contagem.compareceram, contagem.previstos - contagem.agendados) };
}

export function comparecimentoPorMes(atendimentos, hoje, meses = 6) {
  const lista = [];
  const [a, m] = hoje.split("-").map(Number);
  for (let i = meses - 1; i >= 0; i--) {
    const chave = new Date(Date.UTC(a, m - 1 - i, 1)).toISOString().slice(0, 7);
    const doMes = atendimentos.filter((x) => x.data.startsWith(chave) && x.data <= hoje);
    const realizados = doMes.filter((x) => x.status === "REALIZADO").length;
    const faltas = doMes.filter((x) => x.status === "FALTOU").length;
    lista.push({ mes: chave, realizados, faltas, taxaFaltas: percentual(faltas, realizados + faltas) });
  }
  return lista;
}

export const SEGMENTOS = {
  FIDELIZADO: "Fidelizado",
  ATIVO: "Ativo",
  INATIVO: "Inativo",
  SEM_ATENDIMENTO: "Sem atendimento",
};

// Fidelizado: aprovou dois ou mais tratamentos (além de consultas). Ativo: veio nos últimos
// "diasAtivo" dias. Inativo: já veio, mas não volta há mais tempo que isso.
export function perfilPacientes(dados, hoje, diasAtivo = 90) {
  return dados.pacientes.map((p) => {
    const atendimentos = dados.atendimentos.filter((a) => a.pacienteId === p.id && a.data <= hoje);
    const realizados = atendimentos.filter((a) => a.status === "REALIZADO");
    const faltas = atendimentos.filter((a) => a.status === "FALTOU").length;
    const tratamentos = dados.orcamentos.filter((o) => o.pacienteId === p.id && o.status === "APROVADO" &&
      o.itens.some((i) => !PROCEDIMENTOS_DE_CONSULTA.has(dados.procedimentos.find((x) => x.id === i.procedimentoId)?.nome))).length;
    const totalPago = Math.round(dados.pagamentos.filter((x) => dados.orcamentos.find((o) => o.id === x.orcamentoId)?.pacienteId === p.id)
      .reduce((t, x) => t + x.valor, 0) * 100) / 100;
    const ultimaVisita = realizados.reduce((u, a) => (a.data > u ? a.data : u), "");
    let segmento = "SEM_ATENDIMENTO";
    if (tratamentos >= 2) segmento = "FIDELIZADO";
    else if (ultimaVisita && diferencaDias(ultimaVisita, hoje) <= diasAtivo) segmento = "ATIVO";
    else if (ultimaVisita) segmento = "INATIVO";
    return { paciente: p, visitas: realizados.length, faltas, tratamentos, totalPago, ultimaVisita: ultimaVisita || null, segmento };
  });
}

export function resumoFidelizacao(perfis) {
  const contagem = Object.fromEntries(Object.keys(SEGMENTOS).map((k) => [k, 0]));
  for (const p of perfis) contagem[p.segmento]++;
  const comTratamento = perfis.filter((p) => p.tratamentos >= 1);
  const receitaTotal = perfis.reduce((t, p) => t + p.totalPago, 0);
  const receitaFieis = perfis.filter((p) => p.segmento === "FIDELIZADO").reduce((t, p) => t + p.totalPago, 0);
  return {
    contagem,
    taxaFidelizacao: percentual(contagem.FIDELIZADO, comTratamento.length),
    participacaoReceita: percentual(receitaFieis, receitaTotal),
    ticketFieis: contagem.FIDELIZADO ? Math.round((receitaFieis / contagem.FIDELIZADO) * 100) / 100 : 0,
    ticketDemais: perfis.length - contagem.FIDELIZADO
      ? Math.round(((receitaTotal - receitaFieis) / Math.max(1, perfis.filter((p) => p.segmento !== "FIDELIZADO" && p.totalPago > 0).length)) * 100) / 100 : 0,
  };
}

export function mensagemReativacao(clinica, paciente) {
  return `Olá, ${primeiroNome(paciente.nome)}! Aqui é da *${clinica}*.\n\nFaz um tempo que você não vem nos visitar. ` +
    "Que tal agendar uma avaliação para acompanharmos os resultados do seu tratamento?";
}

// "1 paciente", "3 pacientes"
export function plural(n, singular, pluralTexto = `${singular}s`) {
  return `${n} ${n === 1 ? singular : pluralTexto}`;
}

export function formatarPercentual(v) {
  return `${String(v).replace(".", ",")}%`;
}

// Frases do painel para a gestora.
export function diagnostico(ind, ranking, origens, retornos) {
  const frases = [];
  if (ind.orcamentos) frases.push(`${formatarPercentual(ind.conversao)} dos orçamentos decididos foram aprovados (${ind.aprovados} de ${ind.orcamentos} emitidos).`);
  if (ranking[0]) frases.push(`${ranking[0].procedimento} é o procedimento que mais gerou receita: ${formatarMoeda(ranking[0].receita)}.`);
  const comDecisao = origens.filter((o) => o.decididos >= 3);
  if (comDecisao.length > 1) {
    const melhor = [...comDecisao].sort((a, b) => b.conversao - a.conversao)[0];
    const pior = [...comDecisao].sort((a, b) => a.conversao - b.conversao)[0];
    if (melhor.origem !== pior.origem)
      frases.push(`Pacientes que chegam por ${melhor.origem === "Indicação" ? "indicação" : melhor.origem} aprovam ${formatarPercentual(melhor.conversao)} dos orçamentos; os que chegam por ${pior.origem === "Indicação" ? "indicação" : pior.origem}, ${formatarPercentual(pior.conversao)}.`);
  }
  if (ind.aReceber > 0) frases.push(`Há ${formatarMoeda(ind.aReceber)} a receber de tratamentos aprovados.`);
  const atrasados = retornos.filter((r) => r.diasAtraso > 0 && !r.contatadoEm).length;
  if (atrasados) frases.push(atrasados === 1 ? "1 paciente com retorno atrasado ainda não foi contatado." : `${atrasados} pacientes com retorno atrasado ainda não foram contatados.`);
  if (ind.taxaFaltas >= 10) frases.push(`A taxa de faltas está em ${formatarPercentual(ind.taxaFaltas)}: enviar lembrete na véspera pode reduzir esse número.`);
  return frases;
}

// ---------- Exportação ----------

export function paraCSV(linhas, colunas) {
  const escapar = (v) => {
    const t = String(v ?? "");
    return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  return [colunas.map((c) => c.titulo).join(";"), ...linhas.map((l) => colunas.map((c) => escapar(c.valor(l))).join(";"))].join("\n");
}

// ---------- Dados de demonstração ----------

const NOMES = ["Ana", "Bruno", "Carla", "Daniel", "Eduarda", "Felipe", "Gabriela", "Henrique", "Isadora", "João", "Larissa",
  "Marcos", "Natália", "Otávio", "Patrícia", "Rafael", "Sabrina", "Thiago", "Vanessa", "William", "Yasmin", "Lucas", "Beatriz", "Mateus"];
const SOBRENOMES = ["Almeida", "Barros", "Costa", "Duarte", "Ferreira", "Gomes", "Lima", "Martins", "Nunes", "Oliveira",
  "Pereira", "Ribeiro", "Santos", "Silva", "Souza", "Teixeira"];

export const PROCEDIMENTOS_PADRAO = [
  { id: 1, nome: "Consulta de avaliação", preco: 150, retornoDias: 0 },
  { id: 2, nome: "Limpeza de pele", preco: 180, retornoDias: 30 },
  { id: 3, nome: "Peeling químico", preco: 350, retornoDias: 21 },
  { id: 4, nome: "Toxina botulínica", preco: 1200, retornoDias: 15 },
  { id: 5, nome: "Preenchimento labial", preco: 1500, retornoDias: 30 },
  { id: 6, nome: "Microagulhamento", preco: 450, retornoDias: 30 },
  { id: 7, nome: "Laser para manchas", preco: 600, retornoDias: 30 },
  { id: 8, nome: "Consulta de retorno", preco: 0, retornoDias: 0 },
];

// Seis meses de um consultório fictício, com números reprodutíveis.
export function gerarDemonstracao(hoje, semente = 7) {
  let s = semente;
  const aleatorio = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  const escolher = (lista) => lista[Math.floor(aleatorio() * lista.length)];
  const procedimentos = PROCEDIMENTOS_PADRAO.map((p) => ({ ...p }));
  const dados = { clinica: "Clínica Modelo", procedimentos, pacientes: [], orcamentos: [], atendimentos: [], pagamentos: [], contatos: {} };
  const inicio = somarDias(hoje, -180);
  const taxaOrigem = { Instagram: 0.45, "Indicação": 0.8, Google: 0.6, "Convênio": 0.7, Outro: 0.5 };
  const pesosOrigem = ["Instagram", "Instagram", "Instagram", "Indicação", "Indicação", "Google", "Google", "Convênio", "Outro"];

  for (let i = 0; i < 64; i++) {
    const criadoEm = somarDias(inicio, Math.floor(aleatorio() * 175));
    const paciente = {
      id: i + 1,
      nome: `${NOMES[i % NOMES.length]} ${escolher(SOBRENOMES)}`,
      telefone: `98${9}${String(10000000 + Math.floor(aleatorio() * 89999999)).slice(0, 8)}`,
      nascimento: `${1965 + Math.floor(aleatorio() * 40)}-${String(1 + Math.floor(aleatorio() * 12)).padStart(2, "0")}-${String(1 + Math.floor(aleatorio() * 28)).padStart(2, "0")}`,
      origem: escolher(pesosOrigem),
      observacoes: "",
      criadoEm,
      exemplo: true,   // Telefone fictício: o painel não abre o WhatsApp para estes pacientes
    };
    dados.pacientes.push(paciente);

    // Consulta de avaliação e um orçamento de tratamento
    const orcAvaliacao = { id: dados.orcamentos.length + 1, pacienteId: paciente.id, data: criadoEm, itens: [{ procedimentoId: 1, preco: 150, quantidade: 1 }], desconto: 0, status: "APROVADO", validadeDias: 15 };
    dados.orcamentos.push(orcAvaliacao);
    const faltouAvaliacao = aleatorio() < 0.08;
    dados.atendimentos.push({ id: dados.atendimentos.length + 1, orcamentoId: orcAvaliacao.id, pacienteId: paciente.id, procedimentoId: 1, data: criadoEm, hora: escolher(["08:30", "09:30", "10:30", "14:00", "15:00", "16:30"]), status: faltouAvaliacao ? "FALTOU" : "REALIZADO" });
    if (faltouAvaliacao) continue;
    dados.pagamentos.push({ id: dados.pagamentos.length + 1, orcamentoId: orcAvaliacao.id, data: criadoEm, valor: 150, forma: escolher(FORMAS_PAGAMENTO) });

    const tratamentos = procedimentos.filter((p) => p.id > 1 && p.retornoDias > 0);
    const proc = escolher(tratamentos);
    const itens = [{ procedimentoId: proc.id, preco: proc.preco, quantidade: proc.id === 2 || proc.id === 6 ? 1 + Math.floor(aleatorio() * 3) : 1 }];
    if (aleatorio() < 0.3) { const extra = escolher(tratamentos.filter((p) => p.id !== proc.id)); itens.push({ procedimentoId: extra.id, preco: extra.preco, quantidade: 1 }); }
    const dataOrc = criadoEm;
    const idade = diferencaDias(dataOrc, hoje);
    const decidido = idade > 10 || aleatorio() < 0.5;
    const status = !decidido ? "ABERTO" : aleatorio() < taxaOrigem[paciente.origem] ? "APROVADO" : "RECUSADO";
    const bruto = itens.reduce((t, x) => t + x.preco * x.quantidade, 0);
    const orc = { id: dados.orcamentos.length + 1, pacienteId: paciente.id, data: dataOrc, itens, desconto: bruto > 1000 && aleatorio() < 0.4 ? Math.round(bruto * 0.1) : 0, status, validadeDias: 15 };
    dados.orcamentos.push(orc);
    if (status !== "APROVADO") continue;

    // Sessões do tratamento aprovado
    let data = somarDias(dataOrc, 3 + Math.floor(aleatorio() * 10));
    for (const item of itens) {
      for (let q = 0; q < item.quantidade; q++) {
        const futuro = data > hoje;
        dados.atendimentos.push({ id: dados.atendimentos.length + 1, orcamentoId: orc.id, pacienteId: paciente.id, procedimentoId: item.procedimentoId, data, hora: escolher(["08:30", "09:30", "10:30", "14:00", "15:00", "16:30"]), status: futuro ? "AGENDADO" : aleatorio() < 0.06 ? "FALTOU" : "REALIZADO" });
        data = somarDias(data, 14 + Math.floor(aleatorio() * 10));
      }
    }
    // A maioria dos pacientes volta para a consulta de retorno (sem custo)
    const ultima = dados.atendimentos[dados.atendimentos.length - 1];
    const dataRetorno = somarDias(ultima.data, procedimentos.find((x) => x.id === ultima.procedimentoId).retornoDias + Math.floor(aleatorio() * 5) - 2);
    if (ultima.status !== "AGENDADO" && aleatorio() < 0.8 && diferencaDias(hoje, dataRetorno) < 20) {
      dados.atendimentos.push({ id: dados.atendimentos.length + 1, orcamentoId: orc.id, pacienteId: paciente.id, procedimentoId: 8, data: dataRetorno, hora: escolher(["08:30", "11:00", "15:30"]), status: dataRetorno > hoje ? "AGENDADO" : aleatorio() < 0.2 ? "FALTOU" : "REALIZADO" });
    }
    // Parte dos pacientes volta para um novo tratamento (clientes fidelizados)
    const fimTratamento = dados.atendimentos[dados.atendimentos.length - 1].data;
    if (aleatorio() < 0.32 && diferencaDias(fimTratamento, hoje) > 20) {
      const novoProc = escolher(tratamentos);
      const dataNovo = somarDias(fimTratamento, 10 + Math.floor(aleatorio() * 15));
      const novoOrc = { id: dados.orcamentos.length + 1, pacienteId: paciente.id, data: dataNovo, itens: [{ procedimentoId: novoProc.id, preco: novoProc.preco, quantidade: 1 }], desconto: 0, status: "APROVADO", validadeDias: 15 };
      dados.orcamentos.push(novoOrc);
      const dataSessao = somarDias(dataNovo, 4);
      dados.atendimentos.push({ id: dados.atendimentos.length + 1, orcamentoId: novoOrc.id, pacienteId: paciente.id, procedimentoId: novoProc.id, data: dataSessao, hora: escolher(["09:30", "14:00", "16:30"]), status: dataSessao > hoje ? "AGENDADO" : "REALIZADO" });
      if (dataNovo <= hoje) dados.pagamentos.push({ id: dados.pagamentos.length + 1, orcamentoId: novoOrc.id, data: dataNovo, valor: novoProc.preco, forma: escolher(FORMAS_PAGAMENTO) });
    }
    // Pagamento: à vista, parcelado em duas vezes ou ainda pendente
    const total = totalOrcamento(orc);
    const p = aleatorio();
    const dataPag = somarDias(dataOrc, 3);
    if (dataPag <= hoje) {
      if (p < 0.6) dados.pagamentos.push({ id: dados.pagamentos.length + 1, orcamentoId: orc.id, data: dataPag, valor: total, forma: escolher(FORMAS_PAGAMENTO) });
      else if (p < 0.88) {
        const metade = Math.round((total / 2) * 100) / 100;
        dados.pagamentos.push({ id: dados.pagamentos.length + 1, orcamentoId: orc.id, data: dataPag, valor: metade, forma: "Pix" });
        const segunda = somarDias(dataPag, 30);
        if (segunda <= hoje) dados.pagamentos.push({ id: dados.pagamentos.length + 1, orcamentoId: orc.id, data: segunda, valor: Math.round((total - metade) * 100) / 100, forma: "Pix" });
      }
    }
  }
  // Agenda dos próximos dias: avaliações de novos contatos e sessões de tratamentos em andamento
  const horarios = ["08:30", "09:30", "10:30", "11:30", "14:00", "15:00", "16:00", "17:00"];
  const ocupados = new Set(dados.atendimentos.map((a) => `${a.data} ${a.hora}`));
  const livre = (data) => { for (let t = 0; t < 20; t++) { const h = escolher(horarios); if (!ocupados.has(`${data} ${h}`)) { ocupados.add(`${data} ${h}`); return h; } } return null; };
  const aprovadosRecentes = dados.orcamentos.filter((o) => o.status === "APROVADO" && o.itens[0].procedimentoId !== 1 && diferencaDias(o.data, hoje) < 90);
  for (let k = 0; k < 14; k++) {
    const data = somarDias(hoje, 1 + (k % 7));
    if (new Date(`${data}T12:00:00Z`).getUTCDay() === 0) continue;   // Domingo fechado
    const hora = livre(data);
    if (!hora) continue;
    if (k % 3 === 0) {
      const novo = { id: dados.pacientes.length + 1, nome: `${escolher(NOMES)} ${escolher(SOBRENOMES)}`, telefone: `989${String(10000000 + Math.floor(aleatorio() * 89999999)).slice(0, 8)}`,
        nascimento: "1990-05-10", origem: escolher(pesosOrigem), observacoes: "", criadoEm: hoje, exemplo: true };
      dados.pacientes.push(novo);
      const orc = { id: dados.orcamentos.length + 1, pacienteId: novo.id, data: hoje, itens: [{ procedimentoId: 1, preco: 150, quantidade: 1 }], desconto: 0, status: "APROVADO", validadeDias: 15 };
      dados.orcamentos.push(orc);
      dados.atendimentos.push({ id: dados.atendimentos.length + 1, orcamentoId: orc.id, pacienteId: novo.id, procedimentoId: 1, data, hora, status: "AGENDADO" });
    } else if (aprovadosRecentes.length) {
      const orc = escolher(aprovadosRecentes);
      dados.atendimentos.push({ id: dados.atendimentos.length + 1, orcamentoId: orc.id, pacienteId: orc.pacienteId, procedimentoId: orc.itens[0].procedimentoId, data, hora, status: "AGENDADO" });
    }
  }
  // Alguns retornos atrasados já foram contatados
  for (const r of retornosPendentes(dados, hoje).filter((x) => x.diasAtraso > 10).slice(0, 2)) dados.contatos[r.atendimentoId] = somarDias(hoje, -2);
  return dados;
}
