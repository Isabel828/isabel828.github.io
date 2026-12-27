// Monta os dados completos da clínica fictícia: atendimentos, estoque, usuários e histórico.

import { formatarMoeda, gerarDemonstracao, somarDias } from "./logica.js";
import { adicionarEstoqueDemonstracao, formatarQuantidade } from "./estoque.js";
import { USUARIOS_DEMONSTRACAO } from "./usuarios.js";

export function criarDemonstracao(hoje) {
  const dados = gerarDemonstracao(hoje);
  adicionarEstoqueDemonstracao(dados, hoje);
  dados.usuarios = USUARIOS_DEMONSTRACAO.map((u) => ({ ...u }));
  dados.historico = [];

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
  eventos.sort((a, b) => a.quando.localeCompare(b.quando)).forEach((e, i) => dados.historico.push({ id: i + 1, ...e }));
  return dados;
}
