import { Comparador, tituloDaVaga, extrairDados, compararSalario, montarResumo } from "./motor.js";
import { analisarComIA, MODELO_PADRAO } from "./ia.js";

const PDFJS = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.4.168";
const K = { curriculos: "vxc.curriculos", cvAtual: "vxc.cvAtual", historico: "vxc.historico", ajustes: "vxc.ajustes", antigo: "vxc.curriculo" };
const STATUS = [
  { id: "salva", nome: "Salva" },
  { id: "candidatei", nome: "Me candidatei" },
  { id: "entrevista", nome: "Entrevista" },
  { id: "aprovada", nome: "Aprovada" },
  { id: "recusada", nome: "Recusada" },
];
const $ = (id) => document.getElementById(id);

let comparador;
let atual = null; // registro da vaga aberta no Resultado
let filtro = "todas";

// ---------- armazenamento local ----------
const guardar = {
  ler(chave, padrao) {
    try { const v = localStorage.getItem(chave); return v === null ? padrao : JSON.parse(v); } catch { return padrao; }
  },
  gravar(chave, valor) {
    try { localStorage.setItem(chave, JSON.stringify(valor)); return true; } catch { avisar("Sem espaço para salvar neste aparelho"); return false; }
  },
  apagar(chave) { try { localStorage.removeItem(chave); } catch { /* ignore */ } },
};
const ajustes = () => ({ referencia: null, iaAtiva: false, chave: "", modelo: MODELO_PADRAO, ...guardar.ler(K.ajustes, {}) });
const salvarAjustes = (mudancas) => guardar.gravar(K.ajustes, { ...ajustes(), ...mudancas });
const curriculos = () => guardar.ler(K.curriculos, []);
const historico = () => guardar.ler(K.historico, []);

function salvarRegistro(registro) {
  const lista = historico();
  const i = lista.findIndex((h) => h.id === registro.id);
  if (i >= 0) lista[i] = registro; else lista.unshift(registro);
  guardar.gravar(K.historico, lista.slice(0, 80));
}

function avisar(texto) {
  const el = $("aviso-rapido");
  el.textContent = texto;
  el.classList.add("visivel");
  clearTimeout(avisar.t);
  avisar.t = setTimeout(() => el.classList.remove("visivel"), 2600);
}

function el(tag, classe, texto) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texto !== undefined) e.textContent = texto;
  return e;
}
const pct = (v) => (v === null || v === undefined ? "—" : `${String(v).replace(".", ",")}%`);
const real = (v) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: v % 1 ? 2 : 0 });
const hoje = () => new Date().toISOString().slice(0, 10);
const dataCurta = (iso) => new Date(iso.length === 10 ? `${iso}T12:00` : iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });
const notaDe = (r) => r.coberturaObrigatoria ?? r.coberturaDesejavel;

async function copiar(texto, mensagem) {
  try { await navigator.clipboard.writeText(texto); avisar(mensagem); } catch { avisar("Não foi possível copiar"); }
}

// ---------- navegação ----------
function mostrar(tela) {
  for (const aba of document.querySelectorAll(".aba")) {
    const ativa = aba.dataset.tela === tela;
    aba.classList.toggle("ativa", ativa);
    aba.setAttribute("aria-selected", String(ativa));
  }
  for (const nome of ["comparar", "resultado", "historico", "ajustes"]) $(`tela-${nome}`).hidden = nome !== tela;
  if (tela === "historico") desenharHistorico();
  if (tela === "ajustes") desenharAjustes();
  if (tela === "comparar") desenharLembretes();
  window.scrollTo({ top: 0, behavior: "smooth" });
}
document.querySelectorAll(".aba").forEach((aba) => aba.addEventListener("click", () => mostrar(aba.dataset.tela)));

// ---------- currículos ----------
function cvSelecionado() { return guardar.ler(K.cvAtual, null); }

