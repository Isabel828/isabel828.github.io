import { NTFY, RELAY, PEDIDOS_PADRAO, gerarTopico, topicoValido, topicoResposta, montarAviso, linksDoCuidador, registrar, resumoDoHistorico, normalizarTelefone, linkWhatsApp, linkAtender } from "./pedidos.js?v=7";

const $ = (id) => document.getElementById(id);
const CHAVE = "com.config";
const CHAVE_HIST = "com.historico";
const ler = (k, padrao) => { try { return JSON.parse(localStorage.getItem(k)) ?? padrao; } catch { return padrao; } };
const gravar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* armazenamento cheio ou bloqueado */ } };
const hora = (d = new Date()) => d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

let config = ler(CHAVE, null);
let historico = ler(CHAVE_HIST, []);

function el(tag, classe, texto) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

function avisar(texto) {
  const a = $("aviso");
  a.textContent = texto;
  a.hidden = false;
  clearTimeout(avisar.t);
  avisar.t = setTimeout(() => { a.hidden = true; }, 3500);
}

function mostrar(id) {
  for (const t of document.querySelectorAll(".tela")) t.hidden = t.id !== id;
  window.scrollTo(0, 0);
  if (id === "tela-pedidos") desenharPedidos();
  if (id === "tela-historico") desenharHistorico();
  if (id === "tela-ajustes") desenharAjustes();
  if (id === "tela-convite") $("cv-topico").textContent = config.topico;
}

const pedidosAtivos = () => {
  const ocultos = new Set(config.ocultos || []);
  return [...PEDIDOS_PADRAO, ...(config.extras || [])].filter((p) => !ocultos.has(p.id));
};

// ---------- envio ----------
// O ntfy.sh recusa avisos enviados de dentro de sites (responde "403 blocked").
// Por isso o pedido vai para o intermediário (Google Apps Script), que repassa ao ntfy.
// Depois o app lê o canal (ler funciona) para confirmar que o aviso chegou.
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function confirmar(topico, mensagem, desde) {
  for (let i = 0; i < 6; i++) {
    await espera(1500);
    try {
      const r = await fetch(`${NTFY}/${encodeURIComponent(topico)}/json?poll=1&since=${desde}`, { cache: "no-store" });
      const linhas = (await r.text()).split("\n").filter(Boolean);
      if (linhas.some((l) => { try { return JSON.parse(l).message === mensagem; } catch { return false; } })) return true;
    } catch { /* tenta de novo */ }
  }
  return false;
}
async function publicarAviso(aviso) {
  const relay = localStorage.getItem("com.relay") || RELAY;
  if (!relay) throw new Error("falta configurar o intermediário de envio");
  const desde = Math.floor(Date.now() / 1000) - 5;
  await fetch(relay, { method: "POST", mode: "no-cors", body: JSON.stringify(aviso) });
  if (!(await confirmar(aviso.topic, aviso.message, desde))) throw new Error("o aviso não chegou ao canal");
  return "confirmado";
}
async function enviar(pedido) {
  return publicarAviso(montarAviso(pedido, { topico: config.topico, nome: config.nome, cuidadorNome: config.cuidador }));
}

function falar(texto) {
  if (!config.voz || !("speechSynthesis" in window)) return;
  const f = new SpeechSynthesisUtterance(texto);
  f.lang = "pt-BR";
  speechSynthesis.cancel();
  speechSynthesis.speak(f);
}

// Som forte no próprio aparelho, para chamar quem está perto quando não há internet.
let audio = null;
function alarme(segundos = 4) {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const fim = audio.currentTime + segundos;
    for (let t = audio.currentTime; t < fim; t += 0.5) {
      const o = audio.createOscillator();
      const g = audio.createGain();
      o.type = "square";
      o.frequency.setValueAtTime(880, t);
      o.frequency.setValueAtTime(660, t + 0.25);
      g.gain.setValueAtTime(0.25, t);
      g.gain.setValueAtTime(0, t + 0.45);
      o.connect(g).connect(audio.destination);
      o.start(t); o.stop(t + 0.5);
    }
  } catch { /* navegador sem áudio */ }
  navigator.vibrate?.([300, 150, 300, 150, 300]);
}

