import { Comparador, tituloDaVaga } from "./motor.js";

const PDFJS = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.4.168";
const CHAVE_CURRICULO = "vxc.curriculo";
const CHAVE_HISTORICO = "vxc.historico";
const $ = (id) => document.getElementById(id);

let comparador;
let catalogo;
let ultimo = null;

// ---------- armazenamento local (pode falhar em modo privado) ----------
const guardar = {
  ler(chave, padrao) {
    try { const v = localStorage.getItem(chave); return v === null ? padrao : JSON.parse(v); } catch { return padrao; }
  },
  gravar(chave, valor) {
    try { localStorage.setItem(chave, JSON.stringify(valor)); } catch { /* sem espaço ou bloqueado */ }
  },
  apagar(chave) { try { localStorage.removeItem(chave); } catch { /* ignore */ } },
};

function avisar(texto) {
  const el = $("aviso-rapido");
  el.textContent = texto;
  el.classList.add("visivel");
  clearTimeout(avisar.t);
  avisar.t = setTimeout(() => el.classList.remove("visivel"), 2600);
}

// ---------- navegação ----------
function mostrar(tela) {
  for (const aba of document.querySelectorAll(".aba")) {
    const ativa = aba.dataset.tela === tela;
    aba.classList.toggle("ativa", ativa);
    aba.setAttribute("aria-selected", String(ativa));
  }
  for (const nome of ["comparar", "resultado", "historico"]) $(`tela-${nome}`).hidden = nome !== tela;
  if (tela === "historico") desenharHistorico();
  window.scrollTo({ top: 0, behavior: "smooth" });
}
document.querySelectorAll(".aba").forEach((aba) => aba.addEventListener("click", () => mostrar(aba.dataset.tela)));

// ---------- leitura do PDF ----------
async function textoDoPdf(arquivo) {
  const pdfjs = await import(`${PDFJS}/pdf.min.mjs`);
  pdfjs.GlobalWorkerOptions.workerSrc = `${PDFJS}/pdf.worker.min.mjs`;
  const pdf = await pdfjs.getDocument({ data: await arquivo.arrayBuffer() }).promise;
  const paginas = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const conteudo = await (await pdf.getPage(i)).getTextContent();
    let linha = "";
    const linhas = [];
    for (const item of conteudo.items) {
      linha += item.str;
      if (item.hasEOL) { linhas.push(linha); linha = ""; } else if (item.str && !item.str.endsWith(" ")) linha += " ";
    }
    if (linha.trim()) linhas.push(linha);
    paginas.push(linhas.map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n"));
  }
  return paginas.join("\n");
}

$("arquivo").addEventListener("change", async (e) => {
  const arquivo = e.target.files[0];
  if (!arquivo) return;
  const estado = $("estado-arquivo");
  estado.textContent = `Lendo ${arquivo.name}...`;
  try {
    const texto = arquivo.type === "text/plain" || arquivo.name.endsWith(".txt") ? await arquivo.text() : await textoDoPdf(arquivo);
    if (texto.trim().length < 50) {
      estado.textContent = "Não encontrei texto nesse PDF (parece ser uma imagem escaneada). Cole o texto do currículo abaixo.";
      return;
    }
    $("curriculo").value = texto;
    estado.textContent = `${arquivo.name} carregado. Confira o texto abaixo se quiser.`;
    salvarCurriculo();
  } catch (erro) {
    console.error(erro);
    estado.textContent = navigator.onLine
      ? "Não consegui ler esse PDF. Tente outro arquivo ou cole o texto abaixo."
      : "Sem internet, o leitor de PDF só funciona se já foi usado antes neste aparelho. Cole o texto abaixo.";
  } finally {
    e.target.value = "";
  }
});

function salvarCurriculo() {
  if ($("lembrar").checked) guardar.gravar(CHAVE_CURRICULO, $("curriculo").value);
}
$("curriculo").addEventListener("change", salvarCurriculo);
$("lembrar").addEventListener("change", () => {
  if ($("lembrar").checked) salvarCurriculo();
  else { guardar.apagar(CHAVE_CURRICULO); avisar("Currículo apagado deste aparelho"); }
});