// Só recria os botões quando a lista muda: recriar no meio de um toque faz o toque se perder.
let chaveSeletor = "";
function desenharSeletor() {
  const lista = curriculos();
  const seletor = $("seletor-cv");
  const idAtual = cvSelecionado();
  const chave = JSON.stringify(lista.map((c) => [c.id, c.nome]));
  if (chave === chaveSeletor) {
    for (const b of seletor.children) b.classList.toggle("ativo", (b.dataset.id || null) === idAtual);
    return;
  }
  chaveSeletor = chave;
  seletor.replaceChildren();
  for (const cv of lista) {
    const b = el("button", `chip ${cv.id === idAtual ? "ativo" : ""}`, cv.nome);
    b.dataset.id = cv.id;
    b.setAttribute("role", "tab");
    b.addEventListener("click", () => selecionarCv(cv.id));
    seletor.append(b);
  }
  const novo = el("button", `chip novo ${idAtual === null ? "ativo" : ""}`, "+ Novo");
  novo.addEventListener("click", () => selecionarCv(null));
  seletor.append(novo);
}

function selecionarCv(id) {
  guardar.gravar(K.cvAtual, id);
  const cv = curriculos().find((c) => c.id === id);
  $("curriculo").value = cv ? cv.texto : "";
  $("cv-nome").value = cv ? cv.nome : "";
  $("estado-arquivo").textContent = cv ? `Currículo "${cv.nome}" carregado.` : "Envie o PDF ou cole o texto de um novo currículo.";
  desenharSeletor();
}

/** Guarda o texto do currículo na versão selecionada (ou cria uma nova). */
function salvarCurriculoAtual() {
  const texto = $("curriculo").value.trim();
  if (texto.length < 40) return null;
  const lista = curriculos();
  let id = cvSelecionado();
  let cv = lista.find((c) => c.id === id);
  const nome = $("cv-nome").value.trim() || cv?.nome || `Currículo ${lista.length + 1}`;
  if (cv) { cv.texto = texto; cv.nome = nome; } else {
    id = `cv${Date.now()}`;
    cv = { id, nome, texto };
    lista.push(cv);
  }
  guardar.gravar(K.curriculos, lista);
  guardar.gravar(K.cvAtual, id);
  $("cv-nome").value = nome;
  desenharSeletor();
  return cv;
}
$("curriculo").addEventListener("change", salvarCurriculoAtual);
$("cv-nome").addEventListener("change", salvarCurriculoAtual);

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
    if (!$("cv-nome").value.trim()) $("cv-nome").value = arquivo.name.replace(/\.(pdf|txt)$/i, "").slice(0, 40);
    salvarCurriculoAtual();
    estado.textContent = `${arquivo.name} carregado e salvo. Confira o texto abaixo se quiser.`;
  } catch (erro) {
    console.error(erro);
    estado.textContent = navigator.onLine
      ? "Não consegui ler esse PDF. Tente outro arquivo ou cole o texto abaixo."
      : "Sem internet, o leitor de PDF só funciona se já foi usado antes neste aparelho. Cole o texto abaixo.";
  } finally {
    e.target.value = "";
  }
});

$("exemplo").addEventListener("click", async () => {
  const [vaga, cv] = await Promise.all([
    fetch("exemplos/vaga_analista_dados.txt").then((r) => r.text()),
    fetch("exemplos/curriculo_exemplo.txt").then((r) => r.text()),
  ]);
  $("vaga").value = vaga;
  if (!$("curriculo").value.trim()) { selecionarCv(null); $("curriculo").value = cv; $("cv-nome").value = "Exemplo"; }
  avisar("Exemplo carregado");
});

