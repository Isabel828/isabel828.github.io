// Interface do sistema de gestão do consultório. Os dados ficam no armazenamento do
// navegador (localStorage); as regras de negócio estão em logica.js.

import {
  FORMAS_PAGAMENTO, ORIGENS, PERFIS, SEGMENTOS, STATUS_ATENDIMENTO, STATUS_ORCAMENTO, comparecimentoPorMes, conversaoPorOrigem,
  diagnostico, historicoRetornos, plural, mensagemReativacao, perfilPacientes, resumoFidelizacao,
  faturamentoPorMes, formatarData, formatarMoeda, formatarTelefone, indicadores, linkWhatsApp,
  mensagemCobranca, mensagemLembrete, mensagemOrcamento, mensagemRetorno, normalizarTelefone, orcamentoVencido, paraCSV,
  pode, proximoId, rankingProcedimentos, retornosPendentes, saldoOrcamento, situacaoPagamento, somarDias,
  telefoneDuplicado, totalOrcamento, validarPaciente, valorPago,
} from "./logica.js?v=202612270842";
import {
  TIPOS_MOVIMENTO, ajustarLote, aplicarBaixa, consumoNoPeriodo, custoMateriais, formatarQuantidade, lotesDoPaciente, lotesEmAlerta,
  pacientesDoLote, planejarBaixa, registrarEntrada, situacaoEstoque, validarEntrada, valorEmEstoque,
} from "./estoque.js?v=202612270842";
import {
  ACESSOS_DEMONSTRACAO, autenticar, criarUsuario, normalizarEmail, podeDesativar, problemaNaSenha, registrarAcao, segundosBloqueado,
  trocarSenha, validarUsuario,
} from "./usuarios.js?v=202612270842";
import { CONVITE_DEMONSTRACAO, criarDemonstracao } from "./demonstracao.js?v=202612270842";
import { conferirResposta, desenharDesafio, gerarDesafio, precisaVerificacaoNoLogin } from "./verificacao.js?v=202612270842";
import {
  CONFIRMACAO, GRUPOS_NPS, calcularNPS, classificarNota, faltasPorConfirmacao, mensagemPesquisa, notaPorProcedimento, npsPorMes,
  pesquisasNoPeriodo, pesquisasPendentes, registrarPesquisa, remarcar, resumoDoDia, situacaoConfirmacao, zonaNPS,
} from "./satisfacao.js?v=202612270842";
import { SITUACAO_CONVITE, aceitarConvite, criarClinicaVazia, criarConvite, iniciais, normalizarCodigo, situacaoConvite, validarClinica } from "./clinica.js?v=202612270842";

const hoje = () => new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);   // Horário de Brasília/Fortaleza

// Cada clínica fica em uma chave própria do armazenamento; a lista de clínicas fica em outra.
// A clínica de demonstração ("demo") é criada na primeira visita.
const PREFIXO = "consultorio:v3";
const CHAVE_CLINICAS = `${PREFIXO}:clinicas`;
const chaveClinica = (id) => `${PREFIXO}:clinica:${id}`;

function listaClinicas() {
  try { return JSON.parse(localStorage.getItem(CHAVE_CLINICAS)) || []; } catch { return []; }
}

function lerClinica(id) {
  try { return JSON.parse(localStorage.getItem(chaveClinica(id))); } catch { return null; }
}

function gravarClinica(id, d) {
  localStorage.setItem(chaveClinica(id), JSON.stringify(d));
  const lista = listaClinicas().filter((c) => c.id !== id);
  lista.push({ id, nome: d.clinica });
  localStorage.setItem(CHAVE_CLINICAS, JSON.stringify(lista));
}

function garantirDemonstracao() {
  const d = lerClinica("demo");
  if (d?.usuarios && d.pesquisas) return d;
  const nova = criarDemonstracao(hoje());
  try { gravarClinica("demo", nova); } catch { /* navegador sem armazenamento: segue em memória */ }
  return nova;
}

const emailsCadastrados = () => listaClinicas().flatMap((c) => (lerClinica(c.id)?.usuarios || []).map((u) => u.email));

const sessao = (() => { try { return JSON.parse(sessionStorage.getItem("consultorio:sessao")) || {}; } catch { return {}; } })();
let clinicaId = sessao.clinicaId && lerClinica(sessao.clinicaId) ? sessao.clinicaId : "demo";
let dados = clinicaId === "demo" ? garantirDemonstracao() : lerClinica(clinicaId);
let usuario = dados.usuarios.find((u) => u.id === sessao.usuarioId && u.ativo) || null;
let perfil = usuario?.perfil || null;
let periodoPainel = 30;

const $ = (id) => document.getElementById(id);
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// ---------- Dados ----------

// Data e hora local (Brasília/Fortaleza) para o histórico.
const agora = () => new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 16);

function registrar(acao) {
  if (usuario) registrarAcao(dados, usuario.id, acao, agora());
}

const nomeUsuario = (id) => dados.usuarios.find((u) => u.id === id)?.nome || "-";

function salvar() {
  try { gravarClinica(clinicaId, dados); } catch { avisar("Não foi possível salvar neste navegador."); }
}

function iniciarSessao(id, d, u) {
  clinicaId = id;
  dados = d;
  usuario = u;
  perfil = u.perfil;
  u.ultimoAcesso = agora();
  sessionStorage.setItem("consultorio:sessao", JSON.stringify({ clinicaId: id, usuarioId: u.id }));
  registrar("Entrou no sistema");
  salvar();
  location.hash = PERFIS[perfil].areas[0];
  renderizar();
}

const paciente = (id) => dados.pacientes.find((p) => p.id === id);
const procedimento = (id) => dados.procedimentos.find((p) => p.id === id);
const orcamento = (id) => dados.orcamentos.find((o) => o.id === id);

function avisar(texto) {
  const a = $("aviso");
  a.textContent = texto;
  a.hidden = false;
  clearTimeout(avisar.t);
  avisar.t = setTimeout(() => { a.hidden = true; }, 3200);
}

// ---------- Janela (formulários) ----------

function abrirJanela(titulo, corpo, acoes) {
  $("janela-titulo").textContent = titulo;
  $("janela-corpo").innerHTML = corpo;
  $("janela-erro").textContent = "";
  $("janela-acoes").innerHTML = "";
  for (const a of acoes) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = a.texto;
    if (a.classe) b.className = a.classe;
    b.onclick = () => { const r = a.acao ? a.acao() : true; if (r !== false) $("janela").close(); };
    $("janela-acoes").appendChild(b);
  }
  $("janela").showModal();
}

function erroJanela(texto) { $("janela-erro").textContent = texto; return false; }

// ---------- WhatsApp ----------

// Mostra a mensagem para a secretária conferir e, então, abre o WhatsApp com o texto pronto.
// O clique em "Abrir no WhatsApp" é direto do usuário, o que evita o bloqueio de janelas.
// Pacientes de demonstração têm telefone fictício: para eles o WhatsApp não é aberto.
function enviarWhatsApp(p, mensagem, aoEnviar) {
  const acoes = [{ texto: "Fechar" }, { texto: "Copiar mensagem", acao: () => {
    navigator.clipboard?.writeText(mensagem).then(() => avisar("Mensagem copiada."), () => avisar("Não foi possível copiar."));
    if (aoEnviar) aoEnviar();
    return false;
  } }];
  if (p.exemplo && aoEnviar) acoes.push({ texto: "Marcar como enviada", classe: "primario", acao: () => { aoEnviar(); return true; } });
  if (!p.exemplo) acoes.push({ texto: "Abrir no WhatsApp", classe: "whatsapp", acao: () => {
    window.open(linkWhatsApp(p.telefone, mensagem), "_blank", "noopener");
    if (aoEnviar) aoEnviar();
    return true;
  } });
  const nota = p.exemplo
    ? "Este paciente é de demonstração, com telefone fictício, então o WhatsApp não é aberto. Para testar o envio, cadastre um paciente com o seu próprio número."
    : `Para ${esc(p.nome)} · ${formatarTelefone(p.telefone)}. Se a conversa já estiver aberta no WhatsApp com outro texto digitado, apague o rascunho antes de enviar.`;
  abrirJanela("Mensagem pelo WhatsApp", `<div class="mensagem-previa">${esc(mensagem)}</div><p class="nota">${nota}</p>`, acoes);
}

// ---------- Navegação ----------

const AREAS = {
  painel: { titulo: "Painel", render: renderPainel },
  agenda: { titulo: "Agenda", render: renderAgenda },
  pacientes: { titulo: "Pacientes", render: renderPacientes },
  orcamentos: { titulo: "Orçamentos", render: renderOrcamentos },
  financeiro: { titulo: "Financeiro", render: renderFinanceiro },
  retornos: { titulo: "Retornos", render: renderRetornos },
  satisfacao: { titulo: "Satisfação", render: renderSatisfacao },
  fidelizacao: { titulo: "Fidelização", render: renderFidelizacao },
  estoque: { titulo: "Estoque", render: renderEstoque },
  usuarios: { titulo: "Usuários", render: renderUsuarios },
  procedimentos: { titulo: "Procedimentos", render: renderProcedimentos },
};

function areaAtual() {
  const pedida = location.hash.slice(1);
  if (pode(perfil, pedida)) return pedida;
  return PERFIS[perfil].areas[0];
}

function renderizar() {
  if (!perfil) { $("tela-entrada").hidden = false; $("aplicacao").hidden = true; return; }
  $("tela-entrada").hidden = true;
  $("aplicacao").hidden = false;
  $("nome-clinica").textContent = dados.clinica;
  $("sinal-clinica").textContent = iniciais(dados.clinica);
  $("perfil-atual").textContent = usuario.nome;
  $("perfil-papel").textContent = PERFIS[perfil].nome;
  $("botao-opcoes").hidden = perfil !== "GESTOR";
  const area = areaAtual();
  const pendentes = retornosPendentes(dados, hoje()).filter((r) => r.diasAtraso > 0 && !r.contatadoEm).length;
  const grupos = [["Atendimento", ["agenda", "pacientes", "orcamentos", "retornos", "satisfacao"]], ["Gestão", ["painel", "financeiro", "fidelizacao", "estoque", "procedimentos"]], ["Administração", ["usuarios"]]];
  const semConfirmar = dados.atendimentos.filter((x) => x.status === "AGENDADO" && x.data >= hoje() && x.data <= somarDias(hoje(), 1) && x.confirmacao !== "CONFIRMADO").length;
  const alertasEstoque = perfil === "GESTOR" ? situacaoEstoque(dados, hoje()).filter((x) => x.situacao !== "OK").length + lotesEmAlerta(dados, hoje()).length : 0;
  $("menu").innerHTML = grupos.map(([nome, areas]) => {
    const visiveis = areas.filter((a) => PERFIS[perfil].areas.includes(a));
    if (!visiveis.length) return "";
    return `<div class="grupo-menu">${nome}</div>` + visiveis.map((a) =>
      `<a href="#${a}" class="${a === area ? "ativo" : ""}"><span>${AREAS[a].titulo}</span>${a === "retornos" && pendentes ? `<span class="contador" title="Retornos atrasados sem contato">${pendentes}</span>` : ""}${a === "agenda" && semConfirmar ? `<span class="contador neutro" title="Atendimentos de hoje e amanhã sem confirmação">${semConfirmar}</span>` : ""}${a === "estoque" && alertasEstoque ? `<span class="contador" title="Produtos abaixo do mínimo ou lotes vencendo">${alertasEstoque}</span>` : ""}</a>`).join("");
  }).join("");
  $("data-hoje").textContent = new Date(`${hoje()}T12:00:00Z`).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  $("conteudo").innerHTML = "";
  AREAS[area].render($("conteudo"));
  document.title = `${AREAS[area].titulo} · Gestão do Consultório`;
}

// Faixa de números: o primeiro em destaque, os demais em linha.
function resumo(itens) {
  const [principal, ...resto] = itens;
  return `<section class="resumo">
    <div class="resumo-principal"><span class="rotulo">${esc(principal[0])}</span><strong>${esc(principal[1])}</strong><span class="detalhe">${esc(principal[2])}</span></div>
    <div class="resumo-itens">${resto.map(([r, v, d]) => `<div class="resumo-item"><span class="rotulo">${esc(r)}</span><strong>${esc(v)}</strong><span class="detalhe">${esc(d)}</span></div>`).join("")}</div>
  </section>`;
}

// ---------- Painel ----------

