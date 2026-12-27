// Painel web da família: conecta ao broker MQTT, recebe o estado da placa, envia a agenda
// e as mensagens, e calcula os indicadores de adesão.

import {
  DIAS_AVISO_ESTOQUE, ESTADOS_DOSE, EVENTOS, calcularAdesao, dadosDemonstracao, dataLocal, diasDeEstoque,
  estoqueBaixo, interpretarAgenda, interpretarEstado, mesclarHistorico, minutoLocal, minutosParaHorario,
  montarAgenda, observacoes, proximoId, validarRemedio,
} from "./logica.js";

const BROKER = "wss://broker.hivemq.com:8884/mqtt";
const PREFIXO = "lembrete-remedios";

const estado = {
  modo: null,             // "placa" ou "demonstracao"
  codigo: "",
  cliente: null,
  conectado: false,
  placaOnline: null,
  agenda: { versao: 0, remedios: [] },
  alterada: false,        // Agenda editada e ainda não enviada
  placa: null,            // Último estado publicado pela placa
  historico: [],
  diasPeriodo: 7,
};

const $ = (id) => document.getElementById(id);
const escapar = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const agoraSegundos = () => Math.floor(Date.now() / 1000);
const pct = (v) => (v === null || v === undefined ? "-" : `${v.toLocaleString("pt-BR")}%`);
const base = () => `${PREFIXO}/${estado.codigo}`;

// ---------- Armazenamento no navegador ----------

function carregarHistorico() {
  try { return JSON.parse(localStorage.getItem(`lembrete:historico:${estado.codigo}`)) || []; } catch { return []; }
}

function salvarHistorico() {
  try { localStorage.setItem(`lembrete:historico:${estado.codigo}`, JSON.stringify(estado.historico.slice(-3000))); } catch { /* sem armazenamento */ }
}

// ---------- Conexão ----------

function conectar(codigo) {
  estado.modo = "placa";
  estado.codigo = codigo;
  estado.historico = carregarHistorico();
  try { localStorage.setItem("lembrete:codigo", codigo); } catch { /* sem armazenamento */ }
  mostrarPainel();
  if (typeof mqtt === "undefined") {
    atualizarIndicadores("Biblioteca MQTT não carregou", "alerta");
    return;
  }
  const cliente = mqtt.connect(BROKER, {
    clientId: `painel-${Math.random().toString(16).slice(2, 10)}`,
    reconnectPeriod: 5000,
    connectTimeout: 10000,
  });
  estado.cliente = cliente;
  cliente.on("connect", () => {
    estado.conectado = true;
    cliente.subscribe([`${base()}/estado`, `${base()}/online`, `${base()}/agenda`], { qos: 1 });
    // Horário para a placa, caso o servidor de horário ainda não tenha respondido
    cliente.publish(`${base()}/comando`, `T;${agoraSegundos()}`);
    renderizar();
  });
  cliente.on("close", () => { estado.conectado = false; renderizar(); });
  cliente.on("message", (topico, conteudo) => {
    const texto = conteudo.toString();
    if (topico.endsWith("/online")) estado.placaOnline = texto === "1";
    if (topico.endsWith("/agenda") && !estado.alterada) estado.agenda = interpretarAgenda(texto);
    if (topico.endsWith("/estado")) {
      try {
        estado.placa = interpretarEstado(texto);
        estado.historico = mesclarHistorico(estado.historico, estado.placa.historico);
        salvarHistorico();
      } catch { /* mensagem inválida */ }
    }
    renderizar();
  });
}

function iniciarDemonstracao() {
  const demo = dadosDemonstracao();
  estado.modo = "demonstracao";
  estado.codigo = "demonstracao";
  estado.agenda = demo.agenda;
  estado.placa = demo.estado;
  estado.historico = demo.estado.historico;
  estado.placaOnline = true;
  estado.conectado = true;
  mostrarPainel();
}

function sair() {
  if (estado.cliente) estado.cliente.end(true);
  location.hash = "";
  location.reload();
}

function publicar(sufixo, texto, reter = false) {
  if (estado.modo !== "placa" || !estado.cliente || !estado.conectado) return false;
  estado.cliente.publish(`${base()}/${sufixo}`, texto, { qos: 1, retain: reter });
  return true;
}

// ---------- Dados derivados ----------

function remedioPorId(id) { return estado.agenda.remedios.find((r) => r.id === id); }