async function tocarPedido(pedido, botao) {
  if (botao.disabled) return;
  botao.disabled = true;
  botao.classList.add("enviando");
  const status = $("pd-status");
  status.textContent = `Enviando: ${pedido.rotulo}...`;
  ultimoPedido = pedido;
  desenharContato();
  falar(pedido.mensagem);
  navigator.vibrate?.(80);
  try {
    const como = await enviar(pedido);
    historico = registrar(historico, pedido);
    gravar(CHAVE_HIST, historico);
    status.textContent = como === "confirmado" ? `Pedido entregue às ${hora()}: ${pedido.rotulo}.` : `Pedido enviado às ${hora()}: ${pedido.rotulo}.`;
    botao.classList.add("enviado");
  } catch (erro) {
    status.textContent = navigator.onLine === false
      ? "Sem internet. O aparelho vai tocar um som para chamar quem estiver perto."
      : `Não consegui enviar (${erro.message}). Tente de novo${config.telefone ? ", ligue ou mande pelo WhatsApp abaixo" : " ou use Chamar com som"}.`;
    if (pedido.urgente || navigator.onLine === false) alarme(pedido.urgente ? 8 : 4);
  } finally {
    botao.classList.remove("enviando");
    // Evita mandar o mesmo pedido duas vezes por um toque tremido.
    setTimeout(() => { botao.disabled = false; botao.classList.remove("enviado"); }, 4000);
  }
}

function desenharPedidos() {
  $("pd-nome").textContent = config.nome ? `Olá, ${config.nome}` : "Comunicador";
  const grade = $("pd-grade");
  grade.replaceChildren();
  for (const p of pedidosAtivos()) {
    const b = el("button", `pedido prio-${p.prioridade}${p.urgente ? " urgente" : ""}`);
    b.type = "button";
    b.append(el("span", "icone", p.icone || "🔔"), el("span", "rotulo", p.rotulo));
    b.setAttribute("aria-label", `${p.rotulo}: enviar "${p.mensagem}"`);
    b.addEventListener("click", () => tocarPedido(p, b));
    grade.append(b);
  }
  desenharContato();
  atualizarRede();
  escutarRespostas();
  manterTela();
}

// Ligar ou mandar o último pedido pelo WhatsApp de quem recebe: caminho reserva se o aviso não chegar.
let ultimoPedido = null;
function desenharContato() {
  const caixa = $("pd-contato");
  caixa.hidden = !config.telefone;
  if (!config.telefone) return;
  const quem = config.cuidador || "quem cuida";
  $("pd-ligar").href = `tel:+${config.telefone}`;
  $("pd-ligar").textContent = `Ligar para ${quem}`;
  const texto = ultimoPedido ? `${config.nome}: ${ultimoPedido.mensagem}` : `${config.nome}: Pode vir aqui, por favor?`;
  $("pd-zap").href = linkWhatsApp(config.telefone, texto);
  $("pd-zap").textContent = ultimoPedido ? `WhatsApp: ${ultimoPedido.rotulo}` : `WhatsApp para ${quem}`;
}

function atualizarRede() {
  const rede = $("pd-rede");
  const on = navigator.onLine !== false;
  rede.textContent = on ? "Conectado" : "Sem internet";
  rede.className = `rede ${on ? "on" : "off"}`;
}
window.addEventListener("online", atualizarRede);
window.addEventListener("offline", atualizarRede);

// ---------- resposta de quem cuida ----------
let fonte = null;
function escutarRespostas() {
  if (fonte || !("EventSource" in window)) return;
  fonte = new EventSource(`${NTFY}/${topicoResposta(config.topico)}/sse`);
  fonte.addEventListener("message", (e) => {
    let d;
    try { d = JSON.parse(e.data); } catch { return; }
    if (d.event !== "message" || !d.message) return;
    const caixa = $("pd-resposta");
    caixa.textContent = `${d.message} (${hora(new Date((d.time || Date.now() / 1000) * 1000))})`;
    caixa.hidden = false;
    falar(d.message);
    navigator.vibrate?.([120, 80, 120]);
    clearTimeout(escutarRespostas.t);
    escutarRespostas.t = setTimeout(() => { caixa.hidden = true; }, 10 * 60 * 1000);
  });
}

let travaTela = null;
async function manterTela() {
  if (!config.tela || !("wakeLock" in navigator)) return;
  try { travaTela = await navigator.wakeLock.request("screen"); } catch { /* sem permissão */ }
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && config?.tela && !$("tela-pedidos").hidden) manterTela(); });

