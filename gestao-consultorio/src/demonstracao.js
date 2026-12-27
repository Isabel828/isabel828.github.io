// Monta os dados completos da clínica fictícia: atendimentos, estoque, usuários e histórico.

import { formatarMoeda, gerarDemonstracao, somarDias } from "./logica.js?v=202612270833";
import { adicionarEstoqueDemonstracao, formatarQuantidade } from "./estoque.js?v=202612270833";
import { USUARIOS_DEMONSTRACAO } from "./usuarios.js?v=202612270833";
import { adicionarSatisfacaoDemonstracao } from "./satisfacao.js?v=202612270833";

// Convite pronto para quem quiser testar a entrada de uma nova secretária na demonstração.
export const CONVITE_DEMONSTRACAO = "7KQM-4TXA";

export function criarDemonstracao(hoje) {
  const dados = gerarDemonstracao(hoje);
  adicionarEstoqueDemonstracao(dados, hoje);
  // Um dia de trabalho movimentado: traz alguns atendimentos da próxima semana para hoje
  const horarios = ["14:00", "15:30", "17:00"].filter((h) => !dados.atendimentos.some((a) => a.data === hoje && a.hora === h));
  const futuros = dados.atendimentos.filter((a) => a.status === "AGENDADO" && a.data >= somarDias(hoje, 3) && a.data <= somarDias(hoje, 10));
  const faltamHoje = Math.max(0, 3 - dados.atendimentos.filter((a) => a.data === hoje && a.status === "AGENDADO").length);
  futuros.slice(0, Math.min(faltamHoje, horarios.length)).forEach((a, i) => { a.data = hoje; a.hora = horarios[i]; });
  adicionarSatisfacaoDemonstracao(dados, hoje);
  dados.usuarios = USUARIOS_DEMONSTRACAO.map((u) => ({ ...u }));
  dados.historico = [];
  dados.criadaEm = somarDias(hoje, -185);
  dados.convites = [
    { codigo: "Q3HN-8WZD", perfil: "SECRETARIA", criadoPor: 1, criadoEm: somarDias(hoje, -40), expiraEm: somarDias(hoje, -33), usadoPor: null, usadoEm: null, cancelado: false },
    { codigo: CONVITE_DEMONSTRACAO, perfil: "SECRETARIA", criadoPor: 1, criadoEm: somarDias(hoje, -1), expiraEm: somarDias(hoje, 6), usadoPor: null, usadoEm: null, cancelado: false },
  ];

  // Histórico dos últimos dias, a partir do que já aconteceu nos dados
  const eventos = [];
  const nome = (id) => dados.pacientes.find((p) => p.id === id)?.nome;
  const horaFicticia = (i) => `${String(8 + (i * 5) % 10).padStart(2, "0")}:${String((i * 17) % 60).padStart(2, "0")}`;
  const desde = somarDias(hoje, -10);
  dados.pagamentos.filter((p) => p.data >= desde).forEach((p, i) => {
    const o = dados.orcamentos.find((x) => x.id === p.orcamentoId);
    eventos.push({ quando: `${p.data}T${horaFicticia(i)}`, usuarioId: 2, acao: `Registrou pagamento de ${formatarMoeda(p.valor)} (${p.forma}) de ${nome(o.pacienteId)}` });
  });
  dados.atendimentos.filter((a) => a.data >= desde && a.data <= hoje && a.status !== "AGENDADO").forEach((a, i) => {
    eventos.push({ quando: `${a.data}T${a.hora}`, usuarioId: 2, acao: `${a.status === "REALIZADO" ? "Marcou como realizado" : "Registrou falta"}: ${nome(a.pacienteId)}` });
  });
  dados.movimentos.filter((m) => m.data >= somarDias(hoje, -30) && m.tipo !== "SAIDA").forEach((m, i) => {
    const p = dados.produtos.find((x) => x.id === m.produtoId);
    const lote = dados.lotes.find((l) => l.id === m.loteId);
    const texto = m.tipo === "ENTRADA" ? `Registrou entrada de ${formatarQuantidade(m.quantidade, p.unidade)} de ${p.nome} (lote ${lote.lote})`
      : `Ajustou o estoque de ${p.nome} (lote ${lote.lote}): ${m.motivo}`;
    eventos.push({ quando: `${m.data}T${horaFicticia(i + 3)}`, usuarioId: 1, acao: texto });
  });
  (dados.pesquisas || []).filter((p) => p.data >= desde).forEach((p, i) => {
    eventos.push({ quando: `${p.data}T${horaFicticia(i + 7)}`, usuarioId: 2, acao: `Registrou nota ${p.nota} na pesquisa de ${nome(p.pacienteId)}` });
  });
  eventos.push({ quando: `${somarDias(hoje, -1)}T17:42`, usuarioId: 1, acao: `Gerou convite para secretária (código ${CONVITE_DEMONSTRACAO})` });
  eventos.sort((a, b) => a.quando.localeCompare(b.quando)).forEach((e, i) => dados.historico.push({ id: i + 1, ...e }));
  return dados;
}