function estoqueAtual(r) {
  const daPlaca = estado.placa?.estoque?.get(r.id);
  if (daPlaca !== undefined && !estado.alterada) return daPlaca;
  return r.estoque ?? null;
}

function periodo(dias) {
  const hoje = dataLocal(estado.placa?.agora || agoraSegundos());
  const inicio = dataLocal((estado.placa?.agora || agoraSegundos()) - (dias - 1) * 86400);
  return [inicio, hoje];
}

// ---------- Renderização ----------

function mostrarPainel() {
  $("secao-acesso").hidden = true;
  $("painel").hidden = false;
  $("aviso-demonstracao").hidden = estado.modo !== "demonstracao";
  renderizar();
}

function atualizarIndicadores(textoConexao, classe) {
  const conexao = $("indicador-conexao");
  conexao.textContent = textoConexao;
  conexao.className = `indicador ${classe || ""}`;
}

function renderizar() {
  if (estado.modo === "demonstracao") atualizarIndicadores("Demonstração", "ok");
  else atualizarIndicadores(estado.conectado ? "Painel conectado" : "Conectando...", estado.conectado ? "ok" : "");
  const placa = $("indicador-placa");
  placa.textContent = estado.placaOnline === null ? "Placa: sem informação" : estado.placaOnline ? "Placa online" : "Placa offline";
  placa.className = `indicador ${estado.placaOnline === null ? "" : estado.placaOnline ? "ok" : "alerta"}`;

  renderizarIndicadores();
  renderizarDoses();
  renderizarAlertas();
  renderizarRemedios();
  renderizarAdesao();
  renderizarHistorico();
}

function renderizarIndicadores() {
  const [inicio, fim] = periodo(7);
  const adesao = calcularAdesao(estado.historico, estado.agenda.remedios, inicio, fim);
  const doses = estado.placa?.doses || [];
  const tomadasHoje = doses.filter((d) => d.estado === "TOMADA").length;
  const criticos = estado.agenda.remedios.filter((r) => estoqueBaixo(estoqueAtual(r), r.horarios.length));
  const cartoes = [
    ["Adesão (7 dias)", pct(adesao.geral.adesao), `${adesao.geral.tomadas} de ${adesao.geral.previstas} doses`],
    ["Doses de hoje", `${tomadasHoje}/${doses.length}`, "tomadas até agora"],
    ["Estoque crítico", String(criticos.length), criticos.length ? criticos.map((r) => r.nome).join(", ") : `nenhum abaixo de ${DIAS_AVISO_ESTOQUE} dias`],
    ["Doses duplas evitadas", String(adesao.dosesDuplas), "nos últimos 7 dias"],
  ];
  $("indicadores").innerHTML = cartoes.map(([rotulo, valor, detalhe]) =>
    `<div class="indicador-card"><div class="rotulo">${rotulo}</div><div class="valor">${escapar(valor)}</div><div class="detalhe">${escapar(detalhe)}</div></div>`).join("");
}

function renderizarDoses() {
  const doses = estado.placa?.doses || [];
  $("atualizado").textContent = estado.placa
    ? `Atualizado às ${minutosParaHorario(minutoLocal(estado.placa.agora))}`
    : "Aguardando a placa";
  if (!doses.length) {
    $("doses-hoje").innerHTML = `<li class="nota">${estado.placa ? "Nenhuma dose programada para hoje." : "A placa ainda não enviou o estado."}</li>`;
    return;
  }
  $("doses-hoje").innerHTML = doses.map((d) => {
    const r = remedioPorId(d.id);
    const detalhe = d.estado === "TOMADA" && d.confirmada !== null ? ` às ${minutosParaHorario(d.confirmada)}` : "";
    return `<li><span class="hora">${minutosParaHorario(d.horario)}</span>
      <span class="nome-dose">${escapar(r?.nome || `Remédio ${d.id}`)} <small>${escapar(r?.dose || "")}</small></span>
      <span class="selo ${d.estado}">${ESTADOS_DOSE[d.estado] || d.estado}${detalhe}</span></li>`;
  }).join("");
}