$("pd-som").addEventListener("click", () => { alarme(5); $("pd-status").textContent = "Tocando um som para chamar quem está perto."; });
$("pd-historico").addEventListener("click", () => mostrar("tela-historico"));
$("pd-ajustes").addEventListener("click", () => mostrar("tela-ajustes"));
for (const b of document.querySelectorAll(".voltar")) b.addEventListener("click", () => mostrar("tela-pedidos"));

// ---------- configuração e convite ----------
$("cfg-criar").addEventListener("click", () => {
  const nome = $("cfg-nome").value.trim();
  if (!nome) { avisar("Escreva o nome de quem vai usar"); $("cfg-nome").focus(); return; }
  const tel = $("cfg-telefone").value.trim();
  if (tel && !normalizarTelefone(tel)) { avisar("Confira o WhatsApp: DDD e número, ex.: (98) 98888-7777"); $("cfg-telefone").focus(); return; }
  config = { nome, cuidador: $("cfg-cuidador").value.trim(), telefone: normalizarTelefone(tel), topico: gerarTopico(nome), voz: true, tela: false, ocultos: [], extras: [] };
  gravar(CHAVE, config);
  mostrar("tela-convite");
});

function textoConvite() {
  const { app } = linksDoCuidador(config.topico);
  const atender = linkAtender(location.href, config.topico);
  return `Oi! Instalei um comunicador para ${config.nome} chamar com um toque.\nPara ver e responder os pedidos agora, abra: ${atender}\nPara receber mesmo com o celular bloqueado:\n1. Instale o app ntfy (grátis, na Play Store ou na App Store).\n2. Abra o app ntfy, toque no + e digite este canal: ${config.topico}\n3. Toque em Inscrever-se e permita as notificações.\nNo Android, depois de instalar o app, este link também abre direto: ${app}\nAtenção: o site ntfy.sh aberto no navegador não toca no celular; use o aplicativo.`;
}
$("cv-whatsapp").addEventListener("click", () => {
  const url = config.telefone ? linkWhatsApp(config.telefone, textoConvite()) : `https://wa.me/?text=${encodeURIComponent(textoConvite())}`;
  window.open(url, "_blank", "noopener");
});
$("cv-copiar-canal").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText(config.topico); avisar("Canal copiado"); } catch { avisar("Não consegui copiar"); }
});
$("cv-copiar").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText(textoConvite()); avisar("Convite copiado"); } catch { avisar("Não consegui copiar"); }
});
$("cv-testar").addEventListener("click", async () => {
  const st = $("cv-status");
  st.textContent = "Enviando o teste...";
  try {
    await enviar({ id: "teste", rotulo: "Teste", mensagem: "Teste do comunicador: se chegou, está tudo certo.", prioridade: 3, tag: "white_check_mark" });
    st.textContent = "Teste enviado. Confira se chegou no celular de quem cuida e toque em Estou indo para ver a resposta aqui.";
    escutarRespostas();
  } catch (erro) { st.textContent = `Não consegui enviar (${erro.message}). Confira a internet e tente de novo.`; }
});
$("cv-pronto").addEventListener("click", () => mostrar("tela-pedidos"));
$("aj-convite").addEventListener("click", () => mostrar("tela-convite"));

// ---------- histórico ----------
function desenharHistorico() {
  const resumo = resumoDoHistorico(historico);
  const ul = $("hs-resumo");
  ul.replaceChildren();
  if (!resumo.length) ul.append(el("li", "vazio", "Nenhum pedido nas últimas 24 horas."));
  for (const [rotulo, n] of resumo) ul.append(el("li", null, `${rotulo}: ${n} ${n === 1 ? "vez" : "vezes"}`));
  const ol = $("hs-lista");
  ol.replaceChildren();
  for (const h of historico.slice(0, 100)) {
    const d = new Date(h.hora);
    ol.append(el("li", null, `${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} ${hora(d)}: ${h.rotulo}`));
  }
}
$("hs-copiar").addEventListener("click", async () => {
  const linhas = resumoDoHistorico(historico).map(([r, n]) => `- ${r}: ${n}x`);
  const horarios = historico.filter((h) => ["remedio", "dor"].includes(h.id)).slice(0, 20).map((h) => `${hora(new Date(h.hora))} ${h.rotulo}`);
  const texto = `Pedidos de ${config.nome} nas últimas 24 horas:\n${linhas.join("\n") || "- nenhum"}${horarios.length ? `\nHorários de dor e remédio: ${horarios.join(", ")}` : ""}`;
  try { await navigator.clipboard.writeText(texto); avisar("Resumo copiado"); } catch { avisar("Não consegui copiar"); }
});
$("hs-apagar").addEventListener("click", () => { historico = []; gravar(CHAVE_HIST, historico); desenharHistorico(); avisar("Histórico apagado"); });