// ---------- vaga compartilhada de outro app ----------
function lerCompartilhado() {
  const p = new URLSearchParams(location.search);
  if (!p.has("text") && !p.has("url") && !p.has("title")) return;
  const texto = (p.get("text") || "").trim();
  const titulo = (p.get("title") || "").trim();
  const link = (p.get("url") || "").trim() || (texto.match(/https?:\/\/\S+/) || [""])[0];
  const semLink = texto.replace(/https?:\/\/\S+/g, "").trim();
  if (link) $("link").value = link;
  const aviso = $("aviso-compartilhado");
  if (semLink.length > 200) {
    $("vaga").value = [titulo, semLink].filter(Boolean).join("\n");
    aviso.textContent = "Vaga recebida. Confira se o texto veio completo, com requisitos e diferenciais.";
  } else {
    if (titulo || semLink) $("vaga").value = [titulo, semLink].filter(Boolean).join("\n");
    aviso.replaceChildren("Veio só o link da vaga. Abra a vaga, copie o texto completo e cole abaixo.");
    if (link) {
      const a = el("a", "link", " Abrir a vaga");
      a.href = link; a.target = "_blank"; a.rel = "noopener";
      aviso.append(a);
    }
  }
  aviso.hidden = false;
  history.replaceState(null, "", location.pathname);
}

// ---------- comparação ----------
function compararTodos(vaga, idEscolhido) {
  return curriculos().map((cv) => ({ id: cv.id, nome: cv.nome, r: comparador.comparar(vaga, cv.texto), escolhido: cv.id === idEscolhido }));
}

$("analisar").addEventListener("click", () => {
  const vaga = $("vaga").value.trim();
  if (vaga.length < 40) { avisar("Cole o texto completo da vaga"); $("vaga").focus(); return; }
  const cv = salvarCurriculoAtual();
  if (!cv) { avisar("Envie ou cole o seu currículo"); $("curriculo").focus(); return; }
  const anterior = historico().find((h) => h.vaga === vaga);
  const registro = {
    id: anterior?.id || Date.now(),
    titulo: tituloDaVaga(vaga),
    data: anterior?.data || new Date().toISOString(),
    vaga,
    link: $("link").value.trim() || anterior?.link || "",
    cvId: cv.id,
    cvNome: cv.nome,
    resultado: comparador.comparar(vaga, cv.texto),
    dados: extrairDados(vaga),
    status: anterior?.status || "salva",
    statusData: anterior?.statusData || hoje(),
    retorno: anterior?.retorno || "",
    notas: anterior?.notas || "",
    ia: null,
  };
  salvarRegistro(registro);
  abrirResultado(registro);
  const a = ajustes();
  if (a.iaAtiva && a.chave) rodarIA(registro, cv.texto);
});

$("nova").addEventListener("click", () => { $("vaga").value = ""; $("link").value = ""; $("aviso-compartilhado").hidden = true; mostrar("comparar"); $("vaga").focus(); });

function itens(alvo, atendidos, faltando, evidencias) {
  alvo.replaceChildren();
  if (!atendidos.length && !faltando.length) { alvo.append(el("p", "vazio", "Nenhum item reconhecido nesta parte.")); return; }
  for (const [nome, ok] of [...faltando.map((n) => [n, false]), ...atendidos.map((n) => [n, true])]) {
    const linha = el("div", "item");
    linha.append(el("span", `marcador ${ok ? "ok" : "falta"}`, ok ? "✓" : "!"));
    const corpo = el("div");
    const titulo = el("div");
    titulo.append(el("span", "item-nome", nome), el("span", "item-area", comparador.porNome.get(nome)?.area || ""));
    corpo.append(titulo);
    if (ok && evidencias[nome]) corpo.append(el("p", "evidencia", `No seu currículo: "${evidencias[nome]}"`));
    if (!ok) corpo.append(el("p", "evidencia falta", "Não encontrei no seu currículo."));
    linha.append(corpo);
    alvo.append(linha);
  }
}

