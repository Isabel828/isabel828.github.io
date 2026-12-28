// Tendência do mercado (histórico do robô), termos de busca do robô, perfil do LinkedIn e frases de conquista.
import { $, el, avisar, copiar, ajustes, salvarAjustes, reservaIA, historico, curriculos, cvSelecionado, temIA } from "./base.js";
import { inserirNaSecao } from "./candidatura.js";
import { normalizar } from "./motor.js";
import { sugerirTermos, tendenciaMercado, analisarLinkedin, montarFrase } from "./extras.js";
import { agregarMercado, separarSecoes } from "./textos.js";
import { linkedinComIA, frasesComIA } from "./ia.js";

let obterComparador = () => null;
let carregarVagasDoDia = async () => ({});
/** Liga as telas aos dados que ficam em app.js (o comparador e a lista do robô). */
export function iniciarPerfil(deps) {
  obterComparador = deps.obterComparador;
  carregarVagasDoDia = deps.carregarVagasDoDia;
}

// ---------- tendência do mercado e termos do robô ----------
let mercadoRobo = null;
export async function desenharTendencia() {
  if (!mercadoRobo) {
    try { const r = await fetch("mercado.json", { cache: "no-cache" }); mercadoRobo = r.ok ? await r.json() : {}; } catch { mercadoRobo = {}; }
  }
  const t = tendenciaMercado(mercadoRobo);
  $("cartao-tendencia").hidden = !t || t.total < 5;
  if (!t || t.total < 5) return;
  const nomeMes = (m) => new Date(`${m}-15T12:00`).toLocaleDateString("pt-BR", { month: "short", year: "2-digit" });
  $("tendencia-resumo").textContent = `${t.total} vagas novas em ${nomeMes(t.mes)} · ${t.remotas}% remotas · principais fontes: ${t.fontes.slice(0, 3).map(([f, n]) => `${f} (${n})`).join(", ")}.`;
  const meses = $("tendencia-meses");
  meses.replaceChildren();
  const maior = Math.max(1, ...t.porMes.map((m) => m.total));
  for (const m of t.porMes.slice(-6)) {
    const col = el("div", "semana");
    const barra = el("span", "barra-v");
    barra.style.height = `${(100 * m.total) / maior}%`;
    col.append(el("span", "v-num", String(m.total)), barra, el("span", "v-rotulo", nomeMes(m.mes)));
    meses.append(col);
  }
  const lista = $("tendencia-lista");
  lista.replaceChildren();
  for (const r of t.requisitos) {
    const linha = el("div", "linha-mercado");
    const barra = el("span", "barra");
    const cheia = el("span");
    cheia.style.width = `${r.pct}%`;
    barra.append(cheia);
    const seta = r.variacao === null ? "" : r.variacao > 2 ? ` ▲${r.variacao}` : r.variacao < -2 ? ` ▼${-r.variacao}` : "";
    const num = el("span", `m-num ${r.variacao > 2 ? "sobe" : r.variacao < -2 ? "desce" : ""}`, `${r.pct}%${seta}`);
    linha.append(el("span", "m-nome", r.nome), barra, num);
    linha.title = `${r.nome}: pedido em ${r.vagas} de ${t.total} vagas${r.variacao === null ? "" : ` (${r.variacao >= 0 ? "+" : ""}${r.variacao} pontos em relação ao mês anterior)`}`;
    lista.append(linha);
  }
}
let termosNovos = [];
export async function desenharTermos() {
  const dados = await carregarVagasDoDia();
  const atuais = dados.termos || [];
  $("termos-atuais").textContent = atuais.length ? `Hoje o robô busca: ${atuais.join(", ")}.` : "A lista do robô ainda não foi carregada.";
  const sugeridos = sugerirTermos(historico(), atuais);
  const caixa = $("termos-sugeridos");
  caixa.replaceChildren();
  const escolhidos = new Set(sugeridos.map((s) => s.termo));
  const atualizarLista = () => { termosNovos = [...atuais, ...[...escolhidos]]; };
  atualizarLista();
  if (!sugeridos.length) { caixa.append(el("p", "dica", "Ainda sem sugestões: elas vêm das vagas em que você se candidatou ou que deram 70% ou mais.")); return; }
  caixa.append(el("p", "rotulo-campo", "Sugestões tiradas das vagas que interessaram a você (toque para tirar ou pôr)"));
  const et = el("div", "etiquetas");
  for (const s of sugeridos) {
    const b = el("button", "chip pequeno ativo", `${s.termo} · ${s.vezes}`);
    b.setAttribute("aria-pressed", "true");
    b.addEventListener("click", () => {
      if (escolhidos.has(s.termo)) escolhidos.delete(s.termo); else escolhidos.add(s.termo);
      b.classList.toggle("ativo"); b.setAttribute("aria-pressed", String(escolhidos.has(s.termo)));
      atualizarLista();
    });
    et.append(b);
  }
  caixa.append(et);
}
$("termos-copiar").addEventListener("click", () => {
  if (!termosNovos.length) { avisar("Nada para copiar ainda"); return; }
  copiar(`"termos": ${JSON.stringify(termosNovos, null, 2).replace(/\n/g, "\n  ")},`, "Lista copiada. Cole no lugar da lista de termos no GitHub.");
});