// ---------- ajustes ----------
function desenharAjustes() {
  $("aj-nome").value = config.nome;
  $("aj-cuidador").value = config.cuidador || "";
  $("aj-telefone").value = config.telefone ? config.telefone.replace(/^55/, "") : "";
  $("aj-voz").checked = Boolean(config.voz);
  $("aj-tela").checked = Boolean(config.tela);
  const caixa = $("aj-pedidos");
  caixa.replaceChildren();
  const ocultos = new Set(config.ocultos || []);
  for (const p of [...PEDIDOS_PADRAO, ...(config.extras || [])]) {
    const r = el("label", "marcar");
    const c = el("input"); c.type = "checkbox"; c.checked = !ocultos.has(p.id); c.dataset.id = p.id;
    if (p.urgente) { c.checked = true; c.disabled = true; }
    r.append(c, el("span", null, `${p.icone || "🔔"} ${p.rotulo}${p.urgente ? " (sempre aparece)" : ""}`));
    if (p.extra) {
      const tirar = el("button", "link", "remover");
      tirar.type = "button";
      tirar.addEventListener("click", () => { config.extras = config.extras.filter((x) => x.id !== p.id); gravar(CHAVE, config); desenharAjustes(); });
      r.append(tirar);
    }
    caixa.append(r);
  }
}
$("aj-adicionar").addEventListener("click", () => {
  const rotulo = $("aj-novo-rotulo").value.trim();
  const mensagem = $("aj-novo-msg").value.trim() || rotulo;
  if (!rotulo) { avisar("Escreva o nome do botão"); return; }
  config.extras = [...(config.extras || []), { id: `extra-${Date.now()}`, rotulo, mensagem, prioridade: Number($("aj-novo-prio").value), icone: "🔔", tag: "bell", extra: true }];
  gravar(CHAVE, config);
  $("aj-novo-rotulo").value = ""; $("aj-novo-msg").value = "";
  desenharAjustes();
  avisar("Botão adicionado");
});
$("aj-salvar").addEventListener("click", () => {
  config.nome = $("aj-nome").value.trim() || config.nome;
  config.cuidador = $("aj-cuidador").value.trim();
  const tel = $("aj-telefone").value.trim();
  if (tel && !normalizarTelefone(tel)) { avisar("Confira o WhatsApp: DDD e número"); $("aj-telefone").focus(); return; }
  config.telefone = normalizarTelefone(tel);
  config.voz = $("aj-voz").checked;
  config.tela = $("aj-tela").checked;
  config.ocultos = [...document.querySelectorAll("#aj-pedidos input[data-id]")].filter((c) => !c.checked).map((c) => c.dataset.id);
  gravar(CHAVE, config);
  if (!config.tela && travaTela) { travaTela.release?.(); travaTela = null; }
  mostrar("tela-pedidos");
});

// ---------- início ----------
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
// ---------- modo de quem atende ----------
const CHAVE_ATENDER = "com.atender";
let atender = ler(CHAVE_ATENDER, null);
let fonteAtender = null;
const vistos = new Set();

function trocarModo() {
  if (fonte) { fonte.close(); fonte = null; }
  if (fonteAtender) { fonteAtender.close(); fonteAtender = null; }
  localStorage.removeItem(CHAVE);
  localStorage.removeItem(CHAVE_ATENDER);
  config = null; atender = null;
  mostrar("tela-escolha");
}
for (const b of document.querySelectorAll(".trocar-modo")) b.addEventListener("click", trocarModo);
$("es-pedir").addEventListener("click", () => mostrar("tela-config"));
$("es-atender").addEventListener("click", () => mostrar("tela-atender-config"));

