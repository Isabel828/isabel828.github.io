// Regras do painel web do Lembrete de Remédios, sem dependência da página
// (usadas pelo app.js e pelos testes em logica.test.mjs).

export const FUSO_HORARIO = -3;           // Mesmo fuso configurado na placa
export const TOLERANCIA_MIN = 15;         // Igual ao firmware: depois disso a dose conta como atrasada
export const DIAS_AVISO_ESTOQUE = 5;
export const MAX_REMEDIOS = 8;
export const MAX_HORARIOS = 6;

export const ESTADOS_DOSE = {
  PENDENTE: "Pendente",
  AVISANDO: "Aguardando confirmação",
  ATRASADA: "Atrasada",
  TOMADA: "Tomada",
  PERDIDA: "Não tomada",
};

export const EVENTOS = {
  TOMADA: "Dose tomada",
  ATRASO: "Atraso avisado à família",
  PERDIDA: "Dose não tomada",
  DOSE_DUPLA: "Tentativa de dose dupla",
  ESTOQUE_BAIXO: "Estoque baixo",
};

// ---------- Texto e horários ----------

// O display da placa só tem letras sem acento: o painel envia o texto já convertido.
export function normalizarTexto(texto, maximo) {
  const semAcento = (texto || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7E]/g, "")
    .replace(/;|\|/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
  return semAcento.slice(0, maximo).trim();
}

export function horarioParaMinutos(texto) {
  const m = /^(\d{2}):(\d{2})$/.exec(texto || "");
  if (!m) return -1;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return -1;
  return h * 60 + min;
}