// ---------- perfil do LinkedIn ----------
function perfilLinkedin() { return { titulo: "", sobre: "", competencias: "", ...(ajustes().linkedin || {}) }; }
for (const [id, campo] of [["li-titulo", "titulo"], ["li-sobre", "sobre"], ["li-competencias", "competencias"]]) {
  $(id).value = perfilLinkedin()[campo];
  $(id).addEventListener("change", () => salvarAjustes({ linkedin: { ...perfilLinkedin(), [campo]: $(id).value } }));
}
$("li-analisar").addEventListener("click", () => {
  const mercado = agregarMercado(historico());
  const caixa = $("li-resultado");
  caixa.replaceChildren();
  if (mercado.total < 1) { caixa.append(el("p", "aviso", "Compare pelo menos uma vaga para o app saber o que o mercado pede.")); return; }
  const a = analisarLinkedin(perfilLinkedin(), mercado, obterComparador());
  const topo = el("p", "resumo-li");
  topo.append(el("strong", null, a.nota === null ? "" : `${a.nota}%`), ` das ${Math.min(15, mercado.itens.length)} competências mais pedidas nas suas ${a.vagas} vagas aparecem no seu perfil.`);
  caixa.append(topo);
  if (a.faltando.length) {
    caixa.append(el("h3", "subtitulo", "Pedidas nas vagas e ausentes no perfil"));
    const et = el("div", "etiquetas");
    for (const f of a.faltando) {
      const e = el("span", `etiqueta ${f.temNoCv ? "tem-cv" : ""}`, `${f.nome} · ${f.vagas}`);
      e.title = f.temNoCv ? "Está no seu currículo: inclua no perfil" : "Não está no seu currículo: estude antes de colocar";
      et.append(e);
    }
    caixa.append(et, el("p", "legenda", "Em destaque: está no seu currículo, então pode ir para o perfil agora. As outras, só depois de estudar."));
  }
  if (a.alertas.length) {
    const ul = el("ul", "checklist");
    for (const t of a.alertas) ul.append(el("li", "falta", t));
    caixa.append(ul);
  }
});
$("li-ia").addEventListener("click", async (e) => {
  const cv = curriculos().find((c) => c.id === cvSelecionado())?.texto || $("curriculo").value;
  if (!cv.trim()) { avisar("Salve um currículo primeiro"); return; }
  const a = ajustes();
  const pedidas = agregarMercado(historico()).itens.slice(0, 15).map((i) => i.nome);
  e.target.disabled = true; e.target.textContent = "Escrevendo...";
  try {
    const s = await linkedinComIA({ provedor: a.provedor, reserva: reservaIA(a), chave: a.chave, modelo: a.modelo, perfil: perfilLinkedin(), curriculo: cv, pedidas });
    const caixa = $("li-resultado");
    caixa.replaceChildren(el("h3", "subtitulo", "Sugestão da IA (revise antes de colar no LinkedIn)"));
    for (const [rotulo, texto] of [["Título", s.titulo], ["Sobre", s.sobre], ["Competências", s.competencias.join(", ")]]) {
      if (!texto) continue;
      const bloco = el("div", "sugestao");
      const copiarB = el("button", "link", "Copiar");
      copiarB.addEventListener("click", () => copiar(texto, `${rotulo} copiado`));
      const cab = el("div", "cartao-topo");
      cab.append(el("strong", null, rotulo), copiarB);
      bloco.append(cab, el("p", "texto-sugestao", texto));
      caixa.append(bloco);
    }
    if (!s.sobre) caixa.append(el("p", "dica", "O \"Sobre\" sugerido tinha um número que não está no seu currículo, então foi descartado. Tente de novo."));
  } catch (erro) { avisar(erro instanceof TypeError ? "Sem conexão com a IA" : erro.message); }
  finally { e.target.disabled = false; e.target.textContent = "Sugerir título e Sobre com IA"; }
});