function renderizarAlertas() {
  const alertas = [];
  if (estado.placaOnline === false) alertas.push(["grave", "A placa está sem conexão. Os lembretes continuam funcionando nela, e o histórico será enviado quando a internet voltar."]);
  if (estado.placa && !estado.placa.relogio) alertas.push(["grave", "A placa ainda não recebeu o horário da internet."]);
  for (const d of estado.placa?.doses || []) {
    const nome = remedioPorId(d.id)?.nome || `Remédio ${d.id}`;
    if (d.estado === "ATRASADA") alertas.push(["", `${nome} das ${minutosParaHorario(d.horario)} ainda não foi confirmado.`]);
    if (d.estado === "PERDIDA") alertas.push(["grave", `${nome} das ${minutosParaHorario(d.horario)} não foi tomado.`]);
  }
  for (const r of estado.agenda.remedios) {
    const dias = diasDeEstoque(estoqueAtual(r), r.horarios.length);
    if (dias !== null && dias <= DIAS_AVISO_ESTOQUE) alertas.push(["", `${r.nome} acaba em ${dias} dia(s): ${estoqueAtual(r)} comprimidos.`]);
  }
  const hoje = dataLocal(estado.placa?.agora || agoraSegundos());
  for (const h of estado.historico.filter((x) => x.tipo === "DOSE_DUPLA" && dataLocal(x.instante) === hoje)) {
    alertas.push(["", `Tentativa de tomar ${remedioPorId(h.id)?.nome || "um remédio"} de novo às ${minutosParaHorario(minutoLocal(h.instante))}. A placa avisou que a dose já tinha sido tomada.`]);
  }
  if (estado.placa && estado.placa.versao !== estado.agenda.versao && estado.modo === "placa")
    alertas.push(["", "A placa ainda não recebeu a agenda mais recente."]);
  if (!alertas.length) alertas.push(["ok", "Nenhum alerta no momento."]);
  $("alertas").innerHTML = alertas.map(([classe, texto]) => `<li class="${classe}">${escapar(texto)}</li>`).join("");
}

function renderizarRemedios() {
  const linhas = estado.agenda.remedios.map((r) => {
    const q = estoqueAtual(r);
    const dias = diasDeEstoque(q, r.horarios.length);
    const textoEstoque = q === null ? "-" : `${q} comprimidos · ${dias} dia(s)`;
    const classe = dias !== null && dias <= DIAS_AVISO_ESTOQUE ? "estoque-baixo" : "";
    return `<tr><td>${escapar(r.nome)}</td><td>${escapar(r.dose || "-")}</td><td>${escapar(r.horarios.join(", "))}</td>
      <td class="${classe}">${escapar(textoEstoque)}</td>
      <td class="acoes-linha"><button type="button" data-editar="${r.id}">Editar</button><button type="button" data-remover="${r.id}">Remover</button></td></tr>`;
  });
  $("tabela-remedios").innerHTML = linhas.join("") || `<tr><td colspan="5" class="nota">Nenhum remédio cadastrado.</td></tr>`;
  $("enviar-agenda").disabled = !estado.alterada;
  $("situacao-agenda").textContent = estado.alterada
    ? "Há alterações que ainda não foram enviadas para a placa."
    : estado.agenda.versao > 1e9 ? `Agenda enviada em ${new Date(estado.agenda.versao * 1000).toLocaleString("pt-BR").slice(0, 17)}` : "";
}

function barra(item) {
  const total = item.previstas || 1;
  const noHorario = (100 * item.noHorario) / total;
  const atrasadas = (100 * item.atrasadas) / total;
  return `<div class="barra-linha"><div class="barra-topo"><span>${escapar(item.nome || item.periodo)}</span>
    <span>${pct(item.adesao)}</span></div>
    <div class="barra"><div class="no-horario" style="width:${noHorario}%"></div><div class="atrasada" style="width:${atrasadas}%"></div></div>
    <div class="barra-legenda">${item.tomadas} de ${item.previstas} doses · ${item.atrasadas} atrasadas · ${item.perdidas} não tomadas</div></div>`;
}

function renderizarAdesao() {
  const [inicio, fim] = periodo(estado.diasPeriodo);
  const adesao = calcularAdesao(estado.historico, estado.agenda.remedios, inicio, fim);
  $("adesao-remedios").innerHTML = adesao.porRemedio.map(barra).join("") || `<p class="nota">Sem doses registradas no período.</p>`;
  $("adesao-periodos").innerHTML = adesao.porPeriodo.filter((p) => p.previstas).map(barra).join("") || `<p class="nota">Sem doses registradas no período.</p>`;
}