export function minutosParaHorario(minutos) {
  const m = ((minutos % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

// Data local (no fuso da placa) de um instante em segundos UTC: "AAAA-MM-DD".
export function dataLocal(instante, fuso = FUSO_HORARIO) {
  return new Date((instante + fuso * 3600) * 1000).toISOString().slice(0, 10);
}

export function minutoLocal(instante, fuso = FUSO_HORARIO) {
  const s = (((instante + fuso * 3600) % 86400) + 86400) % 86400;
  return Math.floor(s / 60);
}

// ---------- Agenda ----------

export function validarRemedio(r) {
  const erros = [];
  if (!normalizarTexto(r.nome, 16)) erros.push("Informe o nome do remédio.");
  const horarios = r.horarios || [];
  if (horarios.length === 0) erros.push("Informe pelo menos um horário.");
  if (horarios.length > MAX_HORARIOS) erros.push(`Use no máximo ${MAX_HORARIOS} horários.`);
  if (horarios.some((h) => horarioParaMinutos(h) < 0)) erros.push("Use horários no formato HH:MM.");
  if (r.estoque !== null && r.estoque !== undefined && r.estoque !== "") {
    const n = Number(r.estoque);
    if (!Number.isInteger(n) || n < 0 || n > 9999) erros.push("O estoque deve ser um número de 0 a 9999.");
  }
  return erros;
}

function horariosOrdenados(horarios) {
  return [...new Set(horarios)].sort((a, b) => horarioParaMinutos(a) - horarioParaMinutos(b));
}

// Texto enviado à placa (mesmo formato lido por agenda_interpretar no firmware).
export function montarAgenda(remedios, versao) {
  if (remedios.length > MAX_REMEDIOS) throw new Error(`Cadastre no máximo ${MAX_REMEDIOS} remédios.`);
  const linhas = [`V;${versao}`];
  for (const r of remedios) {
    const estoque = r.estoque === null || r.estoque === undefined || r.estoque === "" ? "" : String(Number(r.estoque));
    linhas.push(["R", r.id, normalizarTexto(r.nome, 16), normalizarTexto(r.dose, 12),
      horariosOrdenados(r.horarios).join(","), estoque].join(";"));
  }
  return linhas.join("\n");
}

export function interpretarAgenda(texto) {
  const agenda = { versao: 0, remedios: [] };
  for (const linha of (texto || "").split(/\n|\|/)) {
    const partes = linha.trim().split(";");
    if (partes[0] === "V") agenda.versao = Number(partes[1]) || 0;
    if (partes[0] === "R" && partes.length === 6) {
      agenda.remedios.push({
        id: Number(partes[1]),
        nome: partes[2],
        dose: partes[3],
        horarios: partes[4] ? partes[4].split(",") : [],
        estoque: partes[5] === "" ? null : Number(partes[5]),
      });
    }
  }
  return agenda;
}

export function proximoId(remedios) {
  const usados = new Set(remedios.map((r) => r.id));
  for (let id = 1; id <= 255; id++) if (!usados.has(id)) return id;
  throw new Error("Não há identificadores livres.");
}

// ---------- Estado publicado pela placa ----------

export function interpretarEstado(json) {
  const e = typeof json === "string" ? JSON.parse(json) : json;
  return {
    versao: e.versao,
    agora: e.agora,
    relogio: e.relogio,
    doses: (e.doses || []).map(([id, horario, estado, confirmada]) => ({
      id, horario, estado, confirmada: confirmada >= 0 ? confirmada : null,
    })),
    estoque: new Map((e.estoque || []).map(([id, q]) => [id, q >= 0 ? q : null])),
    historico: (e.historico || []).map(([instante, id, horario, tipo]) => ({ instante, id, horario, tipo })),
  };
}

// O painel guarda o histórico no navegador e junta os registros novos que a placa envia
// (inclusive os gravados enquanto ela esteve sem internet), sem duplicar.
export function mesclarHistorico(atual, novos) {
  const mapa = new Map();
  for (const r of [...atual, ...novos]) mapa.set(`${r.instante}|${r.id}|${r.horario}|${r.tipo}`, r);
  return [...mapa.values()].sort((a, b) => a.instante - b.instante);
}

// ---------- Estoque ----------

export function diasDeEstoque(estoque, dosesPorDia) {
  if (estoque === null || estoque === undefined || !dosesPorDia) return null;
  return Math.floor(estoque / dosesPorDia);
}

export function estoqueBaixo(estoque, dosesPorDia, limite = DIAS_AVISO_ESTOQUE) {
  const dias = diasDeEstoque(estoque, dosesPorDia);
  return dias !== null && dias <= limite;
}

// ---------- Adesão ----------

export function periodoDoDia(minutos) {
  if (minutos < 12 * 60) return "Manhã";
  if (minutos < 18 * 60) return "Tarde";
  return "Noite";
}

function novoContador() {
  return { previstas: 0, tomadas: 0, noHorario: 0, atrasadas: 0, perdidas: 0, atrasoTotal: 0 };
}

function percentual(parte, total) {
  return total ? Math.round((1000 * parte) / total) / 10 : null;
}

// Indicadores de adesão no período [desde, ate] (datas "AAAA-MM-DD", inclusivas).
// Cada dose prevista termina como TOMADA ou PERDIDA; tomadas mais de 15 minutos depois
// do horário contam como atrasadas.
export function calcularAdesao(historico, remedios, desde, ate) {
  const nomes = new Map(remedios.map((r) => [r.id, r.nome]));
  const geral = novoContador();
  const porRemedio = new Map();
  const porPeriodo = new Map([["Manhã", novoContador()], ["Tarde", novoContador()], ["Noite", novoContador()]]);
  const dias = new Set();
  let dosesDuplas = 0;

  for (const r of historico) {
    const data = dataLocal(r.instante);
    if ((desde && data < desde) || (ate && data > ate)) continue;
    if (r.tipo === "DOSE_DUPLA") { dosesDuplas++; continue; }
    if (r.tipo !== "TOMADA" && r.tipo !== "PERDIDA") continue;
    dias.add(data);
    if (!porRemedio.has(r.id)) porRemedio.set(r.id, novoContador());
    for (const c of [geral, porRemedio.get(r.id), porPeriodo.get(periodoDoDia(r.horario))]) {
      c.previstas++;
      if (r.tipo === "PERDIDA") { c.perdidas++; continue; }
      c.tomadas++;
      const atraso = minutoLocal(r.instante) - r.horario;
      if (atraso > TOLERANCIA_MIN) { c.atrasadas++; c.atrasoTotal += atraso; } else c.noHorario++;
    }
  }

  const resumir = (c) => ({
    ...c,
    adesao: percentual(c.tomadas, c.previstas),
    pontualidade: percentual(c.noHorario, c.previstas),
    atrasoMedio: c.atrasadas ? Math.round(c.atrasoTotal / c.atrasadas) : 0,
  });

  return {
    dias: dias.size,
    dosesDuplas,
    geral: resumir(geral),
    porRemedio: [...porRemedio.entries()].map(([id, c]) => ({ id, nome: nomes.get(id) || `Remédio ${id}`, ...resumir(c) }))
      .sort((a, b) => (a.adesao ?? 101) - (b.adesao ?? 101)),
    porPeriodo: [...porPeriodo.entries()].map(([periodo, c]) => ({ periodo, ...resumir(c) })),
  };
}

export function formatarPct(v) {
  return v === null || v === undefined ? "-" : `${String(v).replace(".", ",")}%`;
}

// Observações em texto para o relatório levado à consulta.
export function observacoes(adesao) {
  const linhas = [];
  if (adesao.geral.previstas === 0) return ["Ainda não há doses registradas no período."];
  linhas.push(`Foram tomadas ${adesao.geral.tomadas} de ${adesao.geral.previstas} doses previstas (${formatarPct(adesao.geral.adesao)}).`);
  const pior = adesao.porRemedio.find((r) => r.previstas > 0);
  if (pior && pior.adesao < 100) linhas.push(`Menor adesão: ${pior.nome}, com ${formatarPct(pior.adesao)} das doses tomadas.`);
  const periodos = adesao.porPeriodo.filter((p) => p.previstas >= 3).sort((a, b) => a.adesao - b.adesao);
  if (periodos.length > 1 && periodos[0].adesao < periodos[periodos.length - 1].adesao)
    linhas.push(`As falhas se concentram no período da ${periodos[0].periodo.toLowerCase()} (${formatarPct(periodos[0].adesao)} de adesão).`);
  if (adesao.geral.atrasadas)
    linhas.push(`${adesao.geral.atrasadas} doses foram tomadas com atraso (média de ${adesao.geral.atrasoMedio} minutos).`);
  if (adesao.dosesDuplas)
    linhas.push(`A placa impediu ${adesao.dosesDuplas} tentativa(s) de tomar uma dose já tomada.`);
  return linhas;
}

// ---------- Dados de demonstração ----------

// Gera duas semanas de uso simulado para quem abre o painel sem a placa.
export function dadosDemonstracao(agora = Math.floor(Date.now() / 1000), semente = 11) {
  let s = semente;
  const aleatorio = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  const remedios = [
    { id: 1, nome: "LOSARTANA", dose: "50 MG", horarios: ["08:00", "20:00"], estoque: 22 },
    { id: 2, nome: "METFORMINA", dose: "850 MG", horarios: ["08:00", "12:00", "19:00"], estoque: 13 },
    { id: 3, nome: "SINVASTATINA", dose: "20 MG", horarios: ["21:00"], estoque: 40 },
  ];
  const historico = [];
  const hojeLocal = Math.floor((agora + FUSO_HORARIO * 3600) / 86400);
  const minutoAgora = minutoLocal(agora);
  for (let d = 14; d >= 0; d--) {
    const inicioDiaUtc = (hojeLocal - d) * 86400 - FUSO_HORARIO * 3600;
    for (const r of remedios) {
      for (const h of r.horarios) {
        const minutos = horarioParaMinutos(h);
        if (d === 0 && minutos + 60 > minutoAgora) continue;   // Doses de hoje ainda abertas
        const noite = minutos >= 19 * 60;
        const p = aleatorio();
        if (p < (noite ? 0.14 : 0.04)) {
          historico.push({ instante: inicioDiaUtc + (minutos + 60) * 60, id: r.id, horario: minutos, tipo: "PERDIDA" });
        } else {
          const atraso = p < (noite ? 0.32 : 0.12) ? 16 + Math.floor(aleatorio() * 35) : Math.floor(aleatorio() * 10);
          historico.push({ instante: inicioDiaUtc + (minutos + atraso) * 60, id: r.id, horario: minutos, tipo: "TOMADA" });
        }
      }
    }
    if (d === 3) historico.push({ instante: inicioDiaUtc + (8 * 60 + 40) * 60, id: 1, horario: 480, tipo: "DOSE_DUPLA" });
  }
  historico.sort((a, b) => a.instante - b.instante);

  const doses = [];
  for (const r of remedios) for (const h of r.horarios) {
    const minutos = horarioParaMinutos(h);
    const registro = historico.find((x) => x.id === r.id && x.horario === minutos && dataLocal(x.instante) === dataLocal(agora));
    let estado = "PENDENTE";
    let confirmada = null;
    if (registro) { estado = registro.tipo === "TOMADA" ? "TOMADA" : "PERDIDA"; confirmada = registro.tipo === "TOMADA" ? minutoLocal(registro.instante) : null; }
    else if (minutoAgora >= minutos + TOLERANCIA_MIN) estado = "ATRASADA";
    else if (minutoAgora >= minutos) estado = "AVISANDO";
    doses.push({ id: r.id, horario: minutos, estado, confirmada });
  }
  doses.sort((a, b) => a.horario - b.horario);
  const versao = agora - 3 * 86400;   // Agenda enviada há três dias
  return {
    agenda: { versao, remedios },
    estado: { versao, agora, relogio: true, doses, estoque: new Map(remedios.map((r) => [r.id, r.estoque])), historico },
  };
}
