// Confirmação de presença e pesquisa de satisfação (NPS).
//
// Confirmação: a secretária envia o lembrete pelo WhatsApp e registra quando a paciente
// confirma. Se ela pedir outro horário, o atendimento é remarcado e volta a precisar de
// lembrete. O painel compara as faltas de quem confirmou com as de quem não confirmou.
//
// Satisfação: depois do atendimento, a paciente recebe a pergunta "de 0 a 10, quanto
// você recomendaria a clínica?". A nota é registrada e entra no NPS:
// % de promotores (9 e 10) menos % de detratores (0 a 6).

import { diferencaDias, somarDias } from "./logica.js?v=202612270825";

export const CONFIRMACAO = {
  CONFIRMADO: "Confirmado",
  AGUARDANDO: "Lembrete enviado",
  SEM_LEMBRETE: "Sem lembrete",
};

const primeiroNome = (nome) => String(nome || "").trim().split(/\s+/)[0];

export function situacaoConfirmacao(atendimento) {
  if (atendimento.confirmacao) return atendimento.confirmacao;
  return atendimento.lembreteEm ? "AGUARDANDO" : "SEM_LEMBRETE";
}

// Faltas de quem confirmou x quem não confirmou, entre atendimentos já decididos.
export function faltasPorConfirmacao(atendimentos, inicio, fim) {
  const grupo = () => ({ total: 0, faltas: 0, taxa: 0 });
  const r = { confirmados: grupo(), naoConfirmados: grupo() };
  for (const a of atendimentos) {
    if (a.data < inicio || a.data > fim || (a.status !== "REALIZADO" && a.status !== "FALTOU")) continue;
    const g = a.confirmacao === "CONFIRMADO" ? r.confirmados : r.naoConfirmados;
    g.total += 1;
    if (a.status === "FALTOU") g.faltas += 1;
  }
  for (const g of Object.values(r)) g.taxa = g.total ? Math.round((1000 * g.faltas) / g.total) / 10 : 0;
  return r;
}

// Atendimentos de um dia com a situação da confirmação.
export function resumoDoDia(atendimentos, data) {
  const lista = atendimentos.filter((a) => a.data === data && a.status !== "CANCELADO").sort((a, b) => a.hora.localeCompare(b.hora));
  const contar = (s) => lista.filter((a) => a.status === "AGENDADO" && situacaoConfirmacao(a) === s).length;
  return {
    lista,
    total: lista.length,
    realizados: lista.filter((a) => a.status === "REALIZADO").length,
    faltas: lista.filter((a) => a.status === "FALTOU").length,
    confirmados: contar("CONFIRMADO"),
    aguardando: contar("AGUARDANDO"),
    semLembrete: contar("SEM_LEMBRETE"),
  };
}

export function mensagemPesquisa(clinica, paciente, procedimento) {
  return `Olá, ${primeiroNome(paciente.nome)}! Aqui é da *${clinica}*. Obrigada por vir ao seu atendimento de ${procedimento.nome.toLowerCase()}.\n\n` +
    "De *0 a 10*, quanto você recomendaria a nossa clínica para uma amiga ou alguém da família?\n\n" +
    "Se quiser, conte também o que podemos melhorar. Sua resposta nos ajuda muito.";
}

export function classificarNota(nota) {
  if (nota >= 9) return "PROMOTOR";
  if (nota >= 7) return "NEUTRO";
  return "DETRATOR";
}

export const GRUPOS_NPS = { PROMOTOR: "Promotor", NEUTRO: "Neutro", DETRATOR: "Detrator" };

export function validarNota(nota) {
  return Number.isInteger(nota) && nota >= 0 && nota <= 10;
}

export function calcularNPS(pesquisas) {
  const total = pesquisas.length;
  const contar = (g) => pesquisas.filter((p) => classificarNota(p.nota) === g).length;
  const promotores = contar("PROMOTOR");
  const neutros = contar("NEUTRO");
  const detratores = contar("DETRATOR");
  const pct = (n) => (total ? Math.round((1000 * n) / total) / 10 : 0);
  return {
    total, promotores, neutros, detratores,
    pctPromotores: pct(promotores), pctNeutros: pct(neutros), pctDetratores: pct(detratores),
    nps: total ? Math.round((100 * (promotores - detratores)) / total) : null,
    media: total ? Math.round((10 * pesquisas.reduce((t, p) => t + p.nota, 0)) / total) / 10 : null,
  };
}

// Faixas usadas no mercado para ler o NPS.
export function zonaNPS(nps) {
  if (nps === null) return "sem respostas";
  if (nps >= 75) return "zona de excelência";
  if (nps >= 50) return "zona de qualidade";
  if (nps >= 0) return "zona de aperfeiçoamento";
  return "zona crítica";
}

export function pesquisasNoPeriodo(pesquisas, inicio, fim) {
  return pesquisas.filter((p) => p.data >= inicio && p.data <= fim);
}

export function npsPorMes(pesquisas, hoje, meses = 6) {
  const lista = [];
  const [ano, mes] = hoje.split("-").map(Number);
  for (let i = meses - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(ano, mes - 1 - i, 1));
    const chave = d.toISOString().slice(0, 7);
    const r = calcularNPS(pesquisas.filter((p) => p.data.startsWith(chave)));
    lista.push({ mes: chave, nps: r.nps, respostas: r.total });
  }
  return lista;
}