function renderizarHistorico() {
  const itens = estado.historico.filter((h) => h.tipo !== "INICIO").slice(-60).reverse();
  $("tabela-historico").innerHTML = itens.map((h) => {
    const data = new Date((h.instante - 3 * 3600) * 1000).toISOString();
    const quando = `${data.slice(8, 10)}/${data.slice(5, 7)} ${data.slice(11, 16)}`;
    const r = remedioPorId(h.id);
    return `<tr><td>${quando}</td><td>${escapar(r?.nome || `Remédio ${h.id}`)} (${minutosParaHorario(h.horario)})</td><td>${EVENTOS[h.tipo] || h.tipo}</td></tr>`;
  }).join("") || `<tr><td colspan="3" class="nota">Sem registros ainda.</td></tr>`;
}

// ---------- Relatório para o médico ----------

function abrirRelatorio() {
  const [inicio, fim] = periodo(30);
  const adesao = calcularAdesao(estado.historico, estado.agenda.remedios, inicio, fim);
  const formatar = (d) => d.split("-").reverse().join("/");
  const linhas = adesao.porRemedio.map((r) => {
    const rem = remedioPorId(r.id);
    return `<tr><td>${escapar(r.nome)} ${escapar(rem?.dose || "")}</td><td>${escapar(rem?.horarios.join(", ") || "-")}</td>
      <td>${r.previstas}</td><td>${r.tomadas}</td><td>${pct(r.adesao)}</td><td>${r.atrasadas}</td><td>${r.perdidas}</td></tr>`;
  }).join("");
  const periodos = adesao.porPeriodo.filter((p) => p.previstas).map((p) =>
    `<tr><td>${p.periodo}</td><td>${p.previstas}</td><td>${pct(p.adesao)}</td><td>${p.atrasadas}</td></tr>`).join("");
  $("relatorio").innerHTML = `
    <h2>Relatório de adesão ao tratamento</h2>
    <p>Paciente: <input id="nome-paciente" placeholder="Nome do paciente" style="min-width:260px"></p>
    <p>Período: ${formatar(inicio)} a ${formatar(fim)} · ${adesao.dias} dias com registros · emitido em ${new Date().toLocaleDateString("pt-BR")}</p>
    <h3>Resumo</h3>
    <ul>${observacoes(adesao).map((t) => `<li>${escapar(t)}</li>`).join("")}</ul>
    <h3>Por remédio</h3>
    <table><thead><tr><th>Remédio</th><th>Horários</th><th>Previstas</th><th>Tomadas</th><th>Adesão</th><th>Com atraso</th><th>Não tomadas</th></tr></thead><tbody>${linhas}</tbody></table>
    <h3>Por período do dia</h3>
    <table><thead><tr><th>Período</th><th>Previstas</th><th>Adesão</th><th>Com atraso</th></tr></thead><tbody>${periodos}</tbody></table>
    <p class="nota">Registro feito a partir das confirmações no dispositivo BitDogLab. Uma dose confirmada indica que a pessoa apertou o botão, não comprova a ingestão. Este relatório apoia, mas não substitui, a avaliação do profissional de saúde.</p>
    <div class="acoes-relatorio"><button type="button" class="primario" id="imprimir">Imprimir ou salvar em PDF</button><button type="button" id="fechar-relatorio">Voltar ao painel</button></div>`;
  $("painel").hidden = true;
  $("relatorio").hidden = false;
  $("imprimir").onclick = () => window.print();
  $("fechar-relatorio").onclick = () => { $("relatorio").hidden = true; $("painel").hidden = false; };
  window.scrollTo(0, 0);
}

// ---------- Edição da agenda ----------

function abrirFormulario(r) {
  $("form-remedio").hidden = false;
  $("remedio-id").value = r?.id ?? "";
  $("remedio-nome").value = r?.nome ?? "";
  $("remedio-dose").value = r?.dose ?? "";
  $("remedio-horarios").value = r?.horarios.join(", ") ?? "";
  const q = r ? estoqueAtual(r) : null;
  $("remedio-estoque").value = q ?? "";
  $("erro-remedio").textContent = "";
  $("remedio-nome").focus();
}