function desenharDados(registro) {
  const d = registro.dados || extrairDados(registro.vaga);
  const caixa = $("dados-vaga");
  caixa.replaceChildren();
  const bloco = (rotulo, valor, classe = "") => {
    const b = el("div", `dado ${classe}`);
    b.append(el("span", "dado-rotulo", rotulo), el("span", "dado-valor", valor));
    caixa.append(b);
  };
  bloco("Modalidade", d.modalidade || "Não informada", d.modalidade === "Confira" ? "alerta" : d.modalidade ? "" : "fraco");
  bloco("Nível", d.niveis.length ? d.niveis.join(" / ") : "Não informado", d.niveis.length ? "" : "fraco");
  const ref = ajustes().referencia;
  if (d.salario) {
    const faixa = d.salario.minimo === d.salario.maximo ? real(d.salario.minimo) : `${real(d.salario.minimo)} a ${real(d.salario.maximo)}`;
    const comp = compararSalario(d.salario, ref);
    bloco("Salário", faixa, comp ? (comp.maior ? "bom" : comp.igual ? "" : "alerta") : "");
    if (comp) {
      const texto = comp.igual ? "Igual à sua referência"
        : comp.maior ? `${String(comp.diferenca).replace(".", ",")}% acima da sua referência (${real(ref)})`
          : `${String(Math.abs(comp.diferenca)).replace(".", ",")}% abaixo da sua referência (${real(ref)})`;
      bloco("Comparação", texto, comp.maior ? "bom" : comp.igual ? "" : "alerta");
    }
  } else bloco("Salário", "Não informado", "fraco");
  if (d.cargaHoraria) bloco("Carga horária", d.cargaHoraria);
  const alerta = $("dados-alerta");
  const dicas = [];
  if (d.alerta) dicas.push(d.alerta);
  if (d.salario && !ref) dicas.push("Coloque seu salário de referência em Ajustes para comparar.");
  alerta.textContent = dicas.join(" ");
  alerta.hidden = dicas.length === 0;
}

function desenharCandidatura(registro) {
  const caixa = $("status");
  caixa.replaceChildren();
  for (const s of STATUS) {
    const b = el("button", `chip status-${s.id} ${registro.status === s.id ? "ativo" : ""}`, s.nome);
    b.setAttribute("role", "radio");
    b.setAttribute("aria-checked", String(registro.status === s.id));
    b.addEventListener("click", () => {
      registro.status = s.id;
      registro.statusData = hoje();
      if (s.id === "candidatei" && !registro.retorno) {
        const d = new Date(); d.setDate(d.getDate() + 7);
        registro.retorno = d.toISOString().slice(0, 10);
        $("retorno").value = registro.retorno;
        avisar("Lembrete para verificar em 7 dias");
      }
      salvarRegistro(registro);
      desenharCandidatura(registro);
      atualizarContador();
    });
    caixa.append(b);
  }
  $("retorno").value = registro.retorno || "";
  $("notas").value = registro.notas || "";
  const a = $("abrir-link");
  a.hidden = !registro.link;
  if (registro.link) a.href = registro.link;
}
$("retorno").addEventListener("change", () => { if (atual) { atual.retorno = $("retorno").value; salvarRegistro(atual); atualizarContador(); } });
$("notas").addEventListener("change", () => { if (atual) { atual.notas = $("notas").value; salvarRegistro(atual); } });

function desenharCvs(registro) {
  const todos = compararTodos(registro.vaga, registro.cvId);
  const cartao = $("cartao-cvs");
  cartao.hidden = todos.length < 2;
  if (todos.length < 2) return;
  const melhor = Math.max(...todos.map((t) => notaDe(t.r) ?? -1));
  const lista = $("lista-cvs");
  lista.replaceChildren();
  for (const t of todos.sort((a, b) => (notaDe(b.r) ?? -1) - (notaDe(a.r) ?? -1))) {
    const b = el("button", `linha-cv ${t.escolhido ? "ativo" : ""}`);
    const nome = el("span", "cv-nome", t.nome);
    if ((notaDe(t.r) ?? -1) === melhor && melhor >= 0) nome.append(el("span", "selo bom", "mais aderente"));
    const barra = el("span", "barra");
    const preenchida = el("span");
    preenchida.style.width = `${notaDe(t.r) ?? 0}%`;
    barra.append(preenchida);
    b.append(nome, barra, el("span", "cv-pct", pct(notaDe(t.r))));
    b.addEventListener("click", () => {
      if (t.escolhido) return;
      const cv = curriculos().find((c) => c.id === t.id);
      Object.assign(registro, { cvId: t.id, cvNome: t.nome, resultado: comparador.comparar(registro.vaga, cv.texto), ia: null });
      salvarRegistro(registro);
      abrirResultado(registro);
      avisar(`Resultado com o currículo "${t.nome}"`);
    });
    lista.append(b);
  }
}