export function notaPorProcedimento(dados, pesquisas) {
  const grupos = new Map();
  for (const p of pesquisas) {
    const g = grupos.get(p.procedimentoId) || [];
    g.push(p);
    grupos.set(p.procedimentoId, g);
  }
  return [...grupos.entries()].map(([id, lista]) => {
    const r = calcularNPS(lista);
    return { procedimento: dados.procedimentos.find((x) => x.id === id)?.nome || "-", respostas: r.total, media: r.media, nps: r.nps };
  }).sort((a, b) => b.media - a.media || b.respostas - a.respostas);
}

// Atendimentos realizados nos últimos dias que ainda não têm nota registrada.
export function pesquisasPendentes(dados, hoje, dias = 7) {
  const respondidas = new Set((dados.pesquisas || []).map((p) => p.atendimentoId));
  return dados.atendimentos
    .filter((a) => a.status === "REALIZADO" && !respondidas.has(a.id) && a.data <= hoje && diferencaDias(a.data, hoje) <= dias)
    .sort((a, b) => b.data.localeCompare(a.data) || b.hora.localeCompare(a.hora));
}

// Remarcar limpa o lembrete e a confirmação: o novo horário precisa ser confirmado.
export function remarcar(atendimento, data, hora, atendimentos) {
  if (!data || !hora) throw new Error("Informe a nova data e a hora.");
  if (atendimentos.some((a) => a.id !== atendimento.id && a.data === data && a.hora === hora && a.status === "AGENDADO")) throw new Error("Já existe um atendimento nesse horário.");
  const anterior = { data: atendimento.data, hora: atendimento.hora };
  Object.assign(atendimento, { data, hora, lembreteEm: null, confirmacao: null });
  return anterior;
}

export function registrarPesquisa(dados, atendimento, nota, comentario, data, usuarioId) {
  if (!validarNota(nota)) throw new Error("A nota precisa ser um número inteiro de 0 a 10.");
  dados.pesquisas = dados.pesquisas || [];
  if (dados.pesquisas.some((p) => p.atendimentoId === atendimento.id)) throw new Error("Este atendimento já tem nota registrada.");
  const pesquisa = {
    id: dados.pesquisas.reduce((m, p) => Math.max(m, p.id), 0) + 1,
    atendimentoId: atendimento.id, pacienteId: atendimento.pacienteId, procedimentoId: atendimento.procedimentoId,
    data, nota, comentario: String(comentario || "").trim(), usuarioId,
  };
  dados.pesquisas.push(pesquisa);
  return pesquisa;
}

// ---------- Demonstração ----------

const COMENTARIOS = {
  PROMOTOR: [
    "Atendimento muito atencioso, me senti à vontade o tempo todo.",
    "Resultado ficou natural, do jeito que eu queria.",
    "A recepção é ótima e o horário foi respeitado.",
    "Explicaram cada etapa antes de começar.",
    "Já indiquei para minha irmã.",
    "",
    "",
  ],
  NEUTRO: [
    "Gostei do resultado, mas esperei uns 20 minutos para ser atendida.",
    "Bom atendimento. O estacionamento é difícil.",
    "Achei o valor um pouco alto.",
    "",
  ],
  DETRATOR: [
    "Atrasou quase 40 minutos e ninguém avisou.",
    "Fiquei com dúvidas sobre os cuidados depois do procedimento.",
    "Não consegui remarcar pelo WhatsApp, demoraram a responder.",
  ],
};

// Preenche confirmações e respostas de pesquisa coerentes com os atendimentos gerados.
export function adicionarSatisfacaoDemonstracao(dados, hoje, semente = 11) {
  let s = semente;
  const aleatorio = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  dados.pesquisas = [];
  const limite = somarDias(hoje, 2);
  for (const a of [...dados.atendimentos].sort((x, y) => (x.data + x.hora).localeCompare(y.data + y.hora))) {
    if (a.data > limite) continue;
    if (a.status === "AGENDADO") {
      // Hoje e próximos dois dias: parte já confirmou, parte só recebeu o lembrete
      const r = aleatorio();
      const enviado = somarDias(a.data, -1) < hoje ? somarDias(a.data, -1) : hoje;
      if (r < 0.55) { a.lembreteEm = enviado; a.confirmacao = "CONFIRMADO"; } else if (r < 0.85) a.lembreteEm = enviado;
      continue;
    }
    a.lembreteEm = somarDias(a.data, -1);
    // Quem confirma falta bem menos: é o que o painel mostra
    const chanceConfirmar = a.status === "FALTOU" ? 0.22 : 0.78;
    if (aleatorio() < chanceConfirmar) a.confirmacao = "CONFIRMADO";
    if (a.status !== "REALIZADO" || diferencaDias(a.data, hoje) > 175) continue;
    if (diferencaDias(a.data, hoje) <= 2) { if (aleatorio() < 0.6) a.pesquisaEnviadaEm = a.data; continue; }
    if (aleatorio() > 0.66) continue;
    a.pesquisaEnviadaEm = a.data;
    const r = aleatorio();
    const nota = r < 0.42 ? 10 : r < 0.68 ? 9 : r < 0.82 ? 8 : r < 0.9 ? 7 : r < 0.95 ? 6 : r < 0.98 ? 5 : 3;
    const opcoes = COMENTARIOS[classificarNota(nota)];
    const resposta = somarDias(a.data, aleatorio() < 0.7 ? 0 : 1);
    dados.pesquisas.push({
      id: dados.pesquisas.length + 1, atendimentoId: a.id, pacienteId: a.pacienteId, procedimentoId: a.procedimentoId,
      data: resposta > hoje ? hoje : resposta,
      nota, comentario: opcoes[Math.floor(aleatorio() * opcoes.length)], usuarioId: 2,
    });
  }
  return dados;
}