function graficoMensal(meses) {
  const largura = 560, altura = 220, margem = 34;
  const maximo = Math.max(...meses.map((m) => m.total), 1);
  const passo = (largura - margem) / meses.length;
  const nomes = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  const barras = meses.map((m, i) => {
    const h = ((altura - 50) * m.total) / maximo;
    const x = margem + i * passo + passo * 0.18;
    const w = passo * 0.64;
    const y = altura - 26 - h;
    const valor = m.total >= 1000 ? `${(m.total / 1000).toFixed(1).replace(".", ",")} mil` : Math.round(m.total);
    return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="url(#barra-fat)"><title>${formatarMoeda(m.total)}</title></rect>
      <text x="${x + w / 2}" y="${y - 6}" text-anchor="middle" font-size="12" fill="#1c2430">${valor}</text>
      <text x="${x + w / 2}" y="${altura - 8}" text-anchor="middle" font-size="12" fill="#5b6573">${nomes[Number(m.mes.slice(5)) - 1]}</text>`;
  }).join("");
  return `<svg viewBox="0 0 ${largura} ${altura}" role="img" aria-label="Faturamento por mês">
    <defs><linearGradient id="barra-fat" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4a76a8"/><stop offset="1" stop-color="#2c4a6e"/></linearGradient></defs>
    <line x1="${margem}" y1="${altura - 26}" x2="${largura}" y2="${altura - 26}" stroke="#d6dde6"/>${barras}</svg>`;
}

function barrasHorizontais(lista, rotulo, valor, texto) {
  const maximo = Math.max(...lista.map(valor), 1);
  return lista.map((x) => `<div class="barra-h"><div class="topo-barra"><span>${esc(rotulo(x))}</span><span>${esc(texto(x))}</span></div>
    <div class="trilho"><div class="preenchido" style="width:${(100 * valor(x)) / maximo}%"></div></div></div>`).join("") || `<p class="nota">Sem dados no período.</p>`;
}

function frasesEstoque() {
  const baixos = situacaoEstoque(dados, hoje()).filter((x) => x.situacao !== "OK");
  const alertas = lotesEmAlerta(dados, hoje());
  const frases = baixos.map((x) => `${x.produto.nome} está ${x.situacao === "ZERADO" ? "em falta" : `abaixo do mínimo (${formatarQuantidade(x.quantidade, x.produto.unidade)} de ${formatarQuantidade(x.produto.minimo)})`}.`);
  const vencidos = alertas.filter((x) => x.vencido).length;
  if (vencidos) frases.push(`${plural(vencidos, "lote vencido", "lotes vencidos")} ainda no estoque: separe para descarte.`);
  if (alertas.length - vencidos) frases.push(`${plural(alertas.length - vencidos, "lote vence", "lotes vencem")} nos próximos 30 dias.`);
  return frases;
}

// Bloco do dia: atendimentos de hoje com a confirmação e o que precisa de atenção.
function blocoHoje() {
  const dia = resumoDoDia(dados.atendimentos, hoje());
  const amanha = resumoDoDia(dados.atendimentos, somarDias(hoje(), 1));
  const amanhaSemConfirmar = amanha.lista.filter((a) => a.status === "AGENDADO" && a.confirmacao !== "CONFIRMADO").length;
  const retornos = retornosPendentes(dados, hoje()).filter((r) => r.diasAtraso > 0 && !r.contatadoEm).length;
  const pesquisas = pesquisasPendentes(dados, hoje()).filter((a) => !a.pesquisaEnviadaEm).length;
  const estoque = situacaoEstoque(dados, hoje()).filter((x) => x.situacao !== "OK").length + lotesEmAlerta(dados, hoje()).length;
  const pendencias = [
    [amanhaSemConfirmar, `${plural(amanhaSemConfirmar, "atendimento", "atendimentos")} de amanhã sem confirmação`, "agenda"],
    [retornos, `${plural(retornos, "retorno atrasado", "retornos atrasados")} para contatar`, "retornos"],
    [pesquisas, `${plural(pesquisas, "pesquisa de satisfação", "pesquisas de satisfação")} para enviar`, "satisfacao"],
    [estoque, `${plural(estoque, "alerta", "alertas")} no estoque`, "estoque"],
  ].filter(([n]) => n > 0);
  return `<section class="cartao hoje"><div class="cartao-topo"><h2>Hoje na clínica</h2><button type="button" class="pequeno" data-ir="agenda">Abrir agenda</button></div>
    <div class="hoje-numeros">
      <div><strong>${dia.total}</strong><span>${dia.total === 1 ? "atendimento" : "atendimentos"}</span></div>
      <div><strong>${dia.confirmados + dia.realizados}</strong><span>confirmados ou realizados</span></div>
      <div><strong>${dia.aguardando + dia.semLembrete}</strong><span>sem confirmação</span></div>
    </div>
    <table class="tabela compacta"><tbody>${dia.lista.map((a) => {
      const conf = situacaoConfirmacao(a);
      const selo = a.status !== "AGENDADO" ? `<span class="selo ${a.status}">${STATUS_ATENDIMENTO[a.status]}</span>`
        : `<span class="selo ${{ CONFIRMADO: "APROVADO", AGUARDANDO: "aviso", SEM_LEMBRETE: "" }[conf]}">${CONFIRMACAO[conf]}</span>`;
      return `<tr><td style="width:52px"><strong>${a.hora}</strong></td><td>${esc(paciente(a.pacienteId)?.nome)}<div class="nota">${esc(procedimento(a.procedimentoId)?.nome)}</div></td><td class="acoes">${selo}</td></tr>`;
    }).join("") || '<tr><td class="vazio">Nenhum atendimento marcado para hoje.</td></tr>'}</tbody></table>
    <div class="pendencias"><span class="rotulo">Precisa de atenção</span>${pendencias.map(([, texto, area]) => `<button type="button" class="pendencia" data-ir="${area}">${esc(texto)}<span>›</span></button>`).join("") || '<p class="nota">Nada pendente. Tudo em dia.</p>'}</div>
  </section>`;
}

// Lista de primeiros passos para uma clínica recém-criada; some quando tudo estiver feito.
function primeirosPassos() {
  const passos = [
    ["Revisar procedimentos e preços", (dados.historico || []).some((h) => h.acao.includes("procedimento")), "procedimentos"],
    ["Convidar a secretária", dados.usuarios.length > 1 || (dados.convites || []).length > 0, "usuarios"],
    ["Cadastrar o primeiro paciente", dados.pacientes.length > 0, "pacientes"],
    ["Cadastrar os produtos do estoque", dados.produtos.length > 0, "estoque"],
  ];
  if (passos.every(([, feito]) => feito)) return "";
  const feitos = passos.filter(([, feito]) => feito).length;
  return `<section class="cartao primeiros-passos"><div class="cartao-topo"><h2>Primeiros passos</h2><span class="nota">${feitos} de ${passos.length} concluídos</span></div>
    <div class="passos">${passos.map(([texto, feito, area], i) => `<button type="button" class="passo ${feito ? "feito" : ""}" data-ir="${area}"><span class="numero-passo">${feito ? "✓" : i + 1}</span>${esc(texto)}</button>`).join("")}</div></section>`;
}

function renderPainel(el) {
  const fim = hoje();
  const inicio = somarDias(fim, -(periodoPainel - 1));
  const ind = indicadores(dados, inicio, fim, fim);
  const ranking = rankingProcedimentos(dados, inicio, fim);
  const origens = conversaoPorOrigem(dados, inicio, fim);
  const retornos = retornosPendentes(dados, fim);
  const cartoes = [
    ["Faturamento", formatarMoeda(ind.faturamento), `pagamentos recebidos em ${periodoPainel} dias`],
    ["Ticket médio", formatarMoeda(ind.ticketMedio), "por paciente pagante"],
    ["Conversão", ind.orcamentos ? `${String(ind.conversao).replace(".", ",")}%` : "-", ind.orcamentos ? `${ind.aprovados} de ${ind.orcamentos} orçamentos` : "nenhum orçamento decidido"],
    ["A receber", formatarMoeda(ind.aReceber), "tratamentos aprovados"],
    ["Novos pacientes", String(ind.novosPacientes), "cadastrados no período"],
    ["Faltas", ind.realizados + ind.faltas ? `${String(ind.taxaFaltas).replace(".", ",")}%` : "-", ind.realizados + ind.faltas ? `${ind.faltas} de ${ind.realizados + ind.faltas} atendimentos` : "nenhum atendimento no período"],
  ];
  const meses = faturamentoPorMes(dados.pagamentos, fim, 6);
  const fechados = meses.slice(0, -1);
  const media = fechados.length ? fechados.reduce((t, m) => t + m.total, 0) / fechados.length : 0;
  const melhor = [...meses].sort((x, y) => y.total - x.total)[0];
  const nomeMes = (m) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString("pt-BR", { month: "long", timeZone: "UTC" });
  const pagos = dados.pagamentos.filter((x) => x.data >= inicio && x.data <= fim);
  const totalPago = pagos.reduce((t, x) => t + x.valor, 0);
  const formas = FORMAS_PAGAMENTO.map((forma) => {
    const total = pagos.filter((x) => x.forma === forma).reduce((t, x) => t + x.valor, 0);
    return { forma, total, pct: totalPago ? Math.round((1000 * total) / totalPago) / 10 : 0 };
  }).filter((x) => x.total > 0).sort((a, b) => b.total - a.total);
  const confirmacoes = faltasPorConfirmacao(dados.atendimentos, inicio, fim);
  const nps = calcularNPS(pesquisasNoPeriodo(dados.pesquisas || [], somarDias(fim, -89), fim));
  const frases = [...diagnostico(ind, ranking, origens, retornos)];
  if (confirmacoes.confirmados.total >= 5 && confirmacoes.naoConfirmados.total >= 5)
    frases.push(`Quem confirmou a presença faltou ${numeroBR(confirmacoes.confirmados.taxa)}% das vezes; quem não confirmou, ${numeroBR(confirmacoes.naoConfirmados.taxa)}%.`);
  if (nps.total) frases.push(`NPS dos últimos 90 dias: ${nps.nps} (${zonaNPS(nps.nps)}), com ${plural(nps.total, "resposta")}.`);
  frases.push(...frasesEstoque());
  el.innerHTML = `
    <div class="cabecalho-secao"><div><h1>Painel</h1><p class="subtitulo">Olá, ${esc(usuario.nome.split(" ")[0])}. Aqui está o resumo do período e o que precisa de atenção hoje.</p></div>
      <div class="filtros"><label class="nota">Período</label>
        <select id="periodo"><option value="30">Últimos 30 dias</option><option value="90">Últimos 90 dias</option><option value="180">Últimos 180 dias</option></select>
        <button type="button" id="exportar-csv">Exportar relatório (CSV)</button></div></div>
    ${primeirosPassos()}
    ${resumo(cartoes)}
    <div class="painel-meio">
      <section class="cartao"><div class="cartao-topo"><h2>Faturamento por mês</h2><span class="nota">pagamentos recebidos</span></div>
        <div class="grafico">${meses.some((m) => m.total) ? graficoMensal(meses) : '<p class="vazio grafico-vazio">Os pagamentos registrados aparecem aqui, mês a mês.</p>'}</div>
        <div class="mini-resumo">
          <div><span class="rotulo">Média mensal</span><strong>${formatarMoeda(media)}</strong><span class="detalhe">últimos ${fechados.length} meses fechados</span></div>
          <div><span class="rotulo">Melhor mês</span><strong>${melhor && melhor.total ? formatarMoeda(melhor.total) : "-"}</strong><span class="detalhe">${melhor && melhor.total ? nomeMes(melhor.mes) : "sem pagamentos"}</span></div>
          <div><span class="rotulo">Este mês</span><strong>${formatarMoeda(meses.at(-1)?.total || 0)}</strong><span class="detalhe">até hoje</span></div>
        </div>
        <div class="formas cor-roxa"><span class="rotulo">Formas de pagamento no período</span>${barrasHorizontais(formas, (x) => x.forma, (x) => x.total, (x) => `${formatarMoeda(x.total)} · ${numeroBR(x.pct)}%`)}</div></section>
      ${blocoHoje()}
    </div>
    <section class="cartao"><h2>Leitura do período</h2><ul class="diagnostico duas">${frases.map((f) => `<li>${esc(f)}</li>`).join("") || "<li>Sem dados suficientes no período.</li>"}</ul></section>
    <div class="duas-colunas">
      <section class="cartao cor-azul"><h2>Receita por procedimento</h2>${barrasHorizontais(ranking.filter((x) => x.receita > 0), (x) => x.procedimento, (x) => x.receita, (x) => `${formatarMoeda(x.receita)} · ${x.quantidade} ${x.quantidade === 1 ? "sessão" : "sessões"}`)}</section>
      <section class="cartao cor-verde"><h2>Conversão de orçamentos por origem</h2>${barrasHorizontais(origens, (x) => x.origem, (x) => x.conversao, (x) => `${String(x.conversao).replace(".", ",")}% · ${x.aprovados} de ${x.decididos} decididos`)}</section>
    </div>`;
  el.querySelectorAll("[data-ir]").forEach((b) => { b.onclick = () => { location.hash = b.dataset.ir; }; });
  $("periodo").value = String(periodoPainel);
  $("periodo").onchange = (e) => { periodoPainel = Number(e.target.value); renderizar(); };
  $("exportar-csv").onclick = () => baixar(`indicadores-${inicio}-a-${fim}.csv`, paraCSV(ranking, [
    { titulo: "Procedimento", valor: (x) => x.procedimento }, { titulo: "Sessões", valor: (x) => x.quantidade },
    { titulo: "Receita", valor: (x) => x.receita.toFixed(2).replace(".", ",") }]));
}

// ---------- Agenda ----------

function renderAgenda(el) {
  const data = renderAgenda.data || hoje();
  const fim = somarDias(data, 6);
  const lista = dados.atendimentos.filter((a) => a.data >= data && a.data <= fim).sort((x, y) => (x.data + x.hora).localeCompare(y.data + y.hora));
  const dias = [...new Set(lista.map((a) => a.data))];
  const nomeDia = (iso) => { const t = new Date(`${iso}T12:00:00Z`).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit", timeZone: "UTC" }); return t.charAt(0).toUpperCase() + t.slice(1); };
  el.innerHTML = `
    <div class="cabecalho-secao"><h1>Agenda</h1>
      <div class="filtros"><label class="nota">A partir de</label><input type="date" id="data-agenda" value="${data}">
      <button type="button" class="primario" id="novo-agendamento">Agendar</button></div></div>
    <section class="cartao">${dias.length ? dias.map((d) => `<div class="dia"><h3>${nomeDia(d)}${d === hoje() ? " · hoje" : ""}</h3>
      <table class="tabela tabela-agenda"><colgroup><col style="width:64px"><col style="width:22%"><col style="width:20%"><col style="width:150px"><col></colgroup><tbody>${lista.filter((a) => a.data === d).map((a) => {
        const p = paciente(a.pacienteId);
        const conf = situacaoConfirmacao(a);
        const selo = a.status !== "AGENDADO" ? `<span class="selo ${a.status}">${STATUS_ATENDIMENTO[a.status]}</span>`
          : `<span class="selo ${{ CONFIRMADO: "APROVADO", AGUARDANDO: "aviso", SEM_LEMBRETE: "" }[conf]}" title="${conf === "AGUARDANDO" ? `Lembrete enviado em ${formatarData(a.lembreteEm)}` : ""}">${CONFIRMACAO[conf]}</span>`;
        return `<tr><td><strong>${a.hora}</strong></td><td>${esc(p?.nome)}</td><td>${esc(procedimento(a.procedimentoId)?.nome)}</td><td>${selo}</td>
          <td class="acoes">${a.status === "AGENDADO" ? `${conf !== "CONFIRMADO" && a.data > hoje() ? `<button class="pequeno whatsapp" data-lembrete="${a.id}">${conf === "AGUARDANDO" ? "Reenviar" : "Lembrete"}</button><button class="pequeno" data-confirmou="${a.id}">Confirmou</button>` : ""}${conf !== "CONFIRMADO" && a.data <= hoje() ? `<button class="pequeno" data-confirmou="${a.id}">Confirmou</button>` : ""}
            <button class="pequeno" data-remarcar="${a.id}">Remarcar</button>${a.data <= hoje() ? `<button class="pequeno" data-realizado="${a.id}">Realizado</button><button class="pequeno" data-faltou="${a.id}">Faltou</button>` : ""}` : ""}</td></tr>`;
      }).join("")}</tbody></table></div>`).join("") : `<p class="vazio">Nenhum atendimento entre ${formatarData(data)} e ${formatarData(fim)}.</p>`}</section>`;
  $("data-agenda").onchange = (e) => { renderAgenda.data = e.target.value; renderizar(); };
  $("novo-agendamento").onclick = () => janelaAgendamento();
  el.querySelectorAll("[data-realizado]").forEach((b) => { b.onclick = () => mudarAtendimento(Number(b.dataset.realizado), "REALIZADO"); });
  el.querySelectorAll("[data-faltou]").forEach((b) => { b.onclick = () => mudarAtendimento(Number(b.dataset.faltou), "FALTOU"); });
  el.querySelectorAll("[data-lembrete]").forEach((b) => {
    b.onclick = () => {
      const a = dados.atendimentos.find((x) => x.id === Number(b.dataset.lembrete));
      enviarWhatsApp(paciente(a.pacienteId), mensagemLembrete(dados.clinica, paciente(a.pacienteId), a, procedimento(a.procedimentoId)), () => {
        if (a.lembreteEm === hoje()) return;
        a.lembreteEm = hoje();
        registrar(`Enviou lembrete para ${paciente(a.pacienteId)?.nome} (${formatarData(a.data)} às ${a.hora})`);
        salvar(); renderizar();
      });
    };
  });
  el.querySelectorAll("[data-confirmou]").forEach((b) => {
    b.onclick = () => {
      const a = dados.atendimentos.find((x) => x.id === Number(b.dataset.confirmou));
      a.confirmacao = "CONFIRMADO";
      a.lembreteEm = a.lembreteEm || hoje();
      registrar(`Registrou confirmação de ${paciente(a.pacienteId)?.nome} (${formatarData(a.data)} às ${a.hora})`);
      salvar(); avisar("Presença confirmada."); renderizar();
    };
  });
  el.querySelectorAll("[data-remarcar]").forEach((b) => { b.onclick = () => janelaRemarcar(dados.atendimentos.find((x) => x.id === Number(b.dataset.remarcar))); });
}

function janelaRemarcar(a) {
  abrirJanela("Remarcar atendimento", `<p>${esc(paciente(a.pacienteId)?.nome)} · ${esc(procedimento(a.procedimentoId)?.nome)}<br><span class="nota">Horário atual: ${formatarData(a.data)} às ${a.hora}</span></p>
    <div class="campos"><label>Nova data <input type="date" id="rm-data" value="${a.data}" min="${hoje()}"></label>
    <label>Hora <input type="time" id="rm-hora" value="${a.hora}" step="900"></label></div>
    <p class="nota">O novo horário volta a precisar de lembrete e confirmação.</p>`,
  [{ texto: "Cancelar" }, { texto: "Remarcar", classe: "primario", acao: () => {
    const data = $("rm-data").value;
    const hora = $("rm-hora").value;
    if (data < hoje()) return erroJanela("Escolha uma data a partir de hoje.");
    let anterior;
    try { anterior = remarcar(a, data, hora, dados.atendimentos); } catch (err) { return erroJanela(err.message); }
    registrar(`Remarcou ${paciente(a.pacienteId)?.nome}: de ${formatarData(anterior.data)} ${anterior.hora} para ${formatarData(data)} ${hora}`);
    salvar(); avisar("Atendimento remarcado."); renderizar();
    return true;
  } }]);
}

function mudarAtendimento(id, status) {
  const a = dados.atendimentos.find((x) => x.id === id);
  const nome = paciente(a.pacienteId)?.nome;
  const concluir = (plano) => {
    if (plano) aplicarBaixa(dados, a, plano, hoje(), usuario.id);
    a.status = status;
    registrar(`${status === "REALIZADO" ? "Marcou como realizado" : "Registrou falta"}: ${nome} (${procedimento(a.procedimentoId)?.nome})`);
    salvar();
    avisar(status === "REALIZADO" ? "Atendimento marcado como realizado." : "Falta registrada.");
    renderizar();
  };
  if (status !== "REALIZADO") return concluir(null);
  const plano = planejarBaixa(dados, a, hoje());
  if (plano.faltas.length) {
    abrirJanela("Estoque insuficiente", `<p>Não há material suficiente para registrar este atendimento:</p>
      <table class="tabela"><thead><tr><th>Produto</th><th class="numero">Necessário</th><th class="numero">Disponível</th></tr></thead>
      <tbody>${plano.faltas.map((f) => `<tr><td>${esc(f.produto.nome)}</td><td class="numero">${formatarQuantidade(f.necessario, f.produto.unidade)}</td><td class="numero">${formatarQuantidade(f.disponivel, f.produto.unidade)}</td></tr>`).join("")}</tbody></table>
      <p class="nota">Lotes vencidos não entram na conta. Peça à gestora para registrar a entrada do produto em Estoque.</p>`, [{ texto: "Fechar" }]);
    return;
  }
  if (!plano.usos.length) return concluir(null);
  abrirJanela("Confirmar atendimento", `<p>${esc(nome)} · ${esc(procedimento(a.procedimentoId)?.nome)}</p>
    <p class="nota">Os materiais abaixo saem do estoque e ficam registrados na ficha da paciente, com o lote usado.</p>
    <table class="tabela"><thead><tr><th>Produto</th><th>Lote</th><th>Validade</th><th class="numero">Quantidade</th></tr></thead>
    <tbody>${plano.usos.map((u) => `<tr><td>${esc(u.produto.nome)}</td><td>${esc(u.lote.lote)}</td><td>${formatarData(u.lote.validade)}</td><td class="numero">${formatarQuantidade(u.quantidade, u.produto.unidade)}</td></tr>`).join("")}</tbody></table>`,
  [{ texto: "Cancelar" }, { texto: "Confirmar atendimento", classe: "primario", acao: () => { concluir(plano); return true; } }]);
}

function janelaAgendamento(pacienteId) {
  const aprovados = dados.orcamentos.filter((o) => o.status === "APROVADO");
  const opcoes = aprovados.flatMap((o) => o.itens.map((i) => {
    const p = paciente(o.pacienteId);
    return { valor: `${o.id}:${i.procedimentoId}`, pacienteId: o.pacienteId, texto: `${p?.nome} · ${procedimento(i.procedimentoId)?.nome} (orçamento ${o.id})` };
  })).filter((x) => !pacienteId || x.pacienteId === pacienteId).sort((a, b) => a.texto.localeCompare(b.texto));
  abrirJanela("Agendar atendimento", `<div class="campos">
      <label class="inteiro">Paciente e procedimento (de um orçamento aprovado)
        <select id="ag-item">${opcoes.map((o) => `<option value="${o.valor}">${esc(o.texto)}</option>`).join("")}</select></label>
      <label>Data <input type="date" id="ag-data" value="${somarDias(hoje(), 1)}"></label>
      <label>Hora <input type="time" id="ag-hora" value="09:00" step="900"></label></div>
      ${opcoes.length ? "" : '<p class="nota">Nenhum orçamento aprovado. Aprove um orçamento antes de agendar.</p>'}`,
  [{ texto: "Cancelar" }, { texto: "Agendar", classe: "primario", acao: () => {
    const valor = $("ag-item").value;
    if (!valor) return erroJanela("Escolha um procedimento.");
    const [orcamentoId, procedimentoId] = valor.split(":").map(Number);
    const data = $("ag-data").value;
    const hora = $("ag-hora").value;
    if (!data || !hora) return erroJanela("Informe data e hora.");
    if (dados.atendimentos.some((a) => a.data === data && a.hora === hora && a.status === "AGENDADO")) return erroJanela("Já existe um atendimento nesse horário.");
    dados.atendimentos.push({ id: proximoId(dados.atendimentos), orcamentoId, pacienteId: orcamento(orcamentoId).pacienteId, procedimentoId, data, hora, status: "AGENDADO" });
    salvar();
    avisar("Atendimento agendado.");
    renderizar();
    return true;
  } }]);
}

// ---------- Pacientes ----------

function renderPacientes(el) {
  const busca = (renderPacientes.busca || "").toLowerCase();
  const lista = dados.pacientes.filter((p) => !busca || p.nome.toLowerCase().includes(busca) || normalizarTelefone(p.telefone).includes(busca.replace(/\D/g, "") || "#"))
    .sort((a, b) => a.nome.localeCompare(b.nome));
  el.innerHTML = `
    <div class="cabecalho-secao"><h1>Pacientes</h1>
      <div class="filtros"><input id="busca" placeholder="Buscar por nome ou telefone" value="${esc(renderPacientes.busca || "")}">
      <button type="button" class="primario" id="novo-paciente">Novo paciente</button></div></div>
    <section class="cartao"><table class="tabela"><thead><tr><th>Nome</th><th>Telefone</th><th>Origem</th><th>Desde</th><th class="numero">Saldo a receber</th><th></th></tr></thead>
    <tbody>${lista.map((p) => {
      const saldo = dados.orcamentos.filter((o) => o.pacienteId === p.id && o.status === "APROVADO").reduce((s, o) => s + saldoOrcamento(o, dados.pagamentos), 0);
      return `<tr class="clicavel" data-ficha="${p.id}"><td>${esc(p.nome)}${p.exemplo ? "" : ' <span class="selo aviso">real</span>'}</td><td>${formatarTelefone(p.telefone)}</td><td>${esc(p.origem)}</td>
        <td>${formatarData(p.criadoEm)}</td><td class="numero">${saldo > 0 ? formatarMoeda(saldo) : "-"}</td>
        <td class="acoes"><button class="pequeno" data-editar="${p.id}">Editar</button><button class="pequeno" data-orcar="${p.id}">Orçamento</button></td></tr>`;
    }).join("") || `<tr><td colspan="6" class="vazio">Nenhum paciente encontrado.</td></tr>`}</tbody></table>
    <p class="nota">${plural(lista.length, "paciente")}. Clique no nome para ver a ficha com orçamentos, atendimentos e pagamentos.</p></section>`;
  $("busca").oninput = (e) => { renderPacientes.busca = e.target.value; const pos = e.target.selectionStart; renderizar(); $("busca").focus(); $("busca").setSelectionRange(pos, pos); };
  $("novo-paciente").onclick = () => janelaPaciente();
  el.querySelectorAll("[data-editar]").forEach((b) => { b.onclick = (e) => { e.stopPropagation(); janelaPaciente(paciente(Number(b.dataset.editar))); }; });
  el.querySelectorAll("[data-orcar]").forEach((b) => { b.onclick = (e) => { e.stopPropagation(); janelaOrcamento(Number(b.dataset.orcar)); }; });
  el.querySelectorAll("[data-ficha]").forEach((tr) => { tr.onclick = () => janelaFicha(paciente(Number(tr.dataset.ficha))); });
}

function janelaPaciente(p) {
  abrirJanela(p ? "Editar paciente" : "Novo paciente", `<div class="campos">
    <label class="inteiro">Nome completo <input id="pa-nome" value="${esc(p?.nome || "")}" maxlength="80"></label>
    <label>Celular com DDD <input id="pa-telefone" value="${esc(p ? formatarTelefone(p.telefone) : "")}" placeholder="(98) 99123-4567" inputmode="tel"></label>
    <label>Nascimento <input type="date" id="pa-nascimento" value="${esc(p?.nascimento || "")}"></label>
    <label>Como conheceu a clínica <select id="pa-origem">${ORIGENS.map((o) => `<option ${p?.origem === o ? "selected" : ""}>${o}</option>`).join("")}</select></label>
    <label class="inteiro">Observações <textarea id="pa-obs" rows="2" maxlength="300">${esc(p?.observacoes || "")}</textarea></label></div>
    <p class="nota">Para testar o WhatsApp, use o seu próprio número.</p>`,
  [{ texto: "Cancelar" }, { texto: "Salvar", classe: "primario", acao: () => {
    const novo = { nome: $("pa-nome").value.trim(), telefone: normalizarTelefone($("pa-telefone").value), nascimento: $("pa-nascimento").value,
      origem: $("pa-origem").value, observacoes: $("pa-obs").value.trim() };
    const erros = validarPaciente(novo);
    if (telefoneDuplicado(dados.pacientes, novo.telefone, p?.id)) erros.push("Já existe um paciente com esse telefone.");
    if (erros.length) return erroJanela(erros.join(" "));
    if (p) Object.assign(p, novo, { exemplo: p.exemplo && normalizarTelefone(p.telefone) === novo.telefone });
    else dados.pacientes.push({ id: proximoId(dados.pacientes), ...novo, criadoEm: hoje() });
    registrar(p ? `Atualizou o cadastro de ${novo.nome}` : `Cadastrou a paciente ${novo.nome}`);
    salvar();
    avisar(p ? "Paciente atualizado." : "Paciente cadastrado.");
    renderizar();
    return true;
  } }]);
}

function janelaFicha(p) {
  const orcs = dados.orcamentos.filter((o) => o.pacienteId === p.id).sort((a, b) => b.data.localeCompare(a.data));
  const ats = dados.atendimentos.filter((a) => a.pacienteId === p.id).sort((a, b) => b.data.localeCompare(a.data));
  const pags = dados.pagamentos.filter((x) => orcs.some((o) => o.id === x.orcamentoId)).sort((a, b) => b.data.localeCompare(a.data));
  const perfilP = perfilPacientes(dados, hoje()).find((x) => x.paciente.id === p.id);
  abrirJanela(p.nome, `<div class="ficha">
    <dl><dt>Situação</dt><dd>${SEGMENTOS[perfilP.segmento]} · ${plural(perfilP.visitas, "atendimento realizado", "atendimentos realizados")}, ${plural(perfilP.faltas, "falta")} · ${formatarMoeda(perfilP.totalPago)} pagos</dd><dt>Telefone</dt><dd>${formatarTelefone(p.telefone)}${p.exemplo ? " (fictício)" : ""}</dd><dt>Nascimento</dt><dd>${formatarData(p.nascimento)}</dd>
      <dt>Origem</dt><dd>${esc(p.origem)}</dd><dt>Cadastro</dt><dd>${formatarData(p.criadoEm)}</dd>${p.observacoes ? `<dt>Observações</dt><dd>${esc(p.observacoes)}</dd>` : ""}</dl>
    <h3>Orçamentos</h3><table class="tabela"><tbody>${orcs.map((o) => `<tr><td>${formatarData(o.data)}</td><td>${o.itens.map((i) => esc(procedimento(i.procedimentoId)?.nome)).join(", ")}</td>
      <td class="numero">${formatarMoeda(totalOrcamento(o))}</td><td><span class="selo ${o.status}">${STATUS_ORCAMENTO[o.status]}</span></td></tr>`).join("") || '<tr><td class="vazio">Nenhum.</td></tr>'}</tbody></table>
    <h3>Atendimentos</h3><table class="tabela"><tbody>${ats.map((a) => `<tr><td>${formatarData(a.data)} ${a.hora}</td><td>${esc(procedimento(a.procedimentoId)?.nome)}</td>
      <td><span class="selo ${a.status}">${STATUS_ATENDIMENTO[a.status]}</span></td></tr>`).join("") || '<tr><td class="vazio">Nenhum.</td></tr>'}</tbody></table>
    <h3>Pagamentos</h3><table class="tabela"><tbody>${pags.map((x) => `<tr><td>${formatarData(x.data)}</td><td>${esc(x.forma)}</td><td class="numero">${formatarMoeda(x.valor)}</td></tr>`).join("") || '<tr><td class="vazio">Nenhum.</td></tr>'}</tbody></table>
    <h3>Produtos aplicados</h3><table class="tabela"><tbody>${lotesDoPaciente(dados, p.id).map((x) => `<tr><td>${formatarData(x.data)}</td><td>${esc(x.produto?.nome)}</td><td>Lote ${esc(x.lote?.lote)}</td><td>val. ${formatarData(x.lote?.validade)}</td><td class="numero">${formatarQuantidade(x.quantidade, x.produto?.unidade)}</td></tr>`).join("") || '<tr><td class="vazio">Nenhum produto registrado.</td></tr>'}</tbody></table></div>`,
  [{ texto: "Fechar" }, { texto: "Agendar", acao: () => { setTimeout(() => janelaAgendamento(p.id)); return true; } },
    { texto: "Novo orçamento", classe: "primario", acao: () => { setTimeout(() => janelaOrcamento(p.id)); return true; } }]);
}

// ---------- Orçamentos ----------

function renderOrcamentos(el) {
  const filtro = renderOrcamentos.filtro || "TODOS";
  const lista = dados.orcamentos.filter((o) => filtro === "TODOS" || o.status === filtro).sort((a, b) => b.data.localeCompare(a.data) || b.id - a.id).slice(0, 150);
  el.innerHTML = `
    <div class="cabecalho-secao"><h1>Orçamentos</h1>
      <div class="filtros"><select id="filtro-orc"><option value="TODOS">Todos</option>${Object.entries(STATUS_ORCAMENTO).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select>
      <button type="button" class="primario" id="novo-orc">Novo orçamento</button></div></div>
    <section class="cartao"><table class="tabela"><thead><tr><th>Data</th><th>Paciente</th><th>Procedimentos</th><th class="numero">Total</th><th>Situação</th><th>Pagamento</th><th></th></tr></thead>
    <tbody>${lista.map((o) => {
      const p = paciente(o.pacienteId);
      const pagamento = situacaoPagamento(o, dados.pagamentos);
      return `<tr><td>${formatarData(o.data)}</td><td>${esc(p?.nome)}</td><td>${o.itens.map((i) => esc(procedimento(i.procedimentoId)?.nome) + (i.quantidade > 1 ? ` x${i.quantidade}` : "")).join(", ")}</td>
        <td class="numero">${formatarMoeda(totalOrcamento(o))}</td>
        <td><span class="selo ${o.status}">${STATUS_ORCAMENTO[o.status]}</span>${orcamentoVencido(o, hoje()) ? ' <span class="selo aviso">vencido</span>' : ""}</td>
        <td>${pagamento === "-" ? "-" : `<span class="selo ${pagamento}">${pagamento}</span>`}</td>
        <td class="acoes"><button class="pequeno whatsapp" data-enviar="${o.id}">WhatsApp</button>
          ${o.status === "ABERTO" ? `<button class="pequeno" data-aprovar="${o.id}">Aprovar</button><button class="pequeno" data-recusar="${o.id}">Recusar</button>` : ""}
          ${o.status === "APROVADO" && saldoOrcamento(o, dados.pagamentos) > 0 ? `<button class="pequeno" data-pagar="${o.id}">Receber</button>` : ""}</td></tr>`;
    }).join("") || `<tr><td colspan="7" class="vazio">Nenhum orçamento.</td></tr>`}</tbody></table></section>`;
  $("filtro-orc").value = filtro;
  $("filtro-orc").onchange = (e) => { renderOrcamentos.filtro = e.target.value; renderizar(); };
  $("novo-orc").onclick = () => janelaOrcamento();
  el.querySelectorAll("[data-enviar]").forEach((b) => {
    b.onclick = () => { const o = orcamento(Number(b.dataset.enviar)); enviarWhatsApp(paciente(o.pacienteId), mensagemOrcamento(dados.clinica, paciente(o.pacienteId), o, dados.procedimentos)); };
  });
  el.querySelectorAll("[data-aprovar]").forEach((b) => { b.onclick = () => decidirOrcamento(Number(b.dataset.aprovar), "APROVADO"); });
  el.querySelectorAll("[data-recusar]").forEach((b) => { b.onclick = () => decidirOrcamento(Number(b.dataset.recusar), "RECUSADO"); });
  el.querySelectorAll("[data-pagar]").forEach((b) => { b.onclick = () => janelaPagamento(Number(b.dataset.pagar)); });
}

function decidirOrcamento(id, status) {
  const o = orcamento(id);
  o.status = status;
  o.decididoPor = usuario.id;
  registrar(`${status === "APROVADO" ? "Aprovou" : "Recusou"} o orçamento ${id} de ${paciente(o.pacienteId)?.nome} (${formatarMoeda(totalOrcamento(o))})`);
  salvar();
  avisar(status === "APROVADO" ? "Orçamento aprovado. Agende as sessões na agenda." : "Orçamento recusado.");
  renderizar();
}

function janelaOrcamento(pacienteId) {
  const opcoesProc = dados.procedimentos.map((p) => `<option value="${p.id}">${esc(p.nome)} · ${formatarMoeda(p.preco)}</option>`).join("");
  const linha = () => `<div class="item"><select class="it-proc">${opcoesProc}</select><input type="number" class="it-qtd" min="1" max="20" value="1">
    <input type="number" class="it-preco" min="0" step="0.01"><button type="button" class="pequeno it-remover" aria-label="Remover">×</button></div>`;
  abrirJanela("Novo orçamento", `<div class="campos">
      <label class="inteiro">Paciente <select id="or-paciente">${[...dados.pacientes].sort((a, b) => a.nome.localeCompare(b.nome)).map((p) => `<option value="${p.id}" ${p.id === pacienteId ? "selected" : ""}>${esc(p.nome)}</option>`).join("")}</select></label></div>
    <p class="nota" style="margin:12px 0 4px">Procedimento · quantidade · preço unitário</p>
    <div class="itens-orcamento" id="or-itens">${linha()}</div>
    <button type="button" class="pequeno" id="or-adicionar">Adicionar procedimento</button>
    <div class="campos" style="margin-top:10px"><label>Desconto (R$) <input type="number" id="or-desconto" min="0" step="0.01" value="0"></label>
      <label>Validade (dias) <input type="number" id="or-validade" min="1" max="90" value="15"></label></div>
    <div class="total-orcamento" id="or-total"></div>`,
  [{ texto: "Cancelar" }, { texto: "Salvar", classe: "primario", acao: () => salvarOrcamento(false) },
    { texto: "Salvar e enviar no WhatsApp", classe: "whatsapp", acao: () => salvarOrcamento(true) }]);
  const itens = $("or-itens");
  const atualizar = () => {
    const o = lerOrcamento();
    $("or-total").textContent = `Total: ${formatarMoeda(totalOrcamento(o))}`;
  };
  const preparar = (div) => {
    const preco = div.querySelector(".it-preco");
    const proc = div.querySelector(".it-proc");
    preco.value = procedimento(Number(proc.value)).preco;
    proc.onchange = () => { preco.value = procedimento(Number(proc.value)).preco; atualizar(); };
    div.querySelector(".it-remover").onclick = () => { if (itens.children.length > 1) { div.remove(); atualizar(); } };
  };
  preparar(itens.firstElementChild);
  $("or-adicionar").onclick = () => { itens.insertAdjacentHTML("beforeend", linha()); preparar(itens.lastElementChild); atualizar(); };
  $("janela-corpo").oninput = atualizar;
  atualizar();
}

function lerOrcamento() {
  return {
    pacienteId: Number($("or-paciente").value),
    itens: [...document.querySelectorAll("#or-itens .item")].map((d) => ({
      procedimentoId: Number(d.querySelector(".it-proc").value),
      quantidade: Math.max(1, Number(d.querySelector(".it-qtd").value) || 1),
      preco: Math.max(0, Number(d.querySelector(".it-preco").value) || 0),
    })),
    desconto: Math.max(0, Number($("or-desconto").value) || 0),
    validadeDias: Math.max(1, Number($("or-validade").value) || 15),
  };
}

function salvarOrcamento(enviar) {
  const o = { id: proximoId(dados.orcamentos), data: hoje(), status: "ABERTO", ...lerOrcamento() };
  if (!o.pacienteId) return erroJanela("Escolha o paciente.");
  if (totalOrcamento(o) <= 0) return erroJanela("O total do orçamento precisa ser maior que zero.");
  o.criadoPor = usuario.id;
  dados.orcamentos.push(o);
  registrar(`Criou o orçamento ${o.id} de ${paciente(o.pacienteId)?.nome} (${formatarMoeda(totalOrcamento(o))})`);
  salvar();
  avisar("Orçamento salvo.");
  renderizar();
  if (enviar) setTimeout(() => enviarWhatsApp(paciente(o.pacienteId), mensagemOrcamento(dados.clinica, paciente(o.pacienteId), o, dados.procedimentos)));
  return true;
}

// ---------- Financeiro ----------

function renderFinanceiro(el) {
  const inicio = renderFinanceiro.inicio || somarDias(hoje(), -29);
  const fim = hoje();
  const pagamentos = dados.pagamentos.filter((p) => p.data >= inicio && p.data <= fim).sort((a, b) => b.data.localeCompare(a.data) || b.id - a.id);
  const porForma = FORMAS_PAGAMENTO.map((f) => ({ forma: f, total: pagamentos.filter((p) => p.forma === f).reduce((s, p) => s + p.valor, 0) }));
  const total = porForma.reduce((s, f) => s + f.total, 0);
  const saldos = dados.orcamentos.filter((o) => o.status === "APROVADO" && saldoOrcamento(o, dados.pagamentos) > 0)
    .map((o) => ({ o, p: paciente(o.pacienteId), saldo: saldoOrcamento(o, dados.pagamentos) })).sort((a, b) => b.saldo - a.saldo);
  el.innerHTML = `
    <div class="cabecalho-secao"><h1>Financeiro</h1>
      <div class="filtros"><label class="nota">Recebimentos desde</label><input type="date" id="fin-inicio" value="${inicio}">
      <button type="button" id="fin-csv">Exportar (CSV)</button></div></div>
    <div class="duas-colunas">
      <section class="cartao"><h2>Recebido no período: ${formatarMoeda(total)}</h2>
        ${barrasHorizontais(porForma.filter((f) => f.total > 0), (f) => f.forma, (f) => f.total, (f) => formatarMoeda(f.total))}</section>
      <section class="cartao"><h2>A receber: ${formatarMoeda(saldos.reduce((s, x) => s + x.saldo, 0))}</h2>
        <table class="tabela"><tbody>${saldos.slice(0, 8).map((x) => `<tr><td>${esc(x.p?.nome)}</td><td class="numero">${formatarMoeda(x.saldo)}</td>
          <td class="acoes"><button class="pequeno whatsapp" data-cobrar="${x.o.id}">Cobrar</button><button class="pequeno" data-receber="${x.o.id}">Receber</button></td></tr>`).join("") || '<tr><td class="vazio">Nada a receber.</td></tr>'}</tbody></table>
        ${saldos.length > 8 ? `<p class="nota">Mostrando os 8 maiores saldos de ${saldos.length}.</p>` : ""}</section>
    </div>
    <section class="cartao" style="margin-top:16px"><h2>Pagamentos recebidos</h2>
      <table class="tabela"><thead><tr><th>Data</th><th>Paciente</th><th>Forma</th><th class="numero">Valor</th></tr></thead>
      <tbody>${pagamentos.map((x) => `<tr><td>${formatarData(x.data)}</td><td>${esc(paciente(orcamento(x.orcamentoId)?.pacienteId)?.nome)}</td><td>${esc(x.forma)}</td><td class="numero">${formatarMoeda(x.valor)}</td></tr>`).join("") || '<tr><td colspan="4" class="vazio">Nenhum pagamento no período.</td></tr>'}</tbody></table></section>`;
  $("fin-inicio").onchange = (e) => { renderFinanceiro.inicio = e.target.value; renderizar(); };
  $("fin-csv").onclick = () => baixar(`pagamentos-${inicio}-a-${fim}.csv`, paraCSV(pagamentos, [
    { titulo: "Data", valor: (x) => formatarData(x.data) }, { titulo: "Paciente", valor: (x) => paciente(orcamento(x.orcamentoId)?.pacienteId)?.nome },
    { titulo: "Forma", valor: (x) => x.forma }, { titulo: "Valor", valor: (x) => x.valor.toFixed(2).replace(".", ",") }]));
  el.querySelectorAll("[data-receber]").forEach((b) => { b.onclick = () => janelaPagamento(Number(b.dataset.receber)); });
  el.querySelectorAll("[data-cobrar]").forEach((b) => {
    b.onclick = () => { const o = orcamento(Number(b.dataset.cobrar)); enviarWhatsApp(paciente(o.pacienteId), mensagemCobranca(dados.clinica, paciente(o.pacienteId), saldoOrcamento(o, dados.pagamentos))); };
  });
}

function janelaPagamento(orcamentoId) {
  const o = orcamento(orcamentoId);
  const saldo = saldoOrcamento(o, dados.pagamentos);
  abrirJanela("Registrar pagamento", `<p>${esc(paciente(o.pacienteId)?.nome)} · total ${formatarMoeda(totalOrcamento(o))}, já pago ${formatarMoeda(valorPago(o.id, dados.pagamentos))}</p>
    <div class="campos"><label>Valor (R$) <input type="number" id="pg-valor" min="0.01" step="0.01" value="${saldo}"></label>
      <label>Forma <select id="pg-forma">${FORMAS_PAGAMENTO.map((f) => `<option>${f}</option>`).join("")}</select></label>
      <label>Data <input type="date" id="pg-data" value="${hoje()}"></label></div>`,
  [{ texto: "Cancelar" }, { texto: "Registrar", classe: "primario", acao: () => {
    const valor = Math.round(Number($("pg-valor").value) * 100) / 100;
    if (!(valor > 0)) return erroJanela("Informe um valor maior que zero.");
    if (valor > saldo + 0.001) return erroJanela(`O valor passa do saldo em aberto (${formatarMoeda(saldo)}).`);
    dados.pagamentos.push({ id: proximoId(dados.pagamentos), orcamentoId, data: $("pg-data").value || hoje(), valor, forma: $("pg-forma").value, usuarioId: usuario.id });
    registrar(`Registrou pagamento de ${formatarMoeda(valor)} (${$("pg-forma").value}) de ${paciente(o.pacienteId)?.nome}`);
    salvar();
    avisar("Pagamento registrado.");
    renderizar();
    return true;
  } }]);
}

// ---------- Retornos ----------

function renderRetornos(el) {
  const lista = retornosPendentes(dados, hoje());
  const dias = renderRetornos.dias || 180;
  const h = historicoRetornos(dados, somarDias(hoje(), -(dias - 1)), hoje(), hoje());
  const cartoes = [
    ["Retornos previstos", String(h.previstos), `nos últimos ${dias} dias`],
    ["Compareceram", String(h.compareceram), "voltaram à clínica"],
    ["Faltaram", String(h.faltaram), "agendaram e não vieram"],
    ["Não voltaram", String(h.naoVoltaram), "sem novo agendamento"],
    ["Agendados", String(h.agendados), "retorno marcado"],
    ["Taxa de retorno", `${String(h.taxaRetorno).replace(".", ",")}%`, "compareceram ÷ retornos vencidos"],
  ];
  el.innerHTML = `
    <div class="cabecalho-secao"><h1>Retornos</h1>
      <div class="filtros"><label class="nota">Histórico</label><select id="dias-retorno"><option value="90">Últimos 90 dias</option><option value="180">Últimos 180 dias</option></select></div></div>
    ${resumo(cartoes)}
    <section class="cartao"><div class="cartao-topo"><h2>Retornos a contatar</h2><span class="nota">Já deveriam ter voltado ou voltam nos próximos 7 dias, sem horário marcado</span></div><table class="tabela"><thead><tr><th>Paciente</th><th>Procedimento</th><th>Retorno previsto</th><th>Situação</th><th>Contato</th><th></th></tr></thead>
    <tbody>${lista.map((r) => `<tr><td>${esc(r.paciente.nome)}</td><td>${esc(r.procedimento.nome)}</td><td>${formatarData(r.previsto)}</td>
      <td>${r.diasAtraso > 0 ? `<span class="selo atraso">${plural(r.diasAtraso, "dia")} de atraso</span>` : '<span class="selo ABERTO">nos próximos dias</span>'}</td>
      <td>${r.contatadoEm ? `contatado em ${formatarData(r.contatadoEm)}` : '<span class="nota">sem contato</span>'}</td>
      <td class="acoes"><button class="pequeno whatsapp" data-contatar="${r.atendimentoId}">WhatsApp</button><button class="pequeno" data-agendar="${r.paciente.id}">Agendar</button></td></tr>`).join("") ||
      '<tr><td colspan="6" class="vazio">Nenhum retorno pendente.</td></tr>'}</tbody></table></section>`;
  el.querySelectorAll("[data-contatar]").forEach((b) => {
    b.onclick = () => {
      const r = lista.find((x) => x.atendimentoId === Number(b.dataset.contatar));
      const registrar = () => { dados.contatos[r.atendimentoId] = hoje(); salvar(); renderizar(); };
      enviarWhatsApp(r.paciente, mensagemRetorno(dados.clinica, r.paciente, r.procedimento), registrar);
      if (r.paciente.exemplo) registrar();
    };
  });
  el.querySelectorAll("[data-agendar]").forEach((b) => { b.onclick = () => janelaAgendamento(Number(b.dataset.agendar)); });
  $("dias-retorno").value = String(dias);
  $("dias-retorno").onchange = (e) => { renderRetornos.dias = Number(e.target.value); renderizar(); };
}

// ---------- Fidelização ----------

function graficoComparecimento(meses) {
  const largura = 560, altura = 220, margem = 30;
  const maximo = Math.max(...meses.map((m) => m.realizados + m.faltas), 1);
  const passo = (largura - margem) / meses.length;
  const nomes = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  const barras = meses.map((m, i) => {
    const x = margem + i * passo + passo * 0.2;
    const w = passo * 0.6;
    const base = altura - 26;
    const hr = ((altura - 60) * m.realizados) / maximo;
    const hf = ((altura - 60) * m.faltas) / maximo;
    return `<rect x="${x}" y="${base - hr}" width="${w}" height="${hr}" fill="#2c4a6e"><title>${m.realizados} realizados</title></rect>
      <rect x="${x}" y="${base - hr - hf}" width="${w}" height="${hf}" fill="#c9772f"><title>${m.faltas} faltas</title></rect>
      <text x="${x + w / 2}" y="${base - hr - hf - 6}" text-anchor="middle" font-size="12" fill="#1c2430">${m.realizados}${m.faltas ? ` + ${m.faltas}` : ""}</text>
      <text x="${x + w / 2}" y="${altura - 8}" text-anchor="middle" font-size="12" fill="#5b6573">${nomes[Number(m.mes.slice(5)) - 1]}</text>`;
  }).join("");
  return `<svg viewBox="0 0 ${largura} ${altura}" role="img" aria-label="Atendimentos realizados e faltas por mês">
    <line x1="${margem}" y1="${altura - 26}" x2="${largura}" y2="${altura - 26}" stroke="#d6dde6"/>${barras}</svg>
    <p class="nota"><span style="color:#2c4a6e">■</span> realizados &nbsp; <span style="color:#c9772f">■</span> faltas</p>`;
}

function renderFidelizacao(el) {
  const perfis = perfilPacientes(dados, hoje());
  const r = resumoFidelizacao(perfis);
  const filtro = renderFidelizacao.filtro || "TODOS";
  const lista = perfis.filter((p) => filtro === "TODOS" || p.segmento === filtro)
    .sort((a, b) => b.totalPago - a.totalPago || b.visitas - a.visitas);
  const meses = comparecimentoPorMes(dados.atendimentos, hoje(), 6);
  const realizados = meses.reduce((t, m) => t + m.realizados, 0);
  const faltas = meses.reduce((t, m) => t + m.faltas, 0);
  const cartoes = [
    ["Fidelizados", String(r.contagem.FIDELIZADO), `${String(r.taxaFidelizacao).replace(".", ",")}% de quem fez tratamento`],
    ["Receita dos fidelizados", `${String(r.participacaoReceita).replace(".", ",")}%`, "do total recebido"],
    ["Gasto médio do fiel", formatarMoeda(r.ticketFieis), `demais: ${formatarMoeda(r.ticketDemais)}`],
    ["Ativos", String(r.contagem.ATIVO), "vieram em 90 dias"],
    ["Inativos", String(r.contagem.INATIVO), "sem vir há 90 dias"],
    ["Presença", `${String(Math.round((1000 * realizados) / Math.max(1, realizados + faltas)) / 10).replace(".", ",")}%`, `${faltas} faltas em 6 meses`],
  ];
  el.innerHTML = `
    <div class="cabecalho-secao"><div><h1>Fidelização</h1><p class="subtitulo">Fidelizado: aprovou dois ou mais tratamentos. Ativo: veio nos últimos 90 dias. Inativo: não volta há mais de 90 dias.</p></div></div>
    ${resumo(cartoes)}
    <div class="duas-colunas">
      <section class="cartao"><h2>Comparecimento por mês</h2><div class="grafico">${graficoComparecimento(meses)}</div></section>
      <section class="cartao"><h2>Pacientes por situação</h2>${barrasHorizontais(Object.entries(r.contagem).map(([k, v]) => ({ k, v })), (x) => SEGMENTOS[x.k], (x) => x.v, (x) => plural(x.v, "paciente"))}</section>
    </div>
    <section class="cartao" style="margin-top:16px">
      <div class="cartao-topo"><h2>Pacientes</h2>
        <select id="filtro-segmento"><option value="TODOS">Todos</option>${Object.entries(SEGMENTOS).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></div>
      <div style="max-height:420px;overflow:auto"><table class="tabela"><thead><tr><th>Paciente</th><th>Situação</th><th class="numero">Visitas</th><th class="numero">Faltas</th><th class="numero">Tratamentos</th><th class="numero">Total pago</th><th>Última visita</th><th></th></tr></thead>
      <tbody>${lista.map((x) => `<tr class="clicavel" data-ficha="${x.paciente.id}"><td>${esc(x.paciente.nome)}</td>
        <td><span class="selo ${x.segmento === "FIDELIZADO" ? "APROVADO" : x.segmento === "ATIVO" ? "ABERTO" : x.segmento === "INATIVO" ? "aviso" : ""}">${SEGMENTOS[x.segmento]}</span></td>
        <td class="numero">${x.visitas}</td><td class="numero">${x.faltas}</td><td class="numero">${x.tratamentos}</td><td class="numero">${formatarMoeda(x.totalPago)}</td>
        <td>${formatarData(x.ultimaVisita)}</td>
        <td class="acoes">${x.segmento === "INATIVO" ? `<button class="pequeno whatsapp" data-reativar="${x.paciente.id}">Convidar</button>` : ""}</td></tr>`).join("") ||
        '<tr><td colspan="8" class="vazio">Nenhum paciente.</td></tr>'}</tbody></table></div></section>`;
  $("filtro-segmento").value = filtro;
  $("filtro-segmento").onchange = (e) => { renderFidelizacao.filtro = e.target.value; renderizar(); };
  el.querySelectorAll("[data-ficha]").forEach((tr) => { tr.onclick = () => janelaFicha(paciente(Number(tr.dataset.ficha))); });
  el.querySelectorAll("[data-reativar]").forEach((b) => {
    b.onclick = (e) => { e.stopPropagation(); const p = paciente(Number(b.dataset.reativar)); enviarWhatsApp(p, mensagemReativacao(dados.clinica, p)); };
  });
}

// ---------- Procedimentos ----------

function renderProcedimentos(el) {
  el.innerHTML = `
    <div class="cabecalho-secao"><h1>Procedimentos</h1><button type="button" class="primario" id="novo-proc">Novo procedimento</button></div>
    <section class="cartao"><table class="tabela"><thead><tr><th>Procedimento</th><th>Materiais por sessão</th><th class="numero">Preço</th><th class="numero">Custo de material</th><th class="numero">Margem</th><th class="numero">Retorno</th><th></th></tr></thead>
    <tbody>${dados.procedimentos.map((p) => {
      const custo = custoMateriais(dados, p);
      const materiais = (p.materiais || []).map((m) => { const pr = dados.produtos.find((x) => x.id === m.produtoId); return `${pr?.nome} (${formatarQuantidade(m.quantidade, pr?.unidade)})`; }).join(", ");
      return `<tr><td>${esc(p.nome)}</td><td class="nota">${esc(materiais) || "-"}</td><td class="numero">${formatarMoeda(p.preco)}</td><td class="numero">${custo ? formatarMoeda(custo) : "-"}</td>
      <td class="numero">${p.preco ? `${String(Math.round((1000 * (p.preco - custo)) / p.preco) / 10).replace(".", ",")}%` : "-"}</td>
      <td class="numero">${p.retornoDias ? `${p.retornoDias} dias` : "-"}</td><td class="acoes"><button class="pequeno" data-proc="${p.id}">Editar</button></td></tr>`;
    }).join("")}</tbody></table>
    <p class="nota">O retorno em dias gera a lista de pacientes a contatar. Os materiais saem do estoque quando o atendimento é marcado como realizado; o custo usa o preço médio das compras.</p></section>`;
  $("novo-proc").onclick = () => janelaProcedimento();
  el.querySelectorAll("[data-proc]").forEach((b) => { b.onclick = () => janelaProcedimento(procedimento(Number(b.dataset.proc))); });
}

function janelaProcedimento(p) {
  abrirJanela(p ? "Editar procedimento" : "Novo procedimento", `<div class="campos">
    <label class="inteiro">Nome <input id="pr-nome" value="${esc(p?.nome || "")}" maxlength="60"></label>
    <label>Preço (R$) <input type="number" id="pr-preco" min="0" step="0.01" value="${p?.preco ?? ""}"></label>
    <label>Retorno em dias (0 = sem retorno) <input type="number" id="pr-retorno" min="0" max="365" value="${p?.retornoDias ?? 0}"></label></div>
    <p class="nota" style="margin:14px 0 6px">Materiais usados em cada sessão (deixe em branco o que não usa)</p>
    <div class="campos">${dados.produtos.map((pr) => `<label>${esc(pr.nome)} (${esc(pr.unidade)}) <input type="number" class="pr-material" data-produto="${pr.id}" min="0" step="0.1" value="${(p?.materiais || []).find((m) => m.produtoId === pr.id)?.quantidade ?? ""}"></label>`).join("")}</div>`,
  [{ texto: "Cancelar" }, { texto: "Salvar", classe: "primario", acao: () => {
    const nome = $("pr-nome").value.trim();
    const preco = Number($("pr-preco").value);
    const retornoDias = Math.max(0, Math.round(Number($("pr-retorno").value) || 0));
    if (!nome) return erroJanela("Informe o nome.");
    if (!(preco >= 0)) return erroJanela("Informe o preço.");
    const materiais = [...document.querySelectorAll(".pr-material")].map((i) => ({ produtoId: Number(i.dataset.produto), quantidade: Number(i.value) }))
      .filter((m) => m.quantidade > 0);
    if (p) Object.assign(p, { nome, preco, retornoDias, materiais });
    else dados.procedimentos.push({ id: proximoId(dados.procedimentos), nome, preco, retornoDias, materiais });
    registrar(`${p ? "Alterou" : "Cadastrou"} o procedimento ${nome} (${formatarMoeda(preco)})`);
    salvar();
    renderizar();
    return true;
  } }]);
}

// ---------- Satisfação ----------

const SELO_NPS = { PROMOTOR: "APROVADO", NEUTRO: "aviso", DETRATOR: "atraso" };
const numeroBR = (n) => String(n).replace(".", ",");

function graficoNPS(meses) {
  const largura = 560, altura = 220, topo = 30, base = altura - 30;
  const minimo = Math.min(0, ...meses.filter((m) => m.nps !== null).map((m) => Math.floor((m.nps - 10) / 50) * 50));
  const escala = (v) => base - ((base - topo) * (v - minimo)) / (100 - minimo);
  const passo = (largura - 40) / meses.length;
  const nomes = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  const pontos = meses.map((m, i) => ({ ...m, x: 40 + i * passo + passo / 2 }));
  const validos = pontos.filter((p) => p.nps !== null);
  const linha = validos.map((p, i) => `${i ? "L" : "M"}${p.x},${escala(p.nps)}`).join(" ");
  const guias = [100, 50, 0, -50, -100].filter((v) => v >= minimo).map((v) => `<line x1="40" x2="${largura}" y1="${escala(v)}" y2="${escala(v)}" stroke="${v === 0 ? "#c7cfd9" : "#edf0f3"}"/>
    <text x="32" y="${escala(v) + 4}" text-anchor="end" font-size="11" fill="#8a94a3">${v}</text>`).join("");
  return `<svg viewBox="0 0 ${largura} ${altura}" role="img" aria-label="NPS por mês">${guias}
    <path d="${linha}" fill="none" stroke="#2c4a6e" stroke-width="2"/>
    ${validos.map((p) => `<circle cx="${p.x}" cy="${escala(p.nps)}" r="4" fill="#2c4a6e"><title>${p.respostas} respostas</title></circle>
      <text x="${p.x}" y="${escala(p.nps) - 10}" text-anchor="middle" font-size="12" fill="#1d2533">${p.nps}</text>`).join("")}
    ${pontos.map((p) => `<text x="${p.x}" y="${altura - 10}" text-anchor="middle" font-size="12" fill="#5f6b7a">${nomes[Number(p.mes.slice(5)) - 1]}</text>`).join("")}</svg>`;
}

function renderSatisfacao(el) {
  const dias = renderSatisfacao.dias || 90;
  const inicio = somarDias(hoje(), -(dias - 1));
  const todas = dados.pesquisas || [];
  const periodo = pesquisasNoPeriodo(todas, inicio, hoje());
  const r = calcularNPS(periodo);
  const pendentes = pesquisasPendentes(dados, hoje());
  const comentarios = [...periodo].filter((p) => p.comentario).sort((a, b) => b.data.localeCompare(a.data) || a.nota - b.nota).slice(0, 8);
  el.innerHTML = `
    <div class="cabecalho-secao"><div><h1>Satisfação</h1><p class="subtitulo">Depois de cada atendimento, a paciente recebe a pergunta: de 0 a 10, quanto recomendaria a clínica?</p></div>
      <div class="filtros"><label class="nota">Período</label><select id="dias-nps"><option value="30">Últimos 30 dias</option><option value="90">Últimos 90 dias</option><option value="180">Últimos 180 dias</option></select></div></div>
    ${resumo([
      ["NPS", r.nps === null ? "-" : String(r.nps), zonaNPS(r.nps)],
      ["Respostas", String(r.total), `nos últimos ${dias} dias`],
      ["Promotores", `${numeroBR(r.pctPromotores)}%`, "notas 9 e 10"],
      ["Neutros", `${numeroBR(r.pctNeutros)}%`, "notas 7 e 8"],
      ["Detratores", `${numeroBR(r.pctDetratores)}%`, "notas de 0 a 6"],
      ["Nota média", r.media === null ? "-" : numeroBR(r.media), "de 0 a 10"],
    ])}
    <section class="cartao"><div class="cartao-topo"><h2>Pesquisas para enviar ou registrar</h2><span class="nota">Atendimentos realizados nos últimos 7 dias sem nota</span></div>
      <table class="tabela"><thead><tr><th>Atendimento</th><th>Paciente</th><th>Procedimento</th><th>Pesquisa</th><th></th></tr></thead>
      <tbody>${pendentes.map((a) => `<tr><td>${formatarData(a.data)} ${a.hora}</td><td>${esc(paciente(a.pacienteId)?.nome)}</td><td>${esc(procedimento(a.procedimentoId)?.nome)}</td>
        <td>${a.pesquisaEnviadaEm ? `<span class="selo aviso">Enviada em ${formatarData(a.pesquisaEnviadaEm)}</span>` : '<span class="selo">Não enviada</span>'}</td>
        <td class="acoes"><button class="pequeno whatsapp" data-pesquisa="${a.id}">${a.pesquisaEnviadaEm ? "Reenviar" : "Enviar pesquisa"}</button><button class="pequeno" data-nota="${a.id}">Registrar nota</button></td></tr>`).join("") ||
        '<tr><td colspan="5" class="vazio">Nenhuma pesquisa pendente.</td></tr>'}</tbody></table></section>
    <div class="duas-colunas">
      <section class="cartao"><h2>NPS por mês</h2><div class="grafico">${graficoNPS(npsPorMes(todas, hoje(), 6))}</div>
        <p class="nota">Acima de 75: zona de excelência. De 50 a 74: qualidade. De 0 a 49: aperfeiçoamento. Abaixo de 0: crítica.</p></section>
      <section class="cartao"><h2>Nota por procedimento</h2>${barrasHorizontais(notaPorProcedimento(dados, periodo), (x) => x.procedimento, (x) => x.media, (x) => `nota ${numeroBR(x.media)} · NPS ${x.nps} · ${plural(x.respostas, "resposta")}`)}</section>
    </div>
    <section class="cartao" style="margin-top:16px"><h2>Comentários recentes</h2>
      <table class="tabela"><tbody>${comentarios.map((p) => {
        const g = classificarNota(p.nota);
        const pac = paciente(p.pacienteId);
        return `<tr><td style="width:96px">${formatarData(p.data)}</td><td style="width:120px"><span class="selo ${SELO_NPS[g]}">Nota ${p.nota} · ${GRUPOS_NPS[g]}</span></td>
          <td>${esc(p.comentario)}<div class="nota">${esc(pac?.nome)} · ${esc(procedimento(p.procedimentoId)?.nome)}</div></td>
          <td class="acoes">${g === "DETRATOR" ? `<button class="pequeno whatsapp" data-retorno-nps="${p.id}">Falar com a paciente</button>` : ""}</td></tr>`;
      }).join("") || '<tr><td class="vazio">Nenhum comentário no período.</td></tr>'}</tbody></table></section>`;
  $("dias-nps").value = String(dias);
  $("dias-nps").onchange = (e) => { renderSatisfacao.dias = Number(e.target.value); renderizar(); };
  el.querySelectorAll("[data-pesquisa]").forEach((b) => {
    b.onclick = () => {
      const a = dados.atendimentos.find((x) => x.id === Number(b.dataset.pesquisa));
      const p = paciente(a.pacienteId);
      enviarWhatsApp(p, mensagemPesquisa(dados.clinica, p, procedimento(a.procedimentoId)), () => {
        if (a.pesquisaEnviadaEm === hoje()) return;
        a.pesquisaEnviadaEm = hoje();
        registrar(`Enviou pesquisa de satisfação para ${p.nome}`);
        salvar(); renderizar();
      });
    };
  });
  el.querySelectorAll("[data-nota]").forEach((b) => { b.onclick = () => janelaNota(dados.atendimentos.find((x) => x.id === Number(b.dataset.nota))); });
  el.querySelectorAll("[data-retorno-nps]").forEach((b) => {
    b.onclick = () => {
      const pq = dados.pesquisas.find((x) => x.id === Number(b.dataset.retornoNps));
      const p = paciente(pq.pacienteId);
      enviarWhatsApp(p, `Olá, ${p.nome.split(" ")[0]}! Aqui é da *${dados.clinica}*. Lemos a sua avaliação e queremos entender melhor o que aconteceu para resolver. Podemos conversar?`);
    };
  });
}

function janelaNota(a) {
  const p = paciente(a.pacienteId);
  abrirJanela("Registrar nota da pesquisa", `<p>${esc(p?.nome)} · ${esc(procedimento(a.procedimentoId)?.nome)} · ${formatarData(a.data)}</p>
    <div class="escala-nota">${Array.from({ length: 11 }, (_, n) => `<label><input type="radio" name="nota" value="${n}"><span class="${n >= 9 ? "promotor" : n >= 7 ? "neutro" : "detrator"}">${n}</span></label>`).join("")}</div>
    <div class="campos" style="margin-top:12px"><label class="inteiro">Comentário da paciente (opcional) <textarea id="nt-comentario" rows="3" maxlength="300"></textarea></label></div>`,
  [{ texto: "Cancelar" }, { texto: "Registrar", classe: "primario", acao: () => {
    const marcada = document.querySelector('input[name="nota"]:checked');
    if (!marcada) return erroJanela("Escolha a nota que a paciente deu.");
    try { registrarPesquisa(dados, a, Number(marcada.value), $("nt-comentario").value, hoje(), usuario.id); } catch (err) { return erroJanela(err.message); }
    a.pesquisaEnviadaEm = a.pesquisaEnviadaEm || hoje();
    registrar(`Registrou nota ${marcada.value} na pesquisa de ${p?.nome}`);
    salvar(); avisar("Nota registrada."); renderizar();
    return true;
  } }]);
}

// ---------- Estoque ----------

const SITUACAO_ESTOQUE = { OK: ["Normal", "APROVADO"], BAIXO: ["Abaixo do mínimo", "aviso"], ZERADO: ["Em falta", "atraso"] };
const produto = (id) => dados.produtos.find((p) => p.id === id);

function renderEstoque(el) {
  const situacao = situacaoEstoque(dados, hoje());
  const alertas = lotesEmAlerta(dados, hoje());
  const vencidos = alertas.filter((x) => x.vencido);
  const abaixo = situacao.filter((x) => x.situacao !== "OK");
  const inicioMes = `${hoje().slice(0, 8)}01`;
  const movimentos = [...dados.movimentos].sort((a, b) => b.data.localeCompare(a.data) || b.id - a.id).slice(0, 12);
  el.innerHTML = `
    <div class="cabecalho-secao"><div><h1>Estoque</h1><p class="subtitulo">Controle por lote e validade, com baixa automática nos atendimentos.</p></div>
      <div class="filtros"><button type="button" id="novo-produto">Novo produto</button><button type="button" class="primario" id="nova-entrada">Registrar entrada</button></div></div>
    ${resumo([
      ["Abaixo do mínimo", String(abaixo.length), abaixo.length ? abaixo.map((x) => x.produto.nome).join(", ") : "todos os produtos em dia"],
      ["Vencendo em 30 dias", String(alertas.length - vencidos.length), "lotes para usar primeiro"],
      ["Lotes vencidos", String(vencidos.length), vencidos.length ? "separar para descarte" : "nenhum"],
      ["Valor em estoque", formatarMoeda(valorEmEstoque(dados, hoje())), "pelo custo de compra"],
      ["Consumo no mês", formatarMoeda(consumoNoPeriodo(dados, inicioMes, hoje())), "materiais usados em atendimentos"],
    ])}
    <section class="cartao"><div class="cartao-topo"><h2>Produtos</h2><span class="nota">Clique no produto para ver os lotes e as pacientes que receberam cada um</span></div>
      <table class="tabela"><thead><tr><th>Produto</th><th class="numero">Disponível</th><th class="numero">Mínimo</th><th>Próxima validade</th><th>Situação</th><th></th></tr></thead>
      <tbody>${situacao.map((x) => `<tr class="clicavel" data-produto="${x.produto.id}"><td>${esc(x.produto.nome)}</td>
        <td class="numero">${formatarQuantidade(x.quantidade, x.produto.unidade)}</td><td class="numero">${formatarQuantidade(x.produto.minimo)}</td>
        <td>${x.proximaValidade ? formatarData(x.proximaValidade) : "-"}${x.vencendo.length ? ' <span class="selo aviso">vence em breve</span>' : ""}${x.vencida ? ' <span class="selo atraso">tem lote vencido</span>' : ""}</td>
        <td><span class="selo ${SITUACAO_ESTOQUE[x.situacao][1]}">${SITUACAO_ESTOQUE[x.situacao][0]}</span></td>
        <td class="acoes"><button class="pequeno" data-entrada="${x.produto.id}">Entrada</button></td></tr>`).join("") || '<tr><td colspan="6" class="vazio">Nenhum produto cadastrado. Comece por "Novo produto".</td></tr>'}</tbody></table></section>
    <section class="cartao"><h2>Lotes vencidos ou vencendo</h2>
      <table class="tabela"><thead><tr><th>Produto</th><th>Lote</th><th class="numero">Saldo</th><th>Validade</th><th>Prazo</th><th></th></tr></thead>
      <tbody>${alertas.map((x) => `<tr><td>${esc(x.produto.nome)}</td><td>${esc(x.lote.lote)}</td><td class="numero">${formatarQuantidade(x.lote.quantidade, x.produto.unidade)}</td>
        <td>${formatarData(x.lote.validade)}</td>
        <td>${x.vencido ? `<span class="selo atraso">venceu há ${plural(-x.dias, "dia")}</span>` : `<span class="selo aviso">${x.dias === 0 ? "vence hoje" : `vence em ${plural(x.dias, "dia")}`}</span>`}</td>
        <td class="acoes">${x.vencido ? `<button class="pequeno" data-descartar="${x.lote.id}">Descartar</button>` : '<span class="nota">usar primeiro</span>'}</td></tr>`).join("") || '<tr><td colspan="6" class="vazio">Nenhum lote em alerta.</td></tr>'}</tbody></table></section>
    <section class="cartao"><h2>Últimas movimentações</h2>
      <table class="tabela"><thead><tr><th>Data</th><th>Movimentação</th><th>Produto</th><th>Lote</th><th>Paciente ou motivo</th><th>Feito por</th><th class="numero">Quantidade</th></tr></thead>
      <tbody>${movimentos.map((m) => {
        const pr = produto(m.produtoId);
        const lote = dados.lotes.find((l) => l.id === m.loteId);
        const detalhe = m.tipo === "SAIDA" ? paciente(m.pacienteId)?.nome : m.motivo || (lote?.fornecedor ? `Fornecedor: ${lote.fornecedor}` : "");
        return `<tr><td class="sem-quebra">${formatarData(m.data)}</td><td class="sem-quebra">${esc(TIPOS_MOVIMENTO[m.tipo])}</td><td>${esc(pr?.nome)}</td><td>${esc(lote?.lote)}</td><td>${esc(detalhe)}</td>
          <td>${esc(nomeUsuario(m.usuarioId).split(" ")[0])}</td><td class="numero ${m.quantidade < 0 ? "negativo" : "positivo"}">${m.quantidade > 0 ? "+" : ""}${formatarQuantidade(m.quantidade, pr?.unidade)}</td></tr>`;
      }).join("") || '<tr><td colspan="7" class="vazio">Nenhuma movimentação registrada.</td></tr>'}</tbody></table></section>`;
  $("nova-entrada").onclick = () => janelaEntrada();
  $("novo-produto").onclick = () => janelaProduto();
  el.querySelectorAll("[data-entrada]").forEach((b) => { b.onclick = (e) => { e.stopPropagation(); janelaEntrada(Number(b.dataset.entrada)); }; });
  el.querySelectorAll("[data-produto]").forEach((tr) => { tr.onclick = () => janelaLotes(Number(tr.dataset.produto)); });
  el.querySelectorAll("[data-descartar]").forEach((b) => { b.onclick = () => janelaAjuste(Number(b.dataset.descartar), true); });
}

function janelaEntrada(produtoId) {
  abrirJanela("Registrar entrada", `<div class="campos">
    <label class="inteiro">Produto <select id="en-produto">${dados.produtos.map((p) => `<option value="${p.id}" ${p.id === produtoId ? "selected" : ""}>${esc(p.nome)} (${esc(p.unidade)})</option>`).join("")}</select></label>
    <label>Número do lote <input id="en-lote" maxlength="20" placeholder="Como está na embalagem"></label>
    <label>Validade <input type="date" id="en-validade"></label>
    <label>Quantidade recebida <input type="number" id="en-qtd" min="0" step="0.1"></label>
    <label>Custo por unidade (R$) <input type="number" id="en-custo" min="0" step="0.01"></label>
    <label class="inteiro">Fornecedor <input id="en-fornecedor" maxlength="60"></label></div>`,
  [{ texto: "Cancelar" }, { texto: "Registrar entrada", classe: "primario", acao: () => {
    const e = { produtoId: Number($("en-produto").value), lote: $("en-lote").value, validade: $("en-validade").value, quantidade: $("en-qtd").value,
      custoUnitario: $("en-custo").value === "" ? NaN : $("en-custo").value, fornecedor: $("en-fornecedor").value };
    const erros = validarEntrada(e, hoje());
    if (erros.length) return erroJanela(erros.join(" "));
    let lote;
    try { lote = registrarEntrada(dados, e, hoje(), usuario.id); } catch (err) { return erroJanela(err.message); }
    const pr = produto(e.produtoId);
    registrar(`Registrou entrada de ${formatarQuantidade(Number(e.quantidade), pr.unidade)} de ${pr.nome} (lote ${lote.lote})`);
    salvar(); avisar("Entrada registrada."); renderizar();
    return true;
  } }]);
}

function janelaProduto(p) {
  abrirJanela(p ? "Editar produto" : "Novo produto", `<div class="campos">
    <label class="inteiro">Nome <input id="pd-nome" maxlength="60" value="${esc(p?.nome || "")}"></label>
    <label>Unidade (frasco, ml, un.) <input id="pd-unidade" maxlength="12" value="${esc(p?.unidade || "")}"></label>
    <label>Estoque mínimo <input type="number" id="pd-minimo" min="0" step="0.1" value="${p?.minimo ?? ""}"></label></div>`,
  [{ texto: "Cancelar" }, { texto: "Salvar", classe: "primario", acao: () => {
    const nome = $("pd-nome").value.trim();
    const unidade = $("pd-unidade").value.trim();
    const minimo = Number($("pd-minimo").value);
    if (!nome || !unidade) return erroJanela("Informe nome e unidade.");
    if (!(minimo >= 0)) return erroJanela("Informe o estoque mínimo.");
    if (dados.produtos.some((x) => x.id !== p?.id && x.nome.toLowerCase() === nome.toLowerCase())) return erroJanela("Já existe um produto com esse nome.");
    if (p) Object.assign(p, { nome, unidade, minimo });
    else dados.produtos.push({ id: proximoId(dados.produtos), nome, unidade, minimo });
    registrar(`${p ? "Alterou" : "Cadastrou"} o produto ${nome}`);
    salvar(); renderizar();
    return true;
  } }]);
}

function janelaLotes(produtoId) {
  const pr = produto(produtoId);
  const lotes = dados.lotes.filter((l) => l.produtoId === produtoId).sort((a, b) => b.entrada.localeCompare(a.entrada));
  abrirJanela(pr.nome, `<div class="ficha">
    <dl><dt>Unidade</dt><dd>${esc(pr.unidade)}</dd><dt>Estoque mínimo</dt><dd>${formatarQuantidade(pr.minimo, pr.unidade)}</dd></dl>
    <h3>Lotes</h3><table class="tabela"><thead><tr><th>Lote</th><th>Entrada</th><th>Validade</th><th class="numero">Saldo</th><th>Fornecedor</th><th></th></tr></thead>
    <tbody>${lotes.map((l) => `<tr><td>${esc(l.lote)}</td><td>${formatarData(l.entrada)}</td><td>${formatarData(l.validade)}${l.validade < hoje() && l.quantidade > 0 ? ' <span class="selo atraso">vencido</span>' : ""}</td>
      <td class="numero">${formatarQuantidade(l.quantidade)}</td><td>${esc(l.fornecedor)}</td>
      <td class="acoes"><button type="button" class="pequeno" data-rastrear="${l.id}">Pacientes</button>${l.quantidade > 0 ? `<button type="button" class="pequeno" data-ajustar="${l.id}">Ajustar</button>` : ""}</td></tr>`).join("")}</tbody></table>
    <div id="rastreio"></div></div>`,
  [{ texto: "Fechar" }, { texto: "Editar produto", acao: () => { setTimeout(() => janelaProduto(pr)); return true; } },
    { texto: "Registrar entrada", classe: "primario", acao: () => { setTimeout(() => janelaEntrada(produtoId)); return true; } }]);
  document.querySelectorAll("[data-ajustar]").forEach((b) => { b.onclick = () => { $("janela").close(); janelaAjuste(Number(b.dataset.ajustar), false); }; });
  document.querySelectorAll("[data-rastrear]").forEach((b) => {
    b.onclick = () => {
      const l = dados.lotes.find((x) => x.id === Number(b.dataset.rastrear));
      const lista = pacientesDoLote(dados, l.id);
      $("rastreio").innerHTML = `<h3>Pacientes que receberam o lote ${esc(l.lote)}</h3><table class="tabela"><tbody>${lista.map((x) => `<tr><td>${formatarData(x.data)}</td><td>${esc(x.paciente?.nome)}</td><td>${formatarTelefone(x.paciente?.telefone)}</td><td class="numero">${formatarQuantidade(x.quantidade, pr.unidade)}</td></tr>`).join("") || '<tr><td class="vazio">Nenhum uso registrado deste lote.</td></tr>'}</tbody></table>`;
    };
  });
}

function janelaAjuste(loteId, descarte) {
  const l = dados.lotes.find((x) => x.id === loteId);
  const pr = produto(l.produtoId);
  abrirJanela(descarte ? "Descartar lote vencido" : "Ajustar quantidade", `<p>${esc(pr.nome)} · lote ${esc(l.lote)} · validade ${formatarData(l.validade)}</p>
    <div class="campos">${descarte ? "" : `<label>Quantidade contada (${esc(pr.unidade)}) <input type="number" id="aj-qtd" min="0" step="0.1" value="${l.quantidade}"></label>`}
    <label class="${descarte ? "inteiro" : ""}">Motivo <input id="aj-motivo" maxlength="80" value="${descarte ? "Produto vencido" : ""}" placeholder="Ex.: frasco quebrado, contagem do inventário"></label></div>
    <p class="nota">${descarte ? `Sai do estoque: ${formatarQuantidade(l.quantidade, pr.unidade)}.` : "O sistema registra a diferença entre o saldo atual e a quantidade contada."}</p>`,
  [{ texto: "Cancelar" }, { texto: descarte ? "Descartar" : "Salvar ajuste", classe: "primario", acao: () => {
    const motivo = $("aj-motivo").value.trim();
    const nova = descarte ? 0 : Number($("aj-qtd").value);
    if (!motivo) return erroJanela("Informe o motivo.");
    if (!(nova >= 0)) return erroJanela("Informe a quantidade contada.");
    const mov = ajustarLote(dados, loteId, nova, motivo, hoje(), usuario.id, descarte ? "DESCARTE" : "AJUSTE");
    if (!mov) return erroJanela("A quantidade é igual ao saldo atual.");
    registrar(`${descarte ? "Descartou" : "Ajustou"} ${formatarQuantidade(Math.abs(mov.quantidade), pr.unidade)} de ${pr.nome} (lote ${l.lote}): ${motivo}`);
    salvar(); avisar(descarte ? "Lote descartado." : "Ajuste registrado."); renderizar();
    return true;
  } }]);
}

// ---------- Usuários ----------

function renderUsuarios(el) {
  const historico = [...(dados.historico || [])].reverse();
  const filtro = renderUsuarios.filtro || 0;
  const lista = historico.filter((h) => !filtro || h.usuarioId === filtro).slice(0, 40);
  el.innerHTML = `
    <div class="cabecalho-secao"><div><h1>Usuários</h1><p class="subtitulo">Quem acessa o sistema, com qual perfil, e o histórico do que foi feito.</p></div>
      <div class="filtros"><button type="button" id="novo-usuario">Cadastrar direto</button><button type="button" class="primario" id="novo-convite">Convidar pessoa</button></div></div>
    <section class="cartao"><table class="tabela"><thead><tr><th>Nome</th><th>E-mail</th><th>Perfil</th><th>Situação</th><th>Último acesso</th><th></th></tr></thead>
      <tbody>${dados.usuarios.map((u) => `<tr><td>${esc(u.nome)}${u.id === usuario.id ? ' <span class="nota">(você)</span>' : ""}</td><td>${esc(u.email)}</td><td>${PERFIS[u.perfil].nome}</td>
        <td><span class="selo ${u.ativo ? "APROVADO" : ""}">${u.ativo ? "Ativo" : "Desativado"}</span></td>
        <td>${u.ultimoAcesso ? `${formatarData(u.ultimoAcesso)} ${u.ultimoAcesso.slice(11, 16)}` : "-"}</td>
        <td class="acoes"><button class="pequeno" data-editar-usuario="${u.id}">Editar</button><button class="pequeno" data-ativar="${u.id}">${u.ativo ? "Desativar" : "Reativar"}</button></td></tr>`).join("")}</tbody></table>
      <p class="nota">A secretária vê agenda, pacientes, orçamentos, financeiro, retornos e satisfação. A gestora vê tudo, inclusive indicadores, estoque, preços e usuários.</p></section>
    <section class="cartao"><div class="cartao-topo"><h2>Convites</h2><span class="nota">Código de uso único, válido por 7 dias. A pessoa cria a própria senha na tela de login.</span></div>
      <table class="tabela"><thead><tr><th>Código</th><th>Perfil</th><th>Criado em</th><th>Válido até</th><th>Situação</th><th></th></tr></thead>
      <tbody>${[...(dados.convites || [])].reverse().map((c) => {
        const st = situacaoConvite(c, hoje());
        const quem = c.usadoPor ? ` por ${esc(nomeUsuario(c.usadoPor))}` : "";
        return `<tr><td><code>${c.codigo}</code></td><td>${PERFIS[c.perfil].nome}</td><td>${formatarData(c.criadoEm)}</td><td>${formatarData(c.expiraEm)}</td>
          <td><span class="selo ${{ VALIDO: "ABERTO", USADO: "APROVADO", EXPIRADO: "", CANCELADO: "" }[st]}">${SITUACAO_CONVITE[st]}${quem}</span></td>
          <td class="acoes">${st === "VALIDO" ? `<button class="pequeno" data-copiar-convite="${c.codigo}">Copiar mensagem</button><button class="pequeno" data-cancelar-convite="${c.codigo}">Cancelar</button>` : ""}</td></tr>`;
      }).join("") || '<tr><td colspan="6" class="vazio">Nenhum convite gerado.</td></tr>'}</tbody></table></section>
    <section class="cartao"><div class="cartao-topo"><h2>Histórico de ações</h2>
      <select id="filtro-usuario"><option value="0">Todos os usuários</option>${dados.usuarios.map((u) => `<option value="${u.id}">${esc(u.nome)}</option>`).join("")}</select></div>
      <table class="tabela"><thead><tr><th style="width:150px">Quando</th><th style="width:180px">Usuário</th><th>Ação</th></tr></thead>
      <tbody>${lista.map((h) => `<tr><td>${formatarData(h.quando)} ${h.quando.slice(11, 16)}</td><td>${esc(nomeUsuario(h.usuarioId))}</td><td>${esc(h.acao)}</td></tr>`).join("") || '<tr><td colspan="3" class="vazio">Nenhuma ação registrada.</td></tr>'}</tbody></table></section>`;
  $("novo-usuario").onclick = () => janelaUsuario();
  $("novo-convite").onclick = janelaConvite;
  el.querySelectorAll("[data-copiar-convite]").forEach((b) => { b.onclick = () => copiarTexto(mensagemConvite(dados.convites.find((c) => c.codigo === b.dataset.copiarConvite))); });
  el.querySelectorAll("[data-cancelar-convite]").forEach((b) => {
    b.onclick = () => {
      const c = dados.convites.find((x) => x.codigo === b.dataset.cancelarConvite);
      c.cancelado = true;
      registrar(`Cancelou o convite ${c.codigo}`);
      salvar(); renderizar();
    };
  });
  $("filtro-usuario").value = String(filtro);
  $("filtro-usuario").onchange = (e) => { renderUsuarios.filtro = Number(e.target.value); renderizar(); };
  el.querySelectorAll("[data-editar-usuario]").forEach((b) => { b.onclick = () => janelaUsuario(dados.usuarios.find((u) => u.id === Number(b.dataset.editarUsuario))); });
  el.querySelectorAll("[data-ativar]").forEach((b) => {
    b.onclick = () => {
      const u = dados.usuarios.find((x) => x.id === Number(b.dataset.ativar));
      if (u.ativo) { const motivo = podeDesativar(u, dados.usuarios, usuario.id); if (motivo) return avisar(motivo); }
      u.ativo = !u.ativo;
      registrar(`${u.ativo ? "Reativou" : "Desativou"} o acesso de ${u.nome}`);
      salvar(); renderizar();
    };
  });
}

function janelaUsuario(u) {
  abrirJanela(u ? "Editar usuário" : "Novo usuário", `<div class="campos">
    <label class="inteiro">Nome completo <input id="us-nome" maxlength="80" value="${esc(u?.nome || "")}"></label>
    <label>E-mail <input id="us-email" type="email" maxlength="80" value="${esc(u?.email || "")}" autocomplete="off"></label>
    <label>Perfil <select id="us-perfil">${Object.entries(PERFIS).map(([k, v]) => `<option value="${k}" ${u?.perfil === k ? "selected" : ""}>${v.nome}</option>`).join("")}</select></label>
    <label class="inteiro">${u ? "Nova senha (deixe em branco para manter)" : "Senha inicial"} <input id="us-senha" type="password" autocomplete="new-password"></label></div>
    <p class="nota">Pelo menos 8 caracteres, com letras e números. Combine a senha pessoalmente com a pessoa.</p>`,
  [{ texto: "Cancelar" }, { texto: "Salvar", classe: "primario", acao: () => {
    const dadosForm = { id: u?.id, nome: $("us-nome").value, email: $("us-email").value, perfil: $("us-perfil").value, senha: $("us-senha").value };
    const erros = validarUsuario(dadosForm, dados.usuarios, PERFIS);
    if (u && u.perfil === "GESTOR" && dadosForm.perfil !== "GESTOR") { const motivo = podeDesativar(u, dados.usuarios, usuario.id); if (motivo) erros.push(motivo.replace("desativar o seu próprio acesso", "tirar o seu próprio perfil de gestora")); }
    if (erros.length) return erroJanela(erros.join(" "));
    (async () => {
      if (u) {
        Object.assign(u, { nome: dadosForm.nome.trim(), email: normalizarEmail(dadosForm.email), perfil: dadosForm.perfil });
        if (dadosForm.senha) await trocarSenha(u, dadosForm.senha);
        registrar(`Alterou o cadastro de ${u.nome}${dadosForm.senha ? " e redefiniu a senha" : ""}`);
      } else {
        const novo = await criarUsuario(dadosForm, dados.usuarios);
        dados.usuarios.push(novo);
        registrar(`Cadastrou o usuário ${novo.nome} (${PERFIS[novo.perfil].nome})`);
      }
      perfil = usuario.perfil;
      salvar(); $("janela").close(); avisar("Usuário salvo."); renderizar();
    })();
    return false;
  } }]);
}

function copiarTexto(texto) {
  navigator.clipboard?.writeText(texto).then(() => avisar("Mensagem copiada."), () => avisar("Não foi possível copiar."));
}

function mensagemConvite(c) {
  const endereco = location.href.split("#")[0];
  return `Olá! Você foi convidada para acessar o sistema da ${dados.clinica} como ${PERFIS[c.perfil].nome.toLowerCase()}.\n\n` +
    `1. Abra ${endereco}\n2. Clique em "Recebi um convite"\n3. Digite o código ${c.codigo} e crie a sua senha\n\nO código vale até ${formatarData(c.expiraEm)} e só pode ser usado uma vez.`;
}

function janelaConvite() {
  abrirJanela("Convidar pessoa", `<div class="campos"><label class="inteiro">Perfil de acesso
    <select id="cv-perfil">${Object.entries(PERFIS).map(([k, v]) => `<option value="${k}">${v.nome}</option>`).join("")}</select></label></div>
    <p class="nota">O sistema gera um código de uso único, válido por 7 dias. Envie o código para a pessoa pelo WhatsApp ou pessoalmente; ela mesma cria a senha.</p>`,
  [{ texto: "Cancelar" }, { texto: "Gerar convite", classe: "primario", acao: () => {
    const c = criarConvite(dados, $("cv-perfil").value, usuario.id, hoje());
    registrar(`Gerou convite para ${PERFIS[c.perfil].nome.toLowerCase()} (código ${c.codigo})`);
    salvar(); renderizar();
    setTimeout(() => abrirJanela("Convite gerado", `<p class="codigo-convite">${c.codigo}</p>
      <div class="mensagem-previa">${esc(mensagemConvite(c))}</div>`, [{ texto: "Fechar" }, { texto: "Copiar mensagem", classe: "primario", acao: () => { copiarTexto(mensagemConvite(c)); return false; } }]));
    return true;
  } }]);
}

function janelaMinhaSenha() {
  abrirJanela("Alterar minha senha", `<div class="campos">
    <label class="inteiro">Senha atual <input id="ms-atual" type="password" autocomplete="current-password"></label>
    <label>Nova senha <input id="ms-nova" type="password" autocomplete="new-password"></label>
    <label>Repita a nova senha <input id="ms-repete" type="password" autocomplete="new-password"></label></div>`,
  [{ texto: "Cancelar" }, { texto: "Alterar senha", classe: "primario", acao: () => {
    const nova = $("ms-nova").value;
    const problema = problemaNaSenha(nova);
    if (problema) return erroJanela(problema);
    if (nova !== $("ms-repete").value) return erroJanela("As duas senhas novas não são iguais.");
    (async () => {
      if (!(await autenticar(dados.usuarios, usuario.email, $("ms-atual").value))) return erroJanela("A senha atual não confere.");
      await trocarSenha(usuario, nova);
      registrar("Alterou a própria senha");
      salvar(); $("janela").close(); avisar("Senha alterada.");
    })();
    return false;
  } }]);
}

// ---------- Dados: backup e demonstração ----------

function baixar(nome, conteudo, tipo = "text/csv;charset=utf-8") {
  const url = URL.createObjectURL(new Blob(["\ufeff" + conteudo], { type: tipo }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function janelaDados() {
  abrirJanela("Dados do sistema", `<p>Os dados ficam salvos somente neste navegador. Faça um backup antes de limpar o histórico do navegador.</p>
    <p class="nota">${dados.pacientes.length} pacientes · ${dados.orcamentos.length} orçamentos · ${dados.atendimentos.length} atendimentos · ${dados.pagamentos.length} pagamentos</p>
    <label class="nota">Importar backup (JSON) <input type="file" id="arquivo-backup" accept="application/json"></label>`,
  [{ texto: "Fechar" },
    { texto: "Baixar backup (JSON)", acao: () => { baixar(`backup-consultorio-${hoje()}.json`, JSON.stringify(dados, null, 1), "application/json"); return false; } },
    ...(clinicaId !== "demo" ? [] : [{ texto: "Restaurar demonstração", acao: () => {
      if (!confirm("Substituir todos os dados pelos dados de demonstração?")) return false;
      dados = criarDemonstracao(hoje()); usuario = dados.usuarios.find((u) => u.id === usuario.id) || null; perfil = usuario?.perfil || null;
      if (!usuario) sair(); salvar(); renderizar(); avisar("Dados de demonstração restaurados."); return true;
    } }])]);
  $("arquivo-backup").onchange = async (e) => {
    try {
      const novo = JSON.parse(await e.target.files[0].text());
      if (!Array.isArray(novo.pacientes) || !Array.isArray(novo.orcamentos) || !Array.isArray(novo.usuarios) || !Array.isArray(novo.produtos)) throw new Error();
      if (!confirm("Substituir os dados atuais pelos do backup?")) return;
      dados = novo; usuario = dados.usuarios.find((u) => u.id === usuario.id && u.ativo) || null; perfil = usuario?.perfil || null;
      if (!usuario) return sair(); salvar(); $("janela").close(); renderizar(); avisar("Backup importado.");
    } catch { erroJanela("Arquivo de backup inválido."); }
  };
}

// ---------- Início ----------

// ---------- Login ----------

const tentativas = () => { try { return JSON.parse(sessionStorage.getItem("consultorio:tentativas")) || { falhas: 0, ultima: 0 }; } catch { return { falhas: 0, ultima: 0 }; } };

// ---------- Verificação "não sou um robô" ----------

const desafios = {};

function novoDesafio(id) {
  desafios[id] = gerarDesafio();
  const caixa = $(`verif-${id}`);
  desenharDesafio(caixa.querySelector("canvas"), desafios[id]);
  caixa.querySelector(".verif-resposta").value = "";
}

// Confere a resposta; se errar, troca a imagem (uma imagem vale para uma tentativa).
function verificacaoOk(id) {
  const caixa = $(`verif-${id}`);
  if (caixa.hidden) return true;
  const ok = conferirResposta(desafios[id], caixa.querySelector(".verif-resposta").value);
  if (!ok) novoDesafio(id);
  return ok;
}

function atualizarVerificacaoLogin() {
  const precisa = precisaVerificacaoNoLogin(tentativas().falhas);
  const caixa = $("verif-login");
  if (precisa && caixa.hidden) { caixa.hidden = false; novoDesafio("login"); }
  if (!precisa) caixa.hidden = true;
}

// Procura o e-mail em todas as clínicas salvas neste navegador.
function acharConta(email) {
  for (const c of listaClinicas()) {
    const d = c.id === "demo" ? garantirDemonstracao() : lerClinica(c.id);
    if (d?.usuarios.some((u) => normalizarEmail(u.email) === normalizarEmail(email))) return { id: c.id, dados: d };
  }
  return null;
}

async function entrar(email, senha) {
  const t = tentativas();
  const espera = segundosBloqueado(t.falhas, t.ultima, Date.now());
  if (espera) { $("login-erro").textContent = `Muitas tentativas. Aguarde ${espera} segundos.`; return; }
  if (!verificacaoOk("login")) { $("login-erro").textContent = "Os caracteres da verificação não conferem. Tente com a nova imagem."; return; }
  $("login-entrar").disabled = true;
  const conta = acharConta(email);
  const u = conta ? await autenticar(conta.dados.usuarios, email, senha) : null;
  $("login-entrar").disabled = false;
  if (!u) {
    sessionStorage.setItem("consultorio:tentativas", JSON.stringify({ falhas: t.falhas + 1, ultima: Date.now() }));
    $("login-erro").textContent = "E-mail ou senha incorretos.";
    $("login-senha").value = "";
    atualizarVerificacaoLogin();
    if (!$("verif-login").hidden) novoDesafio("login");
    return;
  }
  sessionStorage.removeItem("consultorio:tentativas");
  $("verif-login").hidden = true;
  $("form-login").reset();
  $("login-erro").textContent = "";
  iniciarSessao(conta.id, conta.dados, u);
}

function sair() {
  usuario = null; perfil = null;
  sessionStorage.removeItem("consultorio:sessao");
  location.hash = "";
  mostrarEntrada("login");
  renderizar();
}

function mostrarEntrada(modo) {
  for (const m of ["login", "criar", "convite"]) $(`painel-${m}`).hidden = m !== modo;
  for (const f of ["form-login", "form-criar", "form-convite"]) $(f).reset();
  for (const e of ["login-erro", "criar-erro", "convite-erro"]) $(e).textContent = "";
  if (modo === "criar" || modo === "convite") novoDesafio(modo);
  if (modo === "login") atualizarVerificacaoLogin();
}

$("form-login").onsubmit = (e) => { e.preventDefault(); entrar($("login-email").value, $("login-senha").value); };

$("form-criar").onsubmit = async (e) => {
  e.preventDefault();
  const gestora = { nome: $("criar-nome").value, email: $("criar-email").value, senha: $("criar-senha").value, confirmacao: $("criar-confirmacao").value };
  const erros = validarClinica($("criar-clinica").value, gestora, emailsCadastrados(), PERFIS);
  if (erros.length) { $("criar-erro").textContent = erros.join(" "); return; }
  if (!verificacaoOk("criar")) { $("criar-erro").textContent = "Os caracteres da verificação não conferem. Tente com a nova imagem."; return; }
  $("criar-botao").disabled = true;
  const nova = await criarClinicaVazia($("criar-clinica").value, gestora, hoje());
  $("criar-botao").disabled = false;
  const id = `c${Date.now().toString(36)}`;
  try { gravarClinica(id, nova); } catch { $("criar-erro").textContent = "Não foi possível salvar neste navegador."; return; }
  registrarAcao(nova, nova.usuarios[0].id, `Criou a conta da clínica ${nova.clinica}`, agora());
  mostrarEntrada("login");
  iniciarSessao(id, nova, nova.usuarios[0]);
  avisar("Clínica criada. Siga os primeiros passos do painel.");
};

$("form-convite").onsubmit = async (e) => {
  e.preventDefault();
  const codigo = $("convite-codigo").value;
  const pessoa = { nome: $("convite-nome").value, email: $("convite-email").value, senha: $("convite-senha").value, confirmacao: $("convite-confirmacao").value };
  // O código diz a qual clínica a pessoa pertence
  const alvo = listaClinicas().map((c) => ({ id: c.id, dados: c.id === "demo" ? garantirDemonstracao() : lerClinica(c.id) }))
    .find((c) => (c.dados?.convites || []).some((x) => x.codigo === normalizarCodigo(codigo)));
  if (!verificacaoOk("convite")) { $("convite-erro").textContent = "Os caracteres da verificação não conferem. Tente com a nova imagem."; return; }
  if (!alvo) { $("convite-erro").textContent = "Código de convite não encontrado."; return; }
  $("convite-botao").disabled = true;
  const r = await aceitarConvite(alvo.dados, codigo, pessoa, hoje(), emailsCadastrados(), PERFIS);
  $("convite-botao").disabled = false;
  if (r.erros.length) { $("convite-erro").textContent = r.erros.join(" "); return; }
  registrarAcao(alvo.dados, r.usuario.id, `Aceitou o convite e criou o próprio acesso (${PERFIS[r.usuario.perfil].nome.toLowerCase()})`, agora());
  gravarClinica(alvo.id, alvo.dados);
  mostrarEntrada("login");
  iniciarSessao(alvo.id, alvo.dados, r.usuario);
  avisar("Acesso criado. Bem-vinda!");
};

document.querySelectorAll("[data-modo]").forEach((b) => { b.onclick = () => mostrarEntrada(b.dataset.modo); });
document.querySelectorAll("[data-trocar]").forEach((b) => { b.onclick = () => novoDesafio(b.dataset.trocar); });
atualizarVerificacaoLogin();
$("dica-convite").textContent = `Na demonstração, use o código ${CONVITE_DEMONSTRACAO}.`;
$("acessos-demo").innerHTML = ACESSOS_DEMONSTRACAO.map((a, i) => `<button type="button" class="acesso" data-acesso="${i}">
  <span><strong>${PERFIS[a.perfil].nome}</strong> · ${esc(a.nome)}</span><span class="nota">${esc(a.email)} · senha ${esc(a.senha)}</span></button>`).join("");
document.querySelectorAll("[data-acesso]").forEach((b) => {
  b.onclick = () => { const a = ACESSOS_DEMONSTRACAO[Number(b.dataset.acesso)]; $("login-email").value = a.email; $("login-senha").value = a.senha; entrar(a.email, a.senha); };
});
$("botao-sair").onclick = () => { registrar("Saiu do sistema"); salvar(); sair(); };
$("botao-senha").onclick = janelaMinhaSenha;
$("botao-opcoes").onclick = janelaDados;
window.addEventListener("hashchange", renderizar);
renderizar();