function salvarFormulario(evento) {
  evento.preventDefault();
  const id = $("remedio-id").value ? Number($("remedio-id").value) : null;
  const remedio = {
    id: id ?? proximoId(estado.agenda.remedios),
    nome: $("remedio-nome").value,
    dose: $("remedio-dose").value,
    horarios: $("remedio-horarios").value.split(/[,\s]+/).filter(Boolean).map((h) => (h.length === 4 ? `0${h}` : h)),
    estoque: $("remedio-estoque").value === "" ? null : Number($("remedio-estoque").value),
  };
  const erros = validarRemedio(remedio);
  if (!id && estado.agenda.remedios.length >= 8) erros.push("Cadastre no máximo 8 remédios.");
  if (erros.length) { $("erro-remedio").textContent = erros.join(" "); return; }
  // Mantém o estoque atual dos demais remédios antes de editar
  const lista = estado.agenda.remedios.map((r) => ({ ...r, estoque: estoqueAtual(r) }));
  const normalizado = interpretarAgenda(montarAgenda([remedio], 0)).remedios[0];
  const posicao = lista.findIndex((r) => r.id === remedio.id);
  if (posicao >= 0) lista[posicao] = normalizado; else lista.push(normalizado);
  estado.agenda = { ...estado.agenda, remedios: lista };
  estado.alterada = true;
  $("form-remedio").hidden = true;
  renderizar();
}

function remover(id) {
  const r = remedioPorId(id);
  if (!r || !confirm(`Remover ${r.nome} da agenda?`)) return;
  estado.agenda = { ...estado.agenda, remedios: estado.agenda.remedios.filter((x) => x.id !== id).map((x) => ({ ...x, estoque: estoqueAtual(x) })) };
  estado.alterada = true;
  renderizar();
}

function enviarAgenda() {
  const versao = agoraSegundos();
  const texto = montarAgenda(estado.agenda.remedios, versao);
  if (estado.modo === "demonstracao") {
    estado.agenda.versao = versao;
    estado.alterada = false;
    $("situacao-agenda").textContent = "Na demonstração, a agenda não é enviada a uma placa.";
    renderizarRemedios();
    return;
  }
  if (publicar("agenda", texto, true)) {
    estado.agenda = interpretarAgenda(texto);
    estado.alterada = false;
    renderizar();
  } else {
    $("situacao-agenda").textContent = "Sem conexão com o broker. Tente novamente.";
  }
}

function enviarMensagem(evento) {
  evento.preventDefault();
  const texto = $("mensagem").value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\x20-\x7E]/g, "").trim();
  if (!texto) return;
  if (estado.modo === "demonstracao") {
    $("situacao-mensagem").textContent = "Na demonstração, a mensagem não é enviada a uma placa.";
  } else if (publicar("comando", `MSG;${texto}`)) {
    $("situacao-mensagem").textContent = `Mensagem enviada às ${new Date().toLocaleTimeString("pt-BR").slice(0, 5)}.`;
    $("mensagem").value = "";
  } else {
    $("situacao-mensagem").textContent = "Sem conexão com o broker. Tente novamente.";
  }
}

// ---------- Eventos da página ----------

$("form-acesso").addEventListener("submit", (e) => { e.preventDefault(); conectar($("codigo").value.trim()); });
$("botao-demonstracao").addEventListener("click", iniciarDemonstracao);
$("sair-demonstracao").addEventListener("click", sair);
$("botao-novo").addEventListener("click", () => abrirFormulario(null));
$("cancelar-remedio").addEventListener("click", () => { $("form-remedio").hidden = true; });
$("form-remedio").addEventListener("submit", salvarFormulario);
$("enviar-agenda").addEventListener("click", enviarAgenda);
$("form-mensagem").addEventListener("submit", enviarMensagem);
$("botao-relatorio").addEventListener("click", abrirRelatorio);
$("tabela-remedios").addEventListener("click", (e) => {
  const editar = e.target.dataset.editar;
  const removerId = e.target.dataset.remover;
  if (editar) abrirFormulario(remedioPorId(Number(editar)));
  if (removerId) remover(Number(removerId));
});
$("seletor-periodo").addEventListener("click", (e) => {
  if (!e.target.dataset.dias) return;
  estado.diasPeriodo = Number(e.target.dataset.dias);
  for (const b of $("seletor-periodo").children) b.classList.toggle("ativo", b === e.target);
  renderizarAdesao();
});

// Abre direto a demonstração com #demonstracao; lembra o último código usado
if (location.hash === "#demonstracao") iniciarDemonstracao();
else {
  try { $("codigo").value = localStorage.getItem("lembrete:codigo") || ""; } catch { /* sem armazenamento */ }
}
