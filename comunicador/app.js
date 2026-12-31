import { normalizarTelefone, linkWhatsApp } from "./pedidos.js";
import { NTFY, PEDIDOS_PADRAO, gerarTopico, topicoValido, topicoResposta, montarAviso, montarEnvio, linksDoCuidador, registrar, resumoDoHistorico } from "./pedidos.js";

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
let ultimoErro = "";
async function enviar(pedido) {
  const opcoes = { topico: config.topico, nome: config.nome, cuidadorNome: config.cuidador };
  const { url, corpo } = montarEnvio(pedido, opcoes);
  try {
    const r = await fetch(url, { method: "POST", body: corpo });
    if (r.ok) return;
    ultimoErro = `código ${r.status}`;
  } catch (e) { ultimoErro = e?.message || "sem resposta"; }
  // Se o navegador barrou a leitura da resposta (CORS), manda de novo sem ler a resposta: o aviso chega igual.
  if (!/^código/.test(ultimoErro)) {
    try { await fetch(url, { method: "POST", body: corpo, mode: "no-cors" }); return; } catch { /* sem internet */ }
  }
  // Reserva: o formato JSON na raiz do ntfy.
  try {
    const r = await fetch(`${NTFY}/`, { method: "POST", body: JSON.stringify(montarAviso(pedido, opcoes)) });
    if (r.ok) return;
    ultimoErro += `, reserva código ${r.status}`;
  } catch (e) { ultimoErro += `, reserva: ${e?.message || "sem resposta"}`; }
  throw new Error(ultimoErro);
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
    await enviar(pedido);
    historico = registrar(historico, pedido);
    gravar(CHAVE_HIST, historico);
    status.textContent = `Pedido enviado às ${hora()}: ${pedido.rotulo}.`;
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
  return `Oi! Instalei um comunicador para ${config.nome} chamar com um toque. Para receber os pedidos no seu celular:\n1. Instale o app ntfy (grátis, na Play Store ou na App Store).\n2. Abra o app ntfy, toque no + e digite este canal: ${config.topico}\n3. Toque em Inscrever-se e permita as notificações.\nNo Android, depois de instalar o app, este link também abre direto: ${app}\nAtenção: o site ntfy.sh aberto no navegador não toca no celular; use o aplicativo.`;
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
if (config && topicoValido(config.topico)) mostrar("tela-pedidos");
else mostrar("tela-config");