function abrirResultado(registro) {
  atual = registro;
  const r = registro.resultado;
  document.querySelector('.aba[data-tela="resultado"]').disabled = false;

  const p = notaDe(r) ?? 0;
  const anel = $("anel");
  anel.style.setProperty("--p", p);
  anel.style.setProperty("--cor", p >= 80 ? "#5fbf8a" : p >= 50 ? "#e7a04e" : "#e07a63");
  $("pct-obr").textContent = pct(notaDe(r));
  anel.querySelector("small").textContent = r.coberturaObrigatoria === null && r.coberturaDesejavel !== null ? "diferenciais" : "obrigatórios";
  $("vaga-titulo").textContent = registro.titulo;
  $("nivel").textContent = r.nivel;
  const totalObr = r.obrigatoriosAtendidos.length + r.obrigatoriosFaltando.length;
  $("resumo-placar").textContent = totalObr
    ? `Você mostra ${r.obrigatoriosAtendidos.length} de ${totalObr} requisitos obrigatórios.`
    : "A vaga não separou requisitos obrigatórios.";
  $("pct-des").textContent = `${r.coberturaDesejavel === null ? "Sem diferenciais reconhecidos" : `Diferenciais: ${pct(r.coberturaDesejavel)}`} · Currículo: ${registro.cvNome || "—"}`;

  const aviso = $("aviso");
  aviso.hidden = !r.semRequisitos;
  aviso.textContent = "Não reconheci competências nesse texto. Confira se colou a descrição completa da vaga, com a parte de requisitos.";

  desenharDados(registro);
  desenharCandidatura(registro);
  desenharCvs(registro);

  itens($("lista-obr"), r.obrigatoriosAtendidos, r.obrigatoriosFaltando, r.evidencias);
  const temDes = r.desejaveisAtendidos.length + r.desejaveisFaltando.length > 0;
  $("titulo-des").hidden = !temDes;
  $("lista-des").hidden = !temDes;
  if (temDes) itens($("lista-des"), r.desejaveisAtendidos, r.desejaveisFaltando, r.evidencias);

  const resumo = montarResumo(r, comparador, registro.titulo);
  $("cartao-resumo").hidden = !resumo;
  $("resumo").textContent = resumo || "";
  $("copiar-resumo").onclick = () => copiar(resumo, "Resumo copiado");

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
  $("copiar").onclick = () => copiar(daVaga.join(", "), "Palavras-chave copiadas");

  $("outras").replaceChildren(...r.outrasDoCurriculo.map((n) => el("span", "etiqueta", n)));
  $("cartao-outras").hidden = r.outrasDoCurriculo.length === 0;

  desenharIA(registro);
  mostrar("resultado");
}