$("exemplo").addEventListener("click", async () => {
  const [vaga, cv] = await Promise.all([
    fetch("exemplos/vaga_analista_dados.txt").then((r) => r.text()),
    fetch("exemplos/curriculo_exemplo.txt").then((r) => r.text()),
  ]);
  $("vaga").value = vaga;
  if (!$("curriculo").value.trim()) $("curriculo").value = cv;
  avisar("Exemplo carregado");
});

// ---------- comparação ----------
$("analisar").addEventListener("click", () => {
  const vaga = $("vaga").value.trim();
  const cv = $("curriculo").value.trim();
  if (vaga.length < 40) { avisar("Cole o texto completo da vaga"); $("vaga").focus(); return; }
  if (cv.length < 40) { avisar("Envie ou cole o seu currículo"); $("curriculo").focus(); return; }
  salvarCurriculo();
  const r = comparador.comparar(vaga, cv);
  const registro = { id: Date.now(), titulo: tituloDaVaga(vaga), data: new Date().toISOString(), vaga, resultado: r };
  const historico = guardar.ler(CHAVE_HISTORICO, []).filter((h) => h.vaga !== vaga);
  historico.unshift(registro);
  guardar.gravar(CHAVE_HISTORICO, historico.slice(0, 30));
  abrirResultado(registro);
});

$("nova").addEventListener("click", () => { $("vaga").value = ""; mostrar("comparar"); $("vaga").focus(); });

const area = (nome) => comparador.porNome.get(nome)?.area || "";
const pct = (v) => (v === null ? "—" : `${String(v).replace(".", ",")}%`);
function el(tag, classe, texto) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

function itens(alvo, atendidos, faltando, evidencias) {
  alvo.replaceChildren();
  if (!atendidos.length && !faltando.length) { alvo.append(el("p", "vazio", "Nenhum item reconhecido nesta parte.")); return; }
  for (const [nome, ok] of [...faltando.map((n) => [n, false]), ...atendidos.map((n) => [n, true])]) {
    const linha = el("div", "item");
    linha.append(el("span", `marcador ${ok ? "ok" : "falta"}`, ok ? "✓" : "!"));
    const corpo = el("div");
    const titulo = el("div");
    titulo.append(el("span", "item-nome", nome), el("span", "item-area", area(nome)));
    corpo.append(titulo);
    if (ok && evidencias[nome]) corpo.append(el("p", "evidencia", `No seu currículo: "${evidencias[nome]}"`));
    if (!ok) corpo.append(el("p", "evidencia falta", "Não encontrei no seu currículo."));
    linha.append(corpo);
    alvo.append(linha);
  }
}