// ---------- frases de conquista ----------
const camposFrase = () => ({ acao: $("frase-acao").value, ferramentas: $("frase-ferramentas").value, contexto: $("frase-contexto").value, resultado: $("frase-resultado").value });

/** Seções do currículo onde uma frase de conquista faz sentido; as que não existem entram no fim. */
function preencherSecoes() {
  const { secoes } = separarSecoes($("curriculo").value || "");
  const nomes = secoes.map((x) => x.titulo).filter((t) => t && !/^(resumo|perfil|objetivo|sobre|compet|habilid|idiomas|contato|formac|educac)/i.test(normalizar(t)));
  for (const padrao of ["Experiência", "Projetos"]) if (!nomes.some((n) => normalizar(n).startsWith(normalizar(padrao).slice(0, 6)))) nomes.push(padrao);
  const sel = $("frase-secao");
  sel.replaceChildren(...nomes.map((n) => { const o = el("option", null, n); o.value = n; return o; }));
}

function mostrarFrases(frases, origem) {
  const ul = $("frase-saida");
  ul.replaceChildren();
  preencherSecoes();
  $("frase-destino").hidden = !frases.length;
  for (const f of frases) {
    const li = el("li");
    const texto = el("span", null, f);
    const acoes = el("div", "frase-acoes");
    const usar = el("button", "botao-principal pequeno", "Usar esta");
    usar.addEventListener("click", () => {
      const cv = $("curriculo");
      if (!cv.value.trim()) { avisar("Cole ou envie o currículo primeiro"); return; }
      cv.value = inserirNaSecao(cv.value, $("frase-secao").value, f);
      cv.dispatchEvent(new Event("change"));
      avisar(`Frase colocada em ${$("frase-secao").value}. Confira no texto do currículo.`);
      usar.textContent = "Colocada"; usar.disabled = true;
    });
    const b = el("button", "link", "Copiar");
    b.addEventListener("click", () => copiar(`- ${f}`, "Frase copiada"));
    acoes.append(usar, b);
    li.append(texto, acoes);
    ul.append(li);
  }
  if (origem) ul.append(el("li", "dica", origem));
}
$("frase-montar").addEventListener("click", () => {
  const f = montarFrase(camposFrase());
  if (!f) { avisar("Escreva o que você fez"); $("frase-acao").focus(); return; }
  mostrarFrases([f], camposFrase().resultado.trim() ? "Quer outras versões? Toque em Melhorar com IA." : "Dica: um resultado, mesmo pequeno, deixa a frase muito mais forte.");
});
$("frase-ia").addEventListener("click", async (e) => {
  const c = camposFrase();
  if (!c.acao.trim()) { avisar("Escreva o que você fez"); $("frase-acao").focus(); return; }
  if (!temIA()) {
    mostrarFrases(montarFrase(c) ? [montarFrase(c)] : [], "Para receber versões melhoradas pela IA, ligue a IA em Ajustes com uma chave gratuita (Gemini, Groq ou OpenRouter). Enquanto isso, use a frase montada pelo app.");
    return;
  }
  const a = ajustes();
  const fatos = `O que fiz: ${c.acao}\nFerramentas: ${c.ferramentas}\nPara quem ou onde: ${c.contexto}\nResultado: ${c.resultado}`;
  e.target.disabled = true; e.target.textContent = "Escrevendo...";
  try { mostrarFrases(await frasesComIA({ provedor: a.provedor, reserva: reservaIA(a), chave: a.chave, modelo: a.modelo, fatos }), "Versões da IA, conferidas: nenhuma tem número que você não escreveu."); }
  catch (erro) { avisar(erro instanceof TypeError ? "Sem conexão com a IA" : erro.message); }
  finally { e.target.disabled = false; e.target.textContent = "Melhorar com IA"; }
});