// ---------- IA ----------
function desenharIA(registro, estado) {
  const a = ajustes();
  const cartao = $("cartao-ia");
  const conteudo = $("ia-conteudo");
  cartao.hidden = !(a.iaAtiva && a.chave) && !registro.ia;
  $("refazer-ia").hidden = !(a.iaAtiva && a.chave) || estado === "carregando";
  conteudo.replaceChildren();
  if (estado === "carregando") { conteudo.append(el("p", "carregando", "A IA está lendo a vaga e o currículo...")); return; }
  if (estado instanceof Error) { conteudo.append(el("p", "erro", estado.message)); return; }
  const ia = registro.ia;
  if (!ia) { conteudo.append(el("p", "dica", "Toque em \"Analisar de novo\" para pedir a análise da IA.")); return; }

  if (ia.extras.length) {
    conteudo.append(el("h3", "subtitulo", "Outros requisitos da vaga"));
    for (const x of ia.extras) {
      const linha = el("div", "item");
      linha.append(el("span", `marcador ${x.atendido ? "ok" : "falta"}`, x.atendido ? "✓" : "!"));
      const corpo = el("div");
      corpo.append(el("div", "item-nome", x.requisito));
      corpo.append(x.atendido ? el("p", "evidencia", `No seu currículo: "${x.trecho}"`) : el("p", "evidencia falta", "Não encontrei no seu currículo."));
      linha.append(corpo);
      conteudo.append(linha);
    }
  }
  if (ia.dicas.length) {
    conteudo.append(el("h3", "subtitulo", "Ajustes sugeridos"));
    const ul = el("ul", "dicas-ia");
    for (const d of ia.dicas) ul.append(el("li", null, d));
    conteudo.append(ul);
  }
  if (ia.resumo) {
    const topo = el("div", "cartao-topo");
    topo.append(el("h3", "subtitulo", "Resumo escrito pela IA"));
    const b = el("button", "link", "Copiar");
    b.addEventListener("click", () => copiar(ia.resumo, "Resumo copiado"));
    topo.append(b);
    conteudo.append(topo, el("p", "resumo", ia.resumo));
  }
  conteudo.append(el("p", "dica", "Gerado por IA. Confira cada frase antes de usar no currículo."));
}

async function rodarIA(registro, textoCv) {
  const a = ajustes();
  desenharIA(registro, "carregando");
  try {
    const r = registro.resultado;
    const reconhecidas = [...r.obrigatoriosAtendidos, ...r.obrigatoriosFaltando, ...r.desejaveisAtendidos, ...r.desejaveisFaltando];
    registro.ia = await analisarComIA({ chave: a.chave, modelo: a.modelo, vaga: registro.vaga, curriculo: textoCv, reconhecidas });
    salvarRegistro(registro);
    if (atual?.id === registro.id) desenharIA(registro);
  } catch (erro) {
    const msg = erro instanceof TypeError ? new Error("Sem conexão com a IA. O resultado por regras continua valendo.") : erro;
    if (atual?.id === registro.id) desenharIA(registro, msg);
  }
}
$("refazer-ia").addEventListener("click", () => {
  if (!atual) return;
  const cv = curriculos().find((c) => c.id === atual.cvId);
  if (cv) rodarIA(atual, cv.texto);
});

// ---------- vagas e lembretes ----------
function pendentes() {
  return historico().filter((h) => h.retorno && h.retorno <= hoje() && !["aprovada", "recusada"].includes(h.status));
}
function atualizarContador() {
  const n = pendentes().length;
  const c = $("contador-vagas");
  c.hidden = n === 0;
  c.textContent = n;
}
function desenharLembretes() {
  const n = pendentes().length;
  const faixa = $("faixa-lembretes");
  faixa.hidden = n === 0;
  faixa.textContent = n === 1 ? "1 candidatura para verificar hoje. Toque para ver." : `${n} candidaturas para verificar hoje. Toque para ver.`;
  atualizarContador();
}
$("faixa-lembretes").addEventListener("click", () => { filtro = "verificar"; mostrar("historico"); });