function abrirResultado(registro) {
  ultimo = registro;
  const r = registro.resultado;
  const aba = document.querySelector('.aba[data-tela="resultado"]');
  aba.disabled = false;

  const p = r.coberturaObrigatoria ?? r.coberturaDesejavel ?? 0;
  const anel = $("anel");
  anel.style.setProperty("--p", p);
  anel.style.setProperty("--cor", p >= 80 ? "#5fbf8a" : p >= 50 ? "#e7a04e" : "#e07a63");
  $("pct-obr").textContent = pct(r.coberturaObrigatoria ?? r.coberturaDesejavel);
  anel.querySelector("small").textContent = r.coberturaObrigatoria === null && r.coberturaDesejavel !== null ? "diferenciais" : "obrigatórios";
  $("nivel").textContent = r.nivel;
  const totalObr = r.obrigatoriosAtendidos.length + r.obrigatoriosFaltando.length;
  $("resumo").textContent = totalObr
    ? `Você mostra ${r.obrigatoriosAtendidos.length} de ${totalObr} requisitos obrigatórios.`
    : "A vaga não separou requisitos obrigatórios.";
  $("pct-des").textContent = r.coberturaDesejavel === null ? "A vaga não lista diferenciais reconhecidos." : `Diferenciais: ${pct(r.coberturaDesejavel)}`;

  const aviso = $("aviso");
  aviso.hidden = !r.semRequisitos;
  aviso.textContent = "Não reconheci competências nesse texto. Confira se colou a descrição completa da vaga, com a parte de requisitos.";

  itens($("lista-obr"), r.obrigatoriosAtendidos, r.obrigatoriosFaltando, r.evidencias);
  const temDes = r.desejaveisAtendidos.length + r.desejaveisFaltando.length > 0;
  $("titulo-des").hidden = !temDes;
  $("lista-des").hidden = !temDes;
  if (temDes) itens($("lista-des"), r.desejaveisAtendidos, r.desejaveisFaltando, r.evidencias);

  const plano = $("plano");
  plano.replaceChildren();
  $("cartao-plano").hidden = r.plano.length === 0;
  for (const item of r.plano) {
    const li = el("li");
    const h = el("h3", null, item.nome);
    h.append(el("span", `selo ${item.obrigatorio ? "obr" : "des"}`, item.obrigatorio ? "obrigatório" : "diferencial"));
    const estudo = el("p");
    estudo.append(el("span", "rotulo", "Para aprender"), item.estudo);
    const frase = el("p", "frase");
    frase.append(el("span", "rotulo", "Se você já fez, escreva assim"), item.exemplo);
    li.append(h, estudo, frase);
    plano.append(li);
  }

  const palavras = $("palavras");
  palavras.replaceChildren();
  const daVaga = [...r.obrigatoriosAtendidos, ...r.obrigatoriosFaltando, ...r.desejaveisAtendidos, ...r.desejaveisFaltando];
  const faltando = new Set([...r.obrigatoriosFaltando, ...r.desejaveisFaltando]);
  for (const n of daVaga) palavras.append(el("span", `etiqueta ${faltando.has(n) ? "falta" : ""}`, n));
  $("copiar").onclick = async () => {
    try { await navigator.clipboard.writeText(daVaga.join(", ")); avisar("Palavras-chave copiadas"); } catch { avisar("Não foi possível copiar"); }
  };

  const outras = $("outras");
  outras.replaceChildren(...r.outrasDoCurriculo.map((n) => el("span", "etiqueta", n)));
  $("cartao-outras").hidden = r.outrasDoCurriculo.length === 0;

  mostrar("resultado");
}

// ---------- histórico ----------
function desenharHistorico() {
  const lista = $("historico");
  const historico = guardar.ler(CHAVE_HISTORICO, []);
  lista.replaceChildren();
  $("historico-vazio").hidden = historico.length > 0;
  $("limpar").hidden = historico.length === 0;
  for (const h of historico) {
    const li = el("li");
    const b = el("button");
    const texto = el("div");
    texto.append(el("div", "titulo", h.titulo),
      el("div", "data", new Date(h.data).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" })));
    const r = h.resultado;
    b.append(texto, el("span", "nota", pct(r.coberturaObrigatoria ?? r.coberturaDesejavel)));
    b.addEventListener("click", () => abrirResultado(h));
    li.append(b);
    lista.append(li);
  }
}
$("limpar").addEventListener("click", () => {
  if (confirm("Apagar todas as vagas do histórico deste aparelho?")) { guardar.apagar(CHAVE_HISTORICO); desenharHistorico(); }
});

// ---------- instalação ----------
let pedidoInstalacao = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  pedidoInstalacao = e;
  $("instalar").hidden = false;
});
$("instalar").addEventListener("click", async () => {
  if (!pedidoInstalacao) return;
  pedidoInstalacao.prompt();
  await pedidoInstalacao.userChoice;
  pedidoInstalacao = null;
  $("instalar").hidden = true;
});
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});

// ---------- início ----------
(async () => {
  catalogo = await fetch("catalogo.json").then((r) => r.json());
  comparador = new Comparador(catalogo);
  const salvo = guardar.ler(CHAVE_CURRICULO, "");
  if (salvo) {
    $("curriculo").value = salvo;
    $("estado-arquivo").textContent = "Seu currículo salvo neste aparelho já está carregado.";
  }
})();
