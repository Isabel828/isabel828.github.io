// Armazenamento no aparelho, ajustes, ajudantes de tela e formatação usados por todas as telas.
import { MODELOS_PADRAO } from "./ia.js";

export const K = { curriculos: "vxc.curriculos", cvAtual: "vxc.cvAtual", historico: "vxc.historico", ajustes: "vxc.ajustes", antigo: "vxc.curriculo" };
export const STATUS = [
  { id: "salva", nome: "Salva" },
  { id: "candidatei", nome: "Me candidatei" },
  { id: "entrevista", nome: "Entrevista" },
  { id: "proposta", nome: "Proposta" },
  { id: "aprovada", nome: "Aprovada" },
  { id: "recusada", nome: "Recusada" },
];
export const $ = (id) => document.getElementById(id);

// ---------- armazenamento local ----------
export const guardar = {
  ler(chave, padrao) {
    try { const v = localStorage.getItem(chave); return v === null ? padrao : JSON.parse(v); } catch { return padrao; }
  },
  gravar(chave, valor) {
    try { localStorage.setItem(chave, JSON.stringify(valor)); return true; } catch { avisar("Sem espaço para salvar neste aparelho"); return false; }
  },
  apagar(chave) { try { localStorage.removeItem(chave); } catch { /* ignore */ } },
};
// Guarda uma chave e um modelo por provedor; "chave" e "modelo" são os do provedor escolhido.
export function ajustes() {
  const b = { referencia: null, iaAtiva: false, provedor: "gemini", chaves: {}, modelos: {}, ...guardar.ler(K.ajustes, {}) };
  if (b.chave && !b.chaves.gemini) b.chaves = { ...b.chaves, gemini: b.chave };
  return { ...b, chave: b.chaves[b.provedor] || "", modelo: b.modelos[b.provedor] || MODELOS_PADRAO[b.provedor] };
}
/** Outra IA com chave salva, para usar se a escolhida falhar ou atingir o limite. */
export function reservaIA(a = ajustes()) {
  const outro = ["gemini", "groq", "openrouter", "openai", "claude"].find((p) => p !== a.provedor && a.chaves[p]);
  return outro ? { provedor: outro, chave: a.chaves[outro], modelo: a.modelos[outro] || MODELOS_PADRAO[outro] } : null;
}
export function salvarAjustes(mudancas) {
  const { chave, modelo, ...guardado } = { ...guardar.ler(K.ajustes, {}), ...mudancas };
  if (chave && !(guardado.chaves || {}).gemini) guardado.chaves = { ...(guardado.chaves || {}), gemini: chave };
  return guardar.gravar(K.ajustes, guardado);
}
export const curriculos = () => guardar.ler(K.curriculos, []);
export const historico = () => guardar.ler(K.historico, []);

export function salvarRegistro(registro) {
  // Vaga do modo "Só testar": fica só na memória até a pessoa pedir para salvar.
  if (registro?.temporario) return;
  registro.atualizado = new Date().toISOString();
  // Cada mudança de situação fica guardada com a data, para a linha do tempo da candidatura.
  if (registro.status) {
    const etapas = Array.isArray(registro.etapas) ? registro.etapas : [];
    if (etapas.at(-1)?.status !== registro.status) etapas.push({ status: registro.status, data: registro.statusData || hoje() });
    registro.etapas = etapas;
  }
  const lista = historico();
  const i = lista.findIndex((h) => h.id === registro.id);
  if (i >= 0) lista[i] = registro; else lista.unshift(registro);
  if (!guardar.gravar(K.historico, lista)) avisar("O espaço do aparelho acabou. Salve uma cópia em Ajustes e apague vagas antigas.");
}

export function avisar(texto) {
  const el = $("aviso-rapido");
  el.textContent = texto;
  el.classList.add("visivel");
  clearTimeout(avisar.t);
  avisar.t = setTimeout(() => el.classList.remove("visivel"), 2600);
}

export function el(tag, classe, texto) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texto !== undefined) e.textContent = texto;
  return e;
}
export const pct = (v) => (v === null || v === undefined ? "—" : `${String(v).replace(".", ",")}%`);
export const real = (v) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: v % 1 ? 2 : 0 });
export const hoje = () => new Date().toISOString().slice(0, 10);
export const dataCurta = (iso) => new Date(iso.length === 10 ? `${iso}T12:00` : iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });
export const notaDe = (r) => r.coberturaObrigatoria ?? r.coberturaDesejavel;

export async function copiar(texto, mensagem) {
  try { await navigator.clipboard.writeText(texto); avisar(mensagem); } catch { avisar("Não foi possível copiar"); }
}

export function cvSelecionado() { return guardar.ler(K.cvAtual, null); }
export const temIA = () => { const a = ajustes(); return a.iaAtiva && a.chave; };