function desenharHistorico() {
  const lista = historico();
  const contagem = Object.fromEntries(STATUS.map((s) => [s.id, lista.filter((h) => (h.status || "salva") === s.id).length]));
  const resumo = $("resumo-vagas");
  resumo.replaceChildren();
  for (const [rotulo, valor] of [["Comparadas", lista.length], ["Candidaturas", contagem.candidatei + contagem.entrevista + contagem.aprovada + contagem.recusada], ["Entrevistas", contagem.entrevista + contagem.aprovada]]) {
    const b = el("div", "numero");
    b.append(el("strong", null, String(valor)), el("span", null, rotulo));
    resumo.append(b);
  }

  const filtros = $("filtros");
  filtros.replaceChildren();
  const opcoes = [{ id: "todas", nome: "Todas" }, { id: "verificar", nome: "Verificar" }, ...STATUS];
  for (const f of opcoes) {
    const n = f.id === "todas" ? lista.length : f.id === "verificar" ? pendentes().length : contagem[f.id];
    if (f.id !== "todas" && !n) continue;
    const b = el("button", `chip ${filtro === f.id ? "ativo" : ""}`, `${f.nome} ${n}`);
    b.addEventListener("click", () => { filtro = f.id; desenharHistorico(); });
    filtros.append(b);
  }

  const ids = new Set(pendentes().map((h) => h.id));
  const visiveis = lista.filter((h) => filtro === "todas" || (filtro === "verificar" ? ids.has(h.id) : (h.status || "salva") === filtro));
  const ul = $("historico");
  ul.replaceChildren();
  $("historico-vazio").hidden = visiveis.length > 0;
  for (const h of visiveis) {
    const li = el("li");
    const b = el("button");
    const texto = el("div");
    const status = STATUS.find((s) => s.id === (h.status || "salva"));
    const linha2 = el("div", "data");
    linha2.append(el("span", `mini status-${status.id}`, status.nome), ` ${dataCurta(h.data)}`);
    if (h.dados?.modalidade) linha2.append(` · ${h.dados.modalidade}`);
    if (ids.has(h.id)) linha2.append(el("span", "verificar", " · verificar hoje"));
    texto.append(el("div", "titulo", h.titulo), linha2);
    b.append(texto, el("span", "nota", pct(notaDe(h.resultado))));
    b.addEventListener("click", () => abrirResultado(h));
    li.append(b);
    ul.append(li);
  }
  atualizarContador();
}

// ---------- ajustes ----------
function desenharAjustes() {
  const a = ajustes();
  $("referencia").value = a.referencia ?? "";
  $("ia-ativa").checked = a.iaAtiva;
  $("ia-chave").value = a.chave ? "••••••••••••" : "";
  $("ia-modelo").value = a.modelo || MODELO_PADRAO;

  const ul = $("lista-curriculos");
  ul.replaceChildren();
  const lista = curriculos();
  $("curriculos-vazio").hidden = lista.length > 0;
  for (const cv of lista) {
    const li = el("li", "linha-ajuste");
    li.append(el("span", "titulo", cv.nome));
    const acoes = el("span", "acoes");
    const renomear = el("button", "link", "Renomear");
    renomear.addEventListener("click", () => {
      const nome = prompt("Novo nome do currículo", cv.nome);
      if (!nome?.trim()) return;
      guardar.gravar(K.curriculos, curriculos().map((c) => (c.id === cv.id ? { ...c, nome: nome.trim().slice(0, 40) } : c)));
      desenharAjustes(); selecionarCv(cvSelecionado());
    });
    const apagar = el("button", "link perigo", "Apagar");
    apagar.addEventListener("click", () => {
      if (!confirm(`Apagar o currículo "${cv.nome}" deste aparelho?`)) return;
      guardar.gravar(K.curriculos, curriculos().filter((c) => c.id !== cv.id));
      if (cvSelecionado() === cv.id) selecionarCv(curriculos()[0]?.id ?? null);
      desenharAjustes();
    });
    acoes.append(renomear, apagar);
    li.append(acoes);
    ul.append(li);
  }
  atualizarPrivacidade();
}
$("referencia").addEventListener("change", () => {
  const v = Number($("referencia").value);
  salvarAjustes({ referencia: v > 0 ? v : null });
  avisar("Salário de referência salvo");
});
$("ia-ativa").addEventListener("change", () => {
  if ($("ia-ativa").checked && !ajustes().chave) { avisar("Cole a chave da API antes de ligar"); $("ia-ativa").checked = false; return; }
  salvarAjustes({ iaAtiva: $("ia-ativa").checked });
  atualizarPrivacidade();
});
$("ia-chave").addEventListener("focus", () => { if ($("ia-chave").value.startsWith("•")) $("ia-chave").value = ""; });
$("ia-chave").addEventListener("change", () => {
  const chave = $("ia-chave").value.trim();
  if (!chave || chave.startsWith("•")) return;
  salvarAjustes({ chave, iaAtiva: true });
  $("ia-chave").value = "••••••••••••";
  $("ia-ativa").checked = true;
  atualizarPrivacidade();
  avisar("Chave salva neste aparelho");
});
$("ia-chave").addEventListener("blur", () => { if (!$("ia-chave").value && ajustes().chave) $("ia-chave").value = "••••••••••••"; });
$("ia-modelo").addEventListener("change", () => salvarAjustes({ modelo: $("ia-modelo").value.trim() || MODELO_PADRAO }));
$("apagar-chave").addEventListener("click", () => {
  salvarAjustes({ chave: "", iaAtiva: false });
  desenharAjustes();
  avisar("Chave apagada");
});