$("at-entrar").addEventListener("click", () => {
  const canal = $("at-canal").value.trim().replace(/^.*ntfy\.sh\//, "").replace(/^.*#atender=/, "");
  if (!topicoValido(canal)) { avisar("Confira o canal: copie do aparelho de quem pede ajuda"); $("at-canal").focus(); return; }
  atender = { topico: decodeURIComponent(canal), nome: $("at-nome").value.trim() };
  gravar(CHAVE_ATENDER, atender);
  abrirAtender();
});

function abrirAtender() {
  for (const t of document.querySelectorAll(".tela")) t.hidden = t.id !== "tela-atender";
  $("at-canal-mostra").textContent = atender.topico;
  $("at-notificar").hidden = !("Notification" in window) || Notification.permission === "granted";
  carregarRecentes();
  if (!fonteAtender && "EventSource" in window) {
    fonteAtender = new EventSource(`${NTFY}/${encodeURIComponent(atender.topico)}/sse`);
    fonteAtender.addEventListener("open", () => { $("at-rede").textContent = "Recebendo"; $("at-rede").className = "rede on"; });
    fonteAtender.addEventListener("error", () => { $("at-rede").textContent = "Reconectando..."; $("at-rede").className = "rede off"; });
    fonteAtender.addEventListener("message", (e) => { try { const d = JSON.parse(e.data); if (d.event === "message") chegou(d, true); } catch { /* linha que não é mensagem */ } });
  }
}

async function carregarRecentes() {
  try {
    const r = await fetch(`${NTFY}/${encodeURIComponent(atender.topico)}/json?poll=1&since=12h`, { cache: "no-store" });
    const linhas = (await r.text()).split("\n").filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } });
    for (const d of linhas) if (d?.event === "message") chegou(d, false);
  } catch { /* sem internet: a lista começa vazia e vai enchendo pelo canal ao vivo */ }
}

function chegou(d, aoVivo) {
  if (!d.id || vistos.has(d.id)) return;
  vistos.add(d.id);
  $("at-vazio").hidden = true;
  const quando = new Date((d.time || Date.now() / 1000) * 1000);
  const li = el("li", `pedido-recebido prio-${d.priority || 3}`);
  li.append(el("span", "pr-hora", hora(quando)), el("strong", "pr-titulo", d.title || "Pedido"), el("span", "pr-msg", d.message || ""));
  const acoes = el("div", "acoes linha");
  for (const [rotulo, texto] of [["Estou indo", "está indo"], ["Em 5 minutos", "vai em 5 minutos"]]) {
    const b = el("button", "botao-grande pequeno", rotulo);
    b.addEventListener("click", async () => {
      b.disabled = true;
      try { await publicarAviso({ topic: topicoResposta(atender.topico), message: `${atender.nome || "Alguém"} ${texto}`, tags: ["white_check_mark"] }); li.classList.add("respondido"); b.textContent = "Resposta enviada"; }
      catch { b.disabled = false; avisar("Não consegui responder. Confira a internet."); }
    });
    acoes.append(b);
  }
  li.append(acoes);
  $("at-lista").prepend(li);
  if (aoVivo) {
    alarme((d.priority || 3) >= 5 ? 6 : 1.5);
    if ("Notification" in window && Notification.permission === "granted" && document.visibilityState !== "visible") {
      try { new Notification(d.title || "Pedido", { body: d.message, icon: "icone-192.png", tag: d.id }); } catch { /* sem suporte */ }
    }
  }
}
$("at-notificar").addEventListener("click", async () => {
  try { const p = await Notification.requestPermission(); $("at-notificar").hidden = p === "granted"; } catch { /* sem suporte */ }
});
$("at-copiar").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText(atender.topico); avisar("Canal copiado: no app ntfy, toque no + e cole"); } catch { avisar("Não consegui copiar"); }
});
$("at-testar-som").addEventListener("click", () => alarme(2));

// ---------- início ----------
function lerLinkAtender() {
  const canal = (location.hash.match(/^#atender=(.+)$/) || [])[1];
  if (!canal) return false;
  history.replaceState(null, "", location.pathname);
  $("at-canal").value = decodeURIComponent(canal);
  if (atender && atender.topico === decodeURIComponent(canal)) abrirAtender();
  else mostrar("tela-atender-config");
  return true;
}
window.addEventListener("hashchange", lerLinkAtender);
if (lerLinkAtender()) { /* aberto pelo link do convite */ } else if (atender && topicoValido(atender.topico)) abrirAtender();
else if (config && topicoValido(config.topico)) mostrar("tela-pedidos");
else mostrar("tela-escolha");