function atualizarPrivacidade() {
  const a = ajustes();
  $("privacidade").textContent = a.iaAtiva && a.chave
    ? "IA ligada: a vaga e o currículo, sem contatos, vão para o Google Gemini. Desligue em Ajustes."
    : "A comparação é feita no seu aparelho. Nenhum texto é enviado para a internet.";
}

$("exportar").addEventListener("click", () => {
  const { chave, ...semChave } = ajustes();
  const dados = { app: "vaga-x-curriculo", versao: 2, exportado: new Date().toISOString(), curriculos: curriculos(), historico: historico(), ajustes: semChave };
  const blob = new Blob([JSON.stringify(dados, null, 1)], { type: "application/json" });
  const a = el("a");
  a.href = URL.createObjectURL(blob);
  a.download = `vaga-x-curriculo-${hoje()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});
$("importar").addEventListener("change", async (e) => {
  const arquivo = e.target.files[0];
  e.target.value = "";
  if (!arquivo) return;
  try {
    const dados = JSON.parse(await arquivo.text());
    if (dados.app !== "vaga-x-curriculo") throw new Error();
    if (!confirm("Restaurar a cópia? Vagas e currículos com o mesmo nome serão substituídos.")) return;
    const cvs = curriculos().filter((c) => !dados.curriculos.some((d) => d.id === c.id));
    guardar.gravar(K.curriculos, [...cvs, ...dados.curriculos]);
    const hs = historico().filter((h) => !dados.historico.some((d) => d.id === h.id));
    guardar.gravar(K.historico, [...dados.historico, ...hs].sort((a, b) => b.id - a.id));
    salvarAjustes({ ...dados.ajustes, chave: ajustes().chave });
    selecionarCv(curriculos()[0]?.id ?? null);
    desenharAjustes();
    avisar("Cópia restaurada");
  } catch { avisar("Esse arquivo não é uma cópia do app"); }
});
$("apagar-tudo").addEventListener("click", () => {
  if (!confirm("Apagar vagas, currículos, ajustes e a chave da IA deste aparelho? Não dá para desfazer.")) return;
  Object.values(K).forEach((k) => guardar.apagar(k));
  selecionarCv(null);
  desenharAjustes();
  avisar("Dados apagados");
});

// ---------- instalação ----------
let pedidoInstalacao = null;
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); pedidoInstalacao = e; $("instalar").hidden = false; });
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
  comparador = new Comparador(await fetch("catalogo.json").then((r) => r.json()));
  // Versão anterior guardava um currículo só: vira o primeiro da lista.
  const antigo = guardar.ler(K.antigo, "");
  if (antigo && !curriculos().length) { guardar.gravar(K.curriculos, [{ id: "cv1", nome: "Meu currículo", texto: antigo }]); guardar.gravar(K.cvAtual, "cv1"); }
  guardar.apagar(K.antigo);
  const lista = curriculos();
  const id = lista.some((c) => c.id === cvSelecionado()) ? cvSelecionado() : lista[0]?.id ?? null;
  selecionarCv(id);
  lerCompartilhado();
  desenharLembretes();
  atualizarPrivacidade();
})();
