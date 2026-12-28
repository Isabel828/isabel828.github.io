import { Comparador, tituloDaVaga, extrairDados, compararSalario, montarResumo } from "./motor.js";
import { analisarComIA, escreverComIA, perguntasComIA, MODELOS_PADRAO } from "./ia.js";
import { sinaisDeGolpe, extrairCnpj, cnpjValido, consultarCnpj } from "./confianca.js";
import { montarPdf, MODELOS, CORES, ESTILO_PADRAO } from "./pdf.js";
import { detectarATS, verificarCurriculoATS, vagasSemelhantes, resumoReaproveitado, separarVagas, ranquearVagas } from "./ats.js";
import { nomeDoCurriculo, montarMensagem, montarCarta, perguntasEntrevista, agregarMercado, linksBusca, montarCurriculoAjustado, UFS, TIPOS_OPORTUNIDADE, ESCOLARIDADES_BUSCA } from "./textos.js";

const PDFJS = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.4.168";
const JSPDF = "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js";
const K = { curriculos: "vxc.curriculos", cvAtual: "vxc.cvAtual", historico: "vxc.historico", ajustes: "vxc.ajustes", antigo: "vxc.curriculo" };
const STATUS = [
  { id: "salva", nome: "Salva" },
  { id: "candidatei", nome: "Me candidatei" },
  { id: "entrevista", nome: "Entrevista" },
  { id: "proposta", nome: "Proposta" },
  { id: "aprovada", nome: "Aprovada" },
  { id: "recusada", nome: "Recusada" },
];
const $ = (id) => document.getElementById(id);

let comparador;
let atual = null; // registro da vaga aberta no Resultado
let filtro = "todas";
let ordem = "recentes";
const MODELO_ANTIGO = { classico: "moderno", compacto: "minimalista" };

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
// Guarda uma chave e um modelo por provedor; "chave" e "modelo" são os do provedor escolhido.
function ajustes() {
  const b = { referencia: null, iaAtiva: false, provedor: "gemini", chaves: {}, modelos: {}, ...guardar.ler(K.ajustes, {}) };
  if (b.chave && !b.chaves.gemini) b.chaves = { ...b.chaves, gemini: b.chave };
  return { ...b, chave: b.chaves[b.provedor] || "", modelo: b.modelos[b.provedor] || MODELOS_PADRAO[b.provedor] };
}
/** Outra IA com chave salva, para usar se a escolhida falhar ou atingir o limite. */
function reservaIA(a = ajustes()) {
  const outro = ["gemini", "groq", "claude"].find((p) => p !== a.provedor && a.chaves[p]);
  return outro ? { provedor: outro, chave: a.chaves[outro], modelo: a.modelos[outro] || MODELOS_PADRAO[outro] } : null;
}
function salvarAjustes(mudancas) {
  const { chave, modelo, ...guardado } = { ...guardar.ler(K.ajustes, {}), ...mudancas };
  if (chave && !(guardado.chaves || {}).gemini) guardado.chaves = { ...(guardado.chaves || {}), gemini: chave };
  return guardar.gravar(K.ajustes, guardado);
}
const curriculos = () => guardar.ler(K.curriculos, []);
const historico = () => guardar.ler(K.historico, []);

function salvarRegistro(registro) {
  const lista = historico();
  const i = lista.findIndex((h) => h.id === registro.id);
  if (i >= 0) lista[i] = registro; else lista.unshift(registro);
  if (!guardar.gravar(K.historico, lista)) avisar("O espaço do aparelho acabou. Salve uma cópia em Ajustes e apague vagas antigas.");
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
  if (tela === "historico") { desenharBusca(); desenharHistorico(); desenharVagasDoDia(); }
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

function novoRegistro(vaga, cv, link = "") {
  const anterior = historico().find((h) => h.vaga === vaga);
  return {
    id: anterior?.id || Date.now() + Math.floor(Math.random() * 1000),
    titulo: tituloDaVaga(vaga),
    data: anterior?.data || new Date().toISOString(),
    vaga,
    link: link || anterior?.link || "",
    cvId: cv.id,
    cvNome: cv.nome,
    resultado: comparador.comparar(vaga, cv.texto),
    dados: extrairDados(vaga),
    status: anterior?.status || "salva",
    statusData: anterior?.statusData || hoje(),
    retorno: anterior?.retorno || "",
    notas: anterior?.notas || "",
    textos: anterior?.textos,
    respostas: anterior?.respostas,
    ia: null,
  };
}

$("analisar").addEventListener("click", () => {
  const vagas = separarVagas($("vaga").value);
  if (vagas.length > 1) {
    const cvLote = salvarCurriculoAtual();
    if (!cvLote) { avisar("Envie ou cole o seu currículo"); $("curriculo").focus(); return; }
    // Várias vagas: cada uma vira um registro, e a lista abre pelas mais compatíveis.
    const registros = vagas.map((v) => novoRegistro(v, cvLote));
    const ids = new Set(registros.map((r) => r.id));
    guardar.gravar(K.historico, [...registros, ...historico().filter((h) => !ids.has(h.id) && !vagas.includes(h.vaga))]);
    $("vaga").value = "";
    ordem = "compativeis"; filtro = "todas";
    avisar(`${vagas.length} vagas comparadas`);
    mostrar("historico");
    return;
  }
  const vaga = $("vaga").value.trim();
  if (vaga.length < 40) { avisar("Cole o texto completo da vaga"); $("vaga").focus(); return; }
  const cv = salvarCurriculoAtual();
  if (!cv) { avisar("Envie ou cole o seu currículo"); $("curriculo").focus(); return; }
  const registro = novoRegistro(vaga, cv, $("link").value.trim());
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
  bloco("Contrato", d.contratos?.length ? d.contratos.join(" / ") : "Não informado", d.contratos?.length ? "" : "fraco");
  bloco("Escolaridade", d.escolaridade?.length ? d.escolaridade.join(" / ") : "Não informada", d.escolaridade?.length ? "" : "fraco");
  if (d.tipo && d.tipo !== "Emprego") bloco("Tipo", d.tipo, "bom");
  if (d.cargaHoraria) bloco("Carga horária", d.cargaHoraria);
  const alerta = $("dados-alerta");
  const dicas = [];
  if (d.alerta) dicas.push(d.alerta);
  if (d.salario && !ref) dicas.push("Coloque seu salário de referência em Ajustes para comparar.");
  alerta.textContent = dicas.join(" ");
  alerta.hidden = dicas.length === 0;
}

function desenharConfianca(registro) {
  const sinais = sinaisDeGolpe(registro.vaga);
  const caixa = $("confianca");
  caixa.replaceChildren();
  const altos = sinais.filter((s) => s.nivel === "alto").length;
  $("confianca-selo").textContent = altos ? "Cuidado" : sinais.length ? "Confira" : "Sem sinais de golpe";
  $("confianca-selo").className = `selo-ats ${altos ? "perigo" : sinais.length ? "atencao" : "bom"}`;
  if (!sinais.length) caixa.append(el("p", "dica", "Não encontrei sinais comuns de golpe no texto da vaga. Mesmo assim, desconfie se pedirem dinheiro em qualquer etapa."));
  for (const s of sinais) {
    const p = el("p", `sinal ${s.nivel}`);
    p.append(el("span", `marcador ${s.nivel === "alto" ? "falta" : "atencao"}`, "!"), s.texto);
    caixa.append(p);
  }
  const linha = el("div", "linha-cnpj");
  const campo = el("input"); campo.type = "text"; campo.inputMode = "numeric"; campo.placeholder = "CNPJ da empresa"; campo.className = "campo-curto";
  campo.value = registro.cnpj || extrairCnpj(registro.vaga) || "";
  const botao = el("button", "botao-secundario pequeno", "Conferir empresa");
  const saida = el("div", "empresa");
  botao.addEventListener("click", async () => {
    const n = campo.value.replace(/\D/g, "");
    if (!cnpjValido(n)) { saida.replaceChildren(el("p", "erro", "Esse CNPJ não é válido. Confira os números.")); return; }
    botao.disabled = true; botao.textContent = "Consultando...";
    try {
      const e = await consultarCnpj(n);
      registro.cnpj = n; registro.empresa = e; salvarRegistro(registro);
      desenharEmpresa(saida, e);
    } catch (erro) {
      saida.replaceChildren(el("p", "erro", erro instanceof TypeError ? "Sem conexão para consultar agora." : erro.message));
    } finally { botao.disabled = false; botao.textContent = "Conferir empresa"; }
  });
  linha.append(campo, botao);
  caixa.append(el("p", "rotulo-campo", "Conferir a empresa na Receita Federal (gratuito)"), linha, saida);
  if (registro.empresa) desenharEmpresa(saida, registro.empresa);
}
function desenharEmpresa(caixa, e) {
  caixa.replaceChildren();
  const topo = el("p", `empresa-situacao ${e.ativa ? "bom" : "perigo"}`, e.ativa ? `✓ Empresa ativa: ${e.nome}` : `! Situação: ${e.situacao || "desconhecida"} (${e.nome})`);
  caixa.append(topo);
  const detalhes = [
    e.razao && e.razao !== e.nome ? `Razão social: ${e.razao}` : "",
    e.cidade ? `Cidade: ${e.cidade}` : "",
    e.abertura ? `Aberta em ${new Date(`${e.abertura}T12:00`).toLocaleDateString("pt-BR")}` : "",
    e.atividade ? `Atividade: ${e.atividade}` : "",
    e.porte ? `Porte: ${e.porte}` : "",
  ].filter(Boolean);
  for (const d of detalhes) caixa.append(el("p", "dica", d));
  if (!e.ativa) caixa.append(el("p", "erro", "Empresa que não está ativa não deveria estar contratando. Desconfie."));
}

function desenharATS(registro) {
  const ats = detectarATS(registro.link, registro.vaga);
  const nome = $("ats-nome");
  nome.textContent = ats.nome ? ats.nome : "Sistema não identificado";
  nome.classList.toggle("fraco", !ats.nome);
  $("ats-dicas-titulo").textContent = ats.nome ? `Dicas para a ${ats.nome === "LinkedIn" || ats.nome === "Gupy" ? "" : "plataforma "}${ats.nome}` : "Dicas para sistemas de recrutamento";
  $("ats-dicas").replaceChildren(...ats.dicas.map((d) => el("li", null, d)));
  const check = verificarCurriculoATS(textoDoCv(registro), registro.resultado);
  const anel = $("ats-anel");
  anel.style.setProperty("--p", check.nota);
  anel.style.setProperty("--cor", check.nota >= 80 ? "#2f7d57" : check.nota >= 60 ? "#d9822b" : "#b4452f");
  $("ats-nota").textContent = check.nota;
  const falhas = check.itens.filter((i) => !i.ok).length;
  $("ats-resumo").textContent = falhas === 0
    ? "Seu currículo está pronto para ser lido por sistemas de recrutamento."
    : `${falhas === 1 ? "1 ponto" : `${falhas} pontos`} para ajustar no currículo antes de se candidatar.${ats.nome ? "" : " Cole o link da vaga para o app identificar o sistema."}`;
  const ul = $("ats-itens");
  ul.replaceChildren();
  for (const i of [...check.itens.filter((x) => !x.ok), ...check.itens.filter((x) => x.ok)]) {
    const li = el("li", i.ok ? "ok" : "falta");
    li.append(el("span", `marcador ${i.ok ? "ok" : "falta"}`, i.ok ? "✓" : "!"));
    const corpo = el("div");
    corpo.append(el("strong", null, i.titulo), el("p", null, i.detalhe));
    li.append(corpo);
    ul.append(li);
  }
}

function desenharSemelhantes(registro) {
  const lista = vagasSemelhantes(registro, historico()).slice(0, 5);
  $("cartao-semelhantes").hidden = lista.length === 0;
  const ul = $("lista-semelhantes");
  ul.replaceChildren();
  for (const { registro: h, semelhanca } of lista) {
    const li = el("li");
    const b = el("button");
    const texto = el("div");
    const status = STATUS.find((x) => x.id === (h.status || "salva"));
    const linha2 = el("div", "data");
    linha2.append(el("span", `mini status-${status.id}`, status.nome), ` ${Math.round(semelhanca * 100)}% parecida`);
    texto.append(el("div", "titulo", h.titulo), linha2);
    b.append(texto, el("span", "nota", pct(notaDe(h.resultado))));
    b.addEventListener("click", () => abrirResultado(h));
    li.append(b);
    ul.append(li);
  }
}

function modeloAtual() {
  const m = ajustes().modelo_cv || "moderno";
  return MODELO_ANTIGO[m] || m;
}
function resumoPadrao(reg) {
  if (reg.textos?.resumoPdf != null) return { texto: reg.textos.resumoPdf, origem: null };
  const reaproveitado = resumoReaproveitado(reg, historico());
  if (reaproveitado) return { texto: reaproveitado.texto, origem: `Resumo reaproveitado da vaga "${reaproveitado.de}" (${Math.round(reaproveitado.semelhanca * 100)}% parecida).` };
  return { texto: reg.ia?.resumo || montarResumo(reg.resultado, comparador, reg.titulo) || "", origem: null };
}

async function candidatar(reg) {
  if (reg.link) window.open(reg.link, "_blank", "noopener");
  const botao = $("candidatar");
  botao.disabled = true; botao.textContent = "Preparando o currículo...";
  try {
    const cv = textoDoCv(reg);
    await gerarPdf(montarCurriculoAjustado({ texto: cv, resumo: resumoPadrao(reg).texto, resultado: reg.resultado, comparador }), reg.titulo, modeloAtual());
    marcarDoc(reg, "curriculo");
    if (reg.status === "salva") {
      reg.status = "candidatei";
      reg.statusData = hoje();
      if (!reg.retorno) { const d = new Date(); d.setDate(d.getDate() + 7); reg.retorno = d.toISOString().slice(0, 10); }
      salvarRegistro(reg);
    }
    desenharCandidatura(reg);
    atualizarContador();
    avisar(reg.link ? "Currículo baixado. Anexe na vaga que abriu." : "Currículo baixado. Cole o link da vaga para ela abrir junto da próxima vez.");
  } catch (erro) {
    console.error(erro);
    avisar(navigator.onLine ? "Não consegui gerar o PDF" : "Sem internet, o gerador de PDF só funciona se já foi usado antes");
  } finally {
    botao.disabled = false; botao.textContent = "Candidatar agora";
  }
}
$("candidatar").addEventListener("click", () => atual && candidatar(atual));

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
  desenharConfianca(registro);
  desenharATS(registro);
  desenharCandidatura(registro);
  desenharSemelhantes(registro);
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
  fecharFerramenta();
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
    registro.ia = await analisarComIA({ provedor: a.provedor, reserva: reservaIA(a), chave: a.chave, modelo: a.modelo, vaga: registro.vaga, curriculo: textoCv, reconhecidas });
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
$("ordem").addEventListener("change", () => { ordem = $("ordem").value; desenharHistorico(); });
$("atualizar-vagas").addEventListener("click", () => {
  const cvs = curriculos();
  if (!cvs.length) { avisar("Salve um currículo primeiro"); return; }
  const lista = historico().map((h) => {
    const cv = cvs.find((c) => c.id === h.cvId) || cvs[0];
    return { ...h, cvId: cv.id, cvNome: cv.nome, resultado: comparador.comparar(h.vaga, cv.texto), dados: extrairDados(h.vaga) };
  });
  guardar.gravar(K.historico, lista);
  desenharHistorico();
  avisar(`${lista.length} vagas comparadas de novo com seus currículos atuais`);
});
$("faixa-lembretes").addEventListener("click", () => { filtro = "verificar"; mostrar("historico"); });

function desenharHistorico() {
  const lista = historico();
  const contagem = Object.fromEntries(STATUS.map((s) => [s.id, lista.filter((h) => (h.status || "salva") === s.id).length]));
  const resumo = $("resumo-vagas");
  resumo.replaceChildren();
  for (const [rotulo, valor] of [["Comparadas", lista.length], ["Candidaturas", contagem.candidatei + contagem.entrevista + contagem.proposta + contagem.aprovada + contagem.recusada], ["Entrevistas", contagem.entrevista + contagem.proposta + contagem.aprovada]]) {
    const b = el("div", "numero");
    b.append(el("strong", null, String(valor)), el("span", null, rotulo));
    resumo.append(b);
  }

  const filtros = $("filtros");
  filtros.replaceChildren();
  const compativel = (h) => (notaDe(h.resultado) ?? 0) >= 70;
  const opcoes = [{ id: "todas", nome: "Todas" }, { id: "compativeis", nome: "Compatíveis" }, { id: "verificar", nome: "Verificar" }, ...STATUS];
  for (const f of opcoes) {
    const n = f.id === "todas" ? lista.length : f.id === "compativeis" ? lista.filter(compativel).length : f.id === "verificar" ? pendentes().length : contagem[f.id];
    if (f.id !== "todas" && !n) continue;
    const b = el("button", `chip ${filtro === f.id ? "ativo" : ""}`, `${f.nome} ${n}`);
    b.addEventListener("click", () => { filtro = f.id; desenharHistorico(); });
    filtros.append(b);
  }

  const ids = new Set(pendentes().map((h) => h.id));
  $("ordem").value = ordem;
  const visiveis = lista.filter((h) => filtro === "todas" || (filtro === "compativeis" ? compativel(h) : filtro === "verificar" ? ids.has(h.id) : (h.status || "salva") === filtro));
  if (ordem === "compativeis") visiveis.sort((a, b) => (notaDe(b.resultado) ?? -1) - (notaDe(a.resultado) ?? -1));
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
    texto.append(el("div", "titulo", h.titulo), linha2, selosDocs(h));
    b.append(texto, el("span", "nota", pct(notaDe(h.resultado))));
    b.addEventListener("click", () => abrirResultado(h));
    li.append(b);
    ul.append(li);
  }
  desenharQuadro(visiveis);
  atualizarContador();
  desenharMercado();
}

// ---------- vagas do dia ----------
let vagasDoDia = null;
let filtroDia = "todas";
let limiteDia = 10;
async function carregarVagasDoDia() {
  if (vagasDoDia) return vagasDoDia;
  try {
    const r = await fetch("vagas-do-dia.json", { cache: "no-cache" });
    vagasDoDia = r.ok ? await r.json() : { vagas: [] };
  } catch { vagasDoDia = { vagas: [] }; }
  return vagasDoDia;
}
async function desenharVagasDoDia() {
  const dados = await carregarVagasDoDia();
  const resumo = $("dia-resumo");
  const lista = $("dia-lista");
  lista.replaceChildren();
  $("dia-filtros").replaceChildren();
  $("dia-mais").hidden = true;
  if (!dados.vagas?.length && !dados.editais?.length) {
    $("dia-atualizado").textContent = "";
    resumo.textContent = "Ainda não há vagas buscadas. O robô do app busca vagas novas todo dia de manhã; elas aparecem aqui.";
    return;
  }
  $("dia-atualizado").textContent = `Atualizado ${new Date(dados.atualizado).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" })}`;
  const cvs = curriculos();
  if (!cvs.length) { resumo.textContent = `${dados.vagas.length} vagas novas. Salve seu currículo em Comparar para ver quais combinam com você.`; return; }
  const ocultas = ajustes().vagasOcultas || [];
  const todas = ranquearVagas(dados.vagas, cvs, comparador, { ocultas, jaComparadas: historico().map((h) => h.link) });
  const filtros = [["todas", "Todas"], ["compativeis", "70% ou mais"], ["remotas", "Remotas"], ["locais", "No Brasil"]];
  const editais = (dados.editais || []).filter((e) => !ocultas.includes(e.id));
  const passa = (v) => filtroDia === "todas" || (filtroDia === "compativeis" ? (v.nota ?? 0) >= 70 : filtroDia === "remotas" ? v.remoto : !v.remoto);
  for (const [id, nome] of filtros) {
    const n = todas.filter((v) => id === "todas" || (id === "compativeis" ? (v.nota ?? 0) >= 70 : id === "remotas" ? v.remoto : !v.remoto)).length;
    const b = el("button", `chip pequeno ${filtroDia === id ? "ativo" : ""}`, `${nome} ${n}`);
    b.addEventListener("click", () => { filtroDia = id; limiteDia = 10; desenharVagasDoDia(); });
    $("dia-filtros").append(b);
  }
  if (editais.length) {
    const b = el("button", `chip pequeno ${filtroDia === "editais" ? "ativo" : ""}`, `Editais e seleções ${editais.length}`);
    b.addEventListener("click", () => { filtroDia = "editais"; limiteDia = 10; desenharVagasDoDia(); });
    $("dia-filtros").append(b);
  }
  if (filtroDia === "editais") { desenharEditais(editais); return; }
  const visiveis = todas.filter(passa);
  const boas = todas.filter((v) => (v.nota ?? 0) >= 70).length;
  resumo.textContent = `${todas.length} vagas de ${dados.fontes?.join(" e ") || "sites de vagas"}, ${boas} com 70% ou mais de aderência. A porcentagem é uma estimativa pelo trecho da vaga: compare para ver a análise completa.`;
  for (const v of visiveis.slice(0, limiteDia)) {
    const li = el("li", "vaga-dia");
    const topo = el("div", "vaga-topo");
    const texto = el("div");
    texto.append(el("div", "titulo", v.titulo));
    const info = el("div", "data", [v.empresa, v.local, v.publicada ? dataCurta(v.publicada) : ""].filter(Boolean).join(" · "));
    texto.append(info);
    if (v.ia?.resumo) texto.append(el("p", "resumo-dia", v.ia.resumo));
    const etiquetasDia = [v.ia?.tipo && v.ia.tipo !== "Emprego" ? v.ia.tipo : "", v.ia?.escolaridade || "", v.ia?.modalidade || ""].filter(Boolean);
    if (etiquetasDia.length) { const c = el("div", "etiquetas"); for (const t of etiquetasDia) c.append(el("span", "etiqueta", t)); texto.append(c); }
    if (sinaisDeGolpe(`${v.titulo}\n${v.descricao || ""}`).some((x) => x.nivel === "alto")) texto.append(el("div", "falta-dia", "⚠ Sinais de golpe: confira antes de se candidatar"));
    if (v.faltando.length) texto.append(el("div", "falta-dia", `Falta: ${v.faltando.slice(0, 3).join(", ")}`));
    if (v.comparada) texto.append(el("span", "mini status-candidatei", "Já comparada"));
    topo.append(texto, el("span", "nota", pct(v.nota)));
    const acoes = el("div", "acoes-dia");
    const ver = el("a", "botao-secundario pequeno", "Ver vaga");
    ver.href = v.link; ver.target = "_blank"; ver.rel = "noopener";
    const comparar = el("button", "botao-principal pequeno", "Comparar");
    comparar.addEventListener("click", () => {
      const cv = curriculos().find((c) => c.id === v.cvId) || curriculos()[0];
      const textoVaga = [v.titulo, [v.empresa, v.local].filter(Boolean).join(" · "), v.contrato, "", v.descricao, v.ia?.requisitos?.length ? `\nRequisitos: ${v.ia.requisitos.join(", ")}` : ""].filter((x) => x !== undefined).join("\n");
      const reg = novoRegistro(textoVaga, cv, v.link);
      salvarRegistro(reg);
      abrirResultado(reg);
    });
    const nao = el("button", "link", "Não combina");
    nao.addEventListener("click", () => { salvarAjustes({ vagasOcultas: [...(ajustes().vagasOcultas || []), v.id].slice(-500) }); desenharVagasDoDia(); });
    acoes.append(ver, comparar, nao);
    li.append(topo, acoes, el("p", "fonte-dia", `Fonte: ${v.fonte}`));
    lista.append(li);
  }
  const mais = $("dia-mais");
  mais.hidden = visiveis.length <= limiteDia;
  mais.textContent = `Mostrar mais (${visiveis.length - limiteDia})`;
}
function desenharEditais(editais) {
  const lista = $("dia-lista");
  $("dia-resumo").textContent = `${editais.length} notícias recentes de concursos, seletivos, mestrado, especialização e bolsas. Abra para ler o edital e conferir prazos e requisitos.`;
  const salvos = new Set(historico().map((h) => h.link));
  for (const e of editais.slice(0, limiteDia)) {
    const li = el("li", "vaga-dia");
    const topo = el("div", "vaga-topo");
    const texto = el("div");
    texto.append(el("span", "mini status-proposta", e.tipo), el("div", "titulo", e.titulo), el("div", "data", [e.fonte, e.publicada ? dataCurta(e.publicada) : ""].filter(Boolean).join(" · ")));
    if (e.trecho) texto.append(el("div", "trecho-diario", `"${e.trecho}"`));
    topo.append(texto);
    const acoes = el("div", "acoes-dia");
    const abrir = el("a", "botao-secundario pequeno", "Abrir");
    abrir.href = e.link; abrir.target = "_blank"; abrir.rel = "noopener";
    const salvar = el("button", "botao-principal pequeno", salvos.has(e.link) ? "Salvo no quadro" : "Salvar no quadro");
    salvar.disabled = salvos.has(e.link);
    salvar.addEventListener("click", () => {
      const cv = curriculos()[0];
      if (!cv) { avisar("Salve um currículo primeiro"); return; }
      const reg = novoRegistro(`${e.titulo}\n${e.tipo}\nFonte: ${e.fonte}`, cv, e.link);
      salvarRegistro(reg);
      avisar("Salvo no quadro. Cole o texto do edital em Comparar para ver os requisitos.");
      desenharVagasDoDia();
    });
    const nao = el("button", "link", "Não interessa");
    nao.addEventListener("click", () => { salvarAjustes({ vagasOcultas: [...(ajustes().vagasOcultas || []), e.id].slice(-500) }); desenharVagasDoDia(); });
    acoes.append(abrir, salvar, nao);
    li.append(topo, acoes);
    lista.append(li);
  }
  const mais = $("dia-mais");
  mais.hidden = editais.length <= limiteDia;
  mais.textContent = `Mostrar mais (${editais.length - limiteDia})`;
}
$("dia-mais").addEventListener("click", () => { limiteDia += 10; desenharVagasDoDia(); });

// ---------- quadro de candidaturas ----------
let vista = "lista";
function desenharQuadro(visiveis) {
  $("historico").hidden = vista !== "lista";
  const quadro = $("quadro");
  quadro.hidden = vista !== "quadro";
  document.querySelectorAll("[data-vista]").forEach((b) => b.classList.toggle("ativo", b.dataset.vista === vista));
  if (vista !== "quadro") return;
  quadro.replaceChildren();
  STATUS.forEach((s, i) => {
    const coluna = el("section", `coluna status-${s.id}`);
    const doStatus = visiveis.filter((h) => (h.status || "salva") === s.id);
    const topo = el("header");
    topo.append(el("strong", null, s.nome), el("span", "contagem", String(doStatus.length)));
    coluna.append(topo);
    if (!doStatus.length) coluna.append(el("p", "vazio", "Nenhuma vaga"));
    for (const h of doStatus) {
      const cartao = el("article", "cartao-vaga");
      const abrir = el("button", "abrir");
      abrir.append(el("span", "titulo", h.titulo), el("span", "nota", pct(notaDe(h.resultado))));
      abrir.addEventListener("click", () => abrirResultado(h));
      const mover = el("div", "mover");
      const passo = (delta, rotulo) => {
        const destino = STATUS[i + delta];
        const b = el("button", "seta", rotulo);
        b.disabled = !destino;
        b.setAttribute("aria-label", destino ? `Mover para ${destino.nome}` : "");
        b.addEventListener("click", () => {
          h.status = destino.id; h.statusData = hoje();
          salvarRegistro(h); desenharHistorico();
        });
        return b;
      };
      mover.append(passo(-1, "‹"), selosDocs(h), passo(1, "›"));
      cartao.append(abrir, mover);
      coluna.append(cartao);
    }
    quadro.append(coluna);
  });
}
document.querySelectorAll("[data-vista]").forEach((b) => b.addEventListener("click", () => { vista = b.dataset.vista; desenharHistorico(); }));

// ---------- buscar vagas ----------
function buscaSalva() { return { termo: "", onde: "remoto", uf: "MA", cidade: "", contrato: "", escolaridade: "", ...(ajustes().busca || {}) }; }
function desenharBusca() {
  const b = buscaSalva();
  $("busca-termo").value = b.termo;
  $("busca-onde").value = b.onde;
  const uf = $("busca-uf");
  if (!uf.options.length) for (const [sigla, nome] of Object.entries(UFS)) uf.append(new Option(nome, sigla));
  uf.value = b.uf;
  $("busca-cidade").value = b.cidade;
  carregarCidades(b.uf);
  $("busca-lugar").hidden = b.onde !== "local";
  const contratos = $("busca-contrato");
  contratos.replaceChildren();
  const esc = $("busca-escolaridade");
  if (!esc.options.length) for (const [v, n] of Object.entries(ESCOLARIDADES_BUSCA)) esc.append(new Option(n, v));
  esc.value = b.escolaridade;
  for (const c of ["", ...TIPOS_OPORTUNIDADE]) {
    const chip = el("button", `chip pequeno ${b.contrato === c ? "ativo" : ""}`, c || "Qualquer");
    chip.setAttribute("role", "radio");
    chip.setAttribute("aria-checked", String(b.contrato === c));
    chip.addEventListener("click", () => { salvarAjustes({ busca: { ...buscaSalva(), contrato: c } }); desenharBusca(); });
    contratos.append(chip);
  }
  const sugestoes = new Set();
  for (const cv of curriculos()) {
    const sub = (cv.texto.split(/\r?\n/).find((l) => l.trim()) || "").split(/\s[|·•–-]\s/)[1];
    if (sub && sub.length <= 40) sugestoes.add(sub.trim());
  }
  for (const h of historico().slice(0, 6)) if (h.titulo.length <= 40) sugestoes.add(h.titulo);
  if (!sugestoes.size) ["analista de dados", "dados", "desenvolvedor python", "suporte técnico"].forEach((t) => sugestoes.add(t));
  const caixa = $("busca-sugestoes");
  caixa.replaceChildren();
  for (const t of [...sugestoes].slice(0, 6)) {
    const c = el("button", "chip pequeno", t);
    c.addEventListener("click", () => { $("busca-termo").value = t; salvarBusca(); });
    caixa.append(c);
  }
  desenharSites();
}
/** Cidades do estado pela API de localidades do IBGE (gratuita), guardadas no aparelho. */
async function carregarCidades(uf) {
  const lista = $("cidades-lista");
  if (lista.dataset.uf === uf) return;
  lista.dataset.uf = uf;
  const chave = `vxc.cidades.${uf}`;
  let nomes = guardar.ler(chave, null);
  if (!nomes) {
    try {
      const r = await fetch(`https://servicodados.ibge.gov.br/api/v1/localidades/estados/${uf}/municipios?orderBy=nome`);
      nomes = (await r.json()).map((m) => m.nome);
      guardar.gravar(chave, nomes);
    } catch { nomes = []; }
  }
  if (lista.dataset.uf !== uf) return;
  lista.replaceChildren(...nomes.map((n) => { const o = document.createElement("option"); o.value = n; return o; }));
  $("busca-cidade").placeholder = nomes.length ? `Cidade (${nomes.length} em ${UFS[uf]})` : "Cidade (opcional)";
}
function salvarBusca() {
  salvarAjustes({ busca: { ...buscaSalva(), termo: $("busca-termo").value, onde: $("busca-onde").value, uf: $("busca-uf").value, cidade: $("busca-cidade").value, escolaridade: $("busca-escolaridade").value } });
  $("busca-lugar").hidden = $("busca-onde").value !== "local";
  carregarCidades($("busca-uf").value);
  desenharSites();
}
function desenharSites() {
  const b = buscaSalva();
  const caixa = $("busca-sites");
  caixa.replaceChildren();
  if (!b.termo.trim()) { caixa.append(el("p", "vazio", "Digite o que procurar ou toque numa sugestão.")); return; }
  for (const l of linksBusca(b.termo, b)) {
    const a = el("a", "site", `Abrir no ${l.site}`);
    a.href = l.url; a.target = "_blank"; a.rel = "noopener";
    caixa.append(a);
  }
}
["busca-termo", "busca-cidade"].forEach((id) => $(id).addEventListener("input", salvarBusca));
["busca-onde", "busca-uf", "busca-escolaridade"].forEach((id) => $(id).addEventListener("change", salvarBusca));

// ---------- o que o mercado pede ----------
function desenharMercado() {
  const m = agregarMercado(historico());
  $("cartao-mercado").hidden = m.total < 2;
  if (m.total < 2) return;
  $("mercado-resumo").textContent = `${m.total} vagas comparadas${m.media !== null ? ` · aderência média de ${m.media}% nos requisitos obrigatórios` : ""}.`;
  const lista = $("mercado-lista");
  lista.replaceChildren();
  for (const i of m.itens.slice(0, 10)) {
    const linha = el("div", "linha-mercado");
    const estado = i.atendido === i.vagas ? "tem" : i.atendido === 0 ? "falta" : "parcial";
    const barra = el("span", "barra");
    const cheia = el("span", estado);
    cheia.style.width = `${i.pctVagas}%`;
    barra.append(cheia);
    linha.append(el("span", "m-nome", i.nome), barra, el("span", "m-num", `${i.vagas} de ${m.total}`));
    linha.title = `${i.nome}: pedida em ${i.vagas} vagas (${i.obrigatorio} como obrigatória); aparece no seu currículo em ${i.atendido}`;
    lista.append(linha);
  }
  const ol = $("mercado-prioridades");
  ol.replaceChildren();
  if (!m.prioridades.length) { ol.append(el("p", "vazio", "Seu currículo cobre tudo o que essas vagas pediram.")); return; }
  for (const p of m.prioridades.slice(0, 5)) {
    const li = el("li");
    const h = el("h3", null, p.nome);
    h.append(el("span", `selo ${p.obrigatorio ? "obr" : "des"}`, `falta em ${p.faltaEm} de ${m.total} vagas`));
    const info = comparador.porNome.get(p.nome);
    const estudo = el("p");
    estudo.append(el("span", "rotulo", "Para aprender"), info?.estudo || "");
    li.append(h, estudo);
    ol.append(li);
  }
}

// ---------- candidatar-se: PDF, mensagem, carta, entrevista ----------
let ferramentaAberta = null;
function textoDoCv(registro) {
  return curriculos().find((c) => c.id === registro.cvId)?.texto || $("curriculo").value;
}
function fecharFerramenta() {
  ferramentaAberta = null;
  $("painel-ferramenta").hidden = true;
  document.querySelectorAll(".ferramenta").forEach((b) => b.classList.remove("ativo"));
}
document.querySelectorAll(".ferramenta").forEach((b) => b.addEventListener("click", () => {
  if (ferramentaAberta === b.dataset.ferramenta) { fecharFerramenta(); return; }
  abrirFerramenta(b.dataset.ferramenta);
}));
const temIA = () => { const a = ajustes(); return a.iaAtiva && a.chave; };
function marcarDoc(registro, tipo) {
  registro.docs = { ...(registro.docs || {}), [tipo]: hoje() };
  salvarRegistro(registro);
}
function selosDocs(h) {
  const caixa = el("span", "docs");
  for (const [tipo, nome] of [["curriculo", "Currículo"], ["carta", "Carta"], ["mensagem", "Mensagem"]]) {
    if (tipo === "mensagem" && !h.docs?.mensagem) continue;
    caixa.append(el("span", `doc ${h.docs?.[tipo] ? "pronto" : ""}`, `${h.docs?.[tipo] ? "✓" : "○"} ${nome}`));
  }
  return caixa;
}
function guardarTexto(registro, chave, valor) {
  registro.textos = { ...(registro.textos || {}), [chave]: valor };
  salvarRegistro(registro);
}

function abrirFerramenta(tipo) {
  if (!atual) return;
  ferramentaAberta = tipo;
  document.querySelectorAll(".ferramenta").forEach((b) => b.classList.toggle("ativo", b.dataset.ferramenta === tipo));
  const painel = $("painel-ferramenta");
  painel.hidden = false;
  painel.replaceChildren();
  const reg = atual;
  const cv = textoDoCv(reg);
  const nome = nomeDoCurriculo(cv);
  const base = { titulo: reg.titulo, nome, resultado: reg.resultado, comparador };
  const botoes = el("div", "acoes-painel");
  const botao = (texto, classe, acao) => { const b = el("button", classe, texto); b.addEventListener("click", acao); botoes.append(b); return b; };

  if (tipo === "pdf") {
    const padrao = resumoPadrao(reg);
    const escolha = el("div", "galeria");
    for (const m of MODELOS) {
      const c = el("button", `cartao-modelo ${modeloAtual() === m.id ? "ativo" : ""}`);
      const img = el("img"); img.src = `modelos/${m.id}.png`; img.alt = `Modelo ${m.nome}`; img.loading = "lazy";
      c.append(img, el("span", null, m.nome));
      c.addEventListener("click", () => { salvarAjustes({ modelo_cv: m.id }); abrirFerramenta("pdf"); });
      escolha.append(c);
    }
    painel.append(el("p", "rotulo-campo", "Modelo (fica salvo para os próximos)"), escolha);
    const caixaPrevia = el("div", "previa");
    const atualizarPrevia = () => previa(caixaPrevia, montarCurriculoAjustado({ texto: cv, resumo: reg.textos?.resumoPdf ?? padrao.texto, resultado: reg.resultado, comparador }), modeloAtual());
    const estilo = el("details", "estilo-painel");
    estilo.append(el("summary", null, "Cor, fonte, espaçamento e foto"));
    const caixaEstilo = el("div");
    desenharEstilo(caixaEstilo, atualizarPrevia);
    estilo.append(caixaEstilo);
    painel.append(estilo);
    const campo = el("label", "campo", "Resumo profissional que vai no topo do PDF");
    const area = el("textarea");
    area.rows = 5;
    area.value = padrao.texto;
    area.addEventListener("change", () => guardarTexto(reg, "resumoPdf", area.value));
    campo.append(area);
    if (padrao.origem) campo.append(el("span", "origem", padrao.origem));
    const estrutura = montarCurriculoAjustado({ texto: cv, resumo: "", resultado: reg.resultado, comparador });
    area.addEventListener("change", atualizarPrevia);
    painel.append(campo, el("p", "dica", "As competências pedidas pela vaga que você tem vêm primeiro. Experiência, formação e projetos ficam como estão no seu currículo."));
    painel.append(caixaPrevia);
    atualizarPrevia();
    if (estrutura.semTitulos) painel.append(el("p", "aviso", "Não encontrei títulos de seção no seu currículo (como Experiência ou Formação). O PDF vai ter o texto na ordem original."));
    botao("Gerar PDF", "botao-principal pequeno", async (e) => {
      e.target.disabled = true; e.target.textContent = "Gerando...";
      try { await gerarPdf(montarCurriculoAjustado({ texto: cv, resumo: area.value, resultado: reg.resultado, comparador }), reg.titulo, modeloAtual()); marcarDoc(reg, "curriculo"); avisar("PDF pronto"); }
      catch (erro) { console.error(erro); avisar(navigator.onLine ? "Não consegui gerar o PDF" : "Sem internet, o gerador de PDF só funciona se já foi usado antes"); }
      finally { e.target.disabled = false; e.target.textContent = "Gerar PDF"; }
    });
    painel.append(botoes);
    return;
  }

  if (tipo === "mensagem" || tipo === "carta") {
    const modelo = () => (tipo === "mensagem" ? montarMensagem(base) : montarCarta({ ...base, resumo: montarResumo(reg.resultado, comparador, reg.titulo) }));
    const area = el("textarea", "texto-longo");
    area.rows = tipo === "mensagem" ? 8 : 14;
    area.value = reg.textos?.[tipo] ?? modelo();
    area.addEventListener("change", () => guardarTexto(reg, tipo, area.value));
    painel.append(area);
    botao("Copiar", "botao-principal pequeno", () => { copiar(area.value, "Texto copiado"); marcarDoc(reg, tipo); });
    if (temIA()) {
      botao("Escrever com IA", "botao-secundario pequeno", async (e) => {
        const a = ajustes();
        e.target.disabled = true; e.target.textContent = "Escrevendo...";
        try { area.value = await escreverComIA({ tipo, provedor: a.provedor, reserva: reservaIA(a), chave: a.chave, modelo: a.modelo, vaga: reg.vaga, curriculo: cv }); guardarTexto(reg, tipo, area.value); avisar("Confira o texto antes de enviar"); }
        catch (erro) { avisar(erro instanceof TypeError ? "Sem conexão com a IA" : erro.message); }
        finally { e.target.disabled = false; e.target.textContent = "Escrever com IA"; }
      });
    }
    botao("Voltar ao modelo", "link", () => { area.value = modelo(); guardarTexto(reg, tipo, area.value); });
    painel.append(botoes);
    if (tipo === "mensagem") painel.append(el("p", "dica", "Envie você mesma, pelo LinkedIn ou pelo e-mail do recrutador."));
    return;
  }

  // entrevista
  const perguntas = reg.perguntasIA || perguntasEntrevista(base);
  const respostas = reg.respostas || {};
  painel.append(el("p", "dica", reg.perguntasIA ? "Perguntas criadas pela IA para esta vaga." : "Perguntas prováveis, a partir dos requisitos da vaga. Escreva sua resposta e treine em voz alta."));
  for (const q of perguntas) {
    const bloco = el("details", "pergunta");
    const resumo = el("summary", null, q.pergunta);
    if (respostas[q.pergunta]) resumo.append(el("span", "selo bom", "respondida"));
    bloco.append(resumo);
    if (q.dica) bloco.append(el("p", "dica", q.dica));
    const area = el("textarea");
    area.rows = 4;
    area.placeholder = "Sua resposta, em primeira pessoa: eu fiz, eu desenvolvi...";
    area.value = respostas[q.pergunta] || "";
    area.addEventListener("change", () => { reg.respostas = { ...(reg.respostas || {}), [q.pergunta]: area.value }; salvarRegistro(reg); });
    bloco.append(area);
    painel.append(bloco);
  }
  if (temIA()) {
    botao(reg.perguntasIA ? "Gerar outras com IA" : "Perguntas específicas com IA", "botao-secundario pequeno", async (e) => {
      const a = ajustes();
      e.target.disabled = true; e.target.textContent = "Criando perguntas...";
      try { reg.perguntasIA = await perguntasComIA({ provedor: a.provedor, reserva: reservaIA(a), chave: a.chave, modelo: a.modelo, vaga: reg.vaga, curriculo: cv }); salvarRegistro(reg); abrirFerramenta("entrevista"); }
      catch (erro) { avisar(erro instanceof TypeError ? "Sem conexão com a IA" : erro.message); e.target.disabled = false; e.target.textContent = "Perguntas específicas com IA"; }
    });
  }
  if (reg.perguntasIA) botao("Usar perguntas do app", "link", () => { reg.perguntasIA = null; salvarRegistro(reg); abrirFerramenta("entrevista"); });
  if (botoes.children.length) painel.append(botoes);
}

async function carregarJsPDF() {
  if (!window.jspdf) {
    await new Promise((ok, erro) => {
      const script = document.createElement("script");
      script.src = JSPDF; script.onload = ok; script.onerror = erro;
      document.head.append(script);
    });
  }
  return window.jspdf.jsPDF;
}

const fontesCarregadas = {};
async function lerFonte(arquivo) {
  if (!fontesCarregadas[arquivo]) {
    const bytes = new Uint8Array(await (await fetch(`fontes/${arquivo}`)).arrayBuffer());
    let binario = "";
    for (let k = 0; k < bytes.length; k += 0x8000) binario += String.fromCharCode(...bytes.subarray(k, k + 0x8000));
    fontesCarregadas[arquivo] = btoa(binario);
  }
  return fontesCarregadas[arquivo];
}

function estiloAtual() { return { ...ESTILO_PADRAO, ...(ajustes().estilo || {}) }; }
function salvarEstilo(mudancas) { salvarAjustes({ estilo: { ...estiloAtual(), ...mudancas } }); }

/** Recorta a foto em quadrado, deixa redonda e reduz para 400 px. */
async function prepararFoto(arquivo) {
  const imagem = await createImageBitmap(arquivo);
  const lado = Math.min(imagem.width, imagem.height);
  const tela = document.createElement("canvas");
  tela.width = tela.height = 400;
  const ctx = tela.getContext("2d");
  ctx.beginPath(); ctx.arc(200, 200, 200, 0, Math.PI * 2); ctx.clip();
  ctx.drawImage(imagem, (imagem.width - lado) / 2, (imagem.height - lado) / 2, lado, lado, 0, 0, 400, 400);
  return tela.toDataURL("image/png");
}

/** Controles de estilo do currículo. aoMudar é chamado depois de cada mudança salva. */
function desenharEstilo(caixa, aoMudar) {
  const e = estiloAtual();
  caixa.replaceChildren();
  const mudar = (m) => { salvarEstilo(m); aoMudar?.(); };

  caixa.append(el("p", "rotulo-campo", "Cor de destaque"));
  const cores = el("div", "cores");
  for (const c of CORES) {
    const b = el("button", `cor ${e.cor.toLowerCase() === c.hex ? "ativo" : ""}`);
    b.style.background = c.hex; b.title = c.nome; b.setAttribute("aria-label", c.nome);
    b.addEventListener("click", () => { mudar({ cor: c.hex }); desenharEstilo(caixa, aoMudar); });
    cores.append(b);
  }
  const livre = el("label", `cor livre ${CORES.some((c) => c.hex === e.cor.toLowerCase()) ? "" : "ativo"}`);
  livre.title = "Escolher outra cor";
  const seletor = el("input"); seletor.type = "color"; seletor.value = e.cor;
  seletor.addEventListener("change", () => { mudar({ cor: seletor.value }); desenharEstilo(caixa, aoMudar); });
  livre.append(seletor, el("span", null, "+"));
  cores.append(livre);
  caixa.append(cores);

  const linha = (rotulo, controle) => { const l = el("label", "campo", rotulo); l.append(controle); caixa.append(l); };
  const escolha = (valor, opcoes, chave) => {
    const s = el("select");
    for (const [v, n] of opcoes) s.append(new Option(n, v));
    s.value = valor;
    s.addEventListener("change", () => mudar({ [chave]: s.value }));
    return s;
  };
  linha("Fonte", escolha(e.fonte, [["lato", "Lato (moderna)"], ["misto", "Títulos serifados e texto em Lato"], ["crimson", "Crimson Text (clássica)"]], "fonte"));
  const deslizar = (rotulo, chave, min, max) => {
    const l = el("label", "campo deslizante");
    const topo = el("span", "rotulo-linha");
    const valor = el("span", "valor", `${Math.round(e[chave] * 100)}%`);
    topo.append(rotulo, valor);
    const r = el("input"); r.type = "range"; r.min = min; r.max = max; r.step = 0.05; r.value = e[chave];
    r.addEventListener("input", () => { valor.textContent = `${Math.round(r.value * 100)}%`; });
    r.addEventListener("change", () => mudar({ [chave]: Number(r.value) }));
    l.append(topo, r);
    caixa.append(l);
  };
  deslizar("Tamanho do texto", "tamanho", 0.85, 1.15);
  deslizar("Espaço entre seções", "espSecoes", 0.5, 1.6);
  deslizar("Espaço entre linhas", "espLinhas", 0.85, 1.3);
  deslizar("Margem da página", "margem", 0.7, 1.4);

  caixa.append(el("p", "rotulo-campo", "Alinhamento"));
  const alin = el("div", "seletor");
  for (const [v, n] of [[false, "À esquerda"], [true, "Justificado"]]) {
    const b = el("button", `chip pequeno ${e.justificado === v ? "ativo" : ""}`, n);
    b.addEventListener("click", () => { mudar({ justificado: v }); desenharEstilo(caixa, aoMudar); });
    alin.append(b);
  }
  caixa.append(alin);
  linha("Títulos das seções", escolha(e.idioma, [["pt", "Em português"], ["en", "Em inglês (o texto continua como está)"]], "idioma"));

  caixa.append(el("p", "rotulo-campo", "Foto (opcional)"));
  const fotoLinha = el("div", "foto-linha");
  if (e.foto) { const img = el("img", "foto-mini"); img.src = e.foto; img.alt = "Sua foto"; fotoLinha.append(img); }
  const enviar = el("label", "botao-arquivo", e.foto ? "Trocar foto" : "Enviar foto");
  const arquivo = el("input"); arquivo.type = "file"; arquivo.accept = "image/*";
  arquivo.addEventListener("change", async () => {
    const f = arquivo.files[0];
    if (!f) return;
    try { mudar({ foto: await prepararFoto(f) }); desenharEstilo(caixa, aoMudar); avisar("Foto salva neste aparelho"); }
    catch { avisar("Não consegui abrir essa imagem"); }
  });
  enviar.append(arquivo);
  fotoLinha.append(enviar);
  if (e.foto) {
    const tirar = el("button", "link perigo", "Remover");
    tirar.addEventListener("click", () => { mudar({ foto: null }); desenharEstilo(caixa, aoMudar); });
    fotoLinha.append(tirar);
  }
  caixa.append(fotoLinha);
  if (e.foto) deslizar("Tamanho da foto", "tamanhoFoto", 0.7, 1.3);
  caixa.append(el("p", "dica", "No Brasil a foto é opcional. O modelo ATS simples nunca usa foto, e muitos sistemas ignoram imagens."));

  const redefinir = el("button", "link", "Voltar ao estilo padrão");
  redefinir.addEventListener("click", () => { salvarAjustes({ estilo: { ...ESTILO_PADRAO, foto: estiloAtual().foto } }); desenharEstilo(caixa, aoMudar); aoMudar?.(); });
  caixa.append(redefinir);
}

/** Desenha a primeira página do PDF numa imagem, para ver antes de baixar. */
async function previa(alvo, cv, modelo) {
  alvo.replaceChildren(el("p", "carregando", "Montando a prévia..."));
  try {
    const JsPDF = await carregarJsPDF();
    const doc = await montarPdf(JsPDF, cv, modelo, lerFonte, estiloAtual());
    const pdfjs = await import(`${PDFJS}/pdf.min.mjs`);
    pdfjs.GlobalWorkerOptions.workerSrc = `${PDFJS}/pdf.worker.min.mjs`;
    const pdf = await pdfjs.getDocument({ data: doc.output("arraybuffer") }).promise;
    const pagina = await pdf.getPage(1);
    const largura = Math.min(alvo.clientWidth || 340, 520);
    const vp = pagina.getViewport({ scale: 1 });
    const escala = (largura / vp.width) * (window.devicePixelRatio || 1);
    const viewport = pagina.getViewport({ scale: escala });
    const tela = document.createElement("canvas");
    tela.width = viewport.width; tela.height = viewport.height;
    tela.style.width = `${largura}px`;
    await pagina.render({ canvasContext: tela.getContext("2d"), viewport }).promise;
    const rodape = el("p", "dica", pdf.numPages > 1 ? `Página 1 de ${pdf.numPages}.` : "1 página.");
    alvo.replaceChildren(tela, rodape);
  } catch (erro) {
    console.error(erro);
    alvo.replaceChildren(el("p", "erro", navigator.onLine ? "Não consegui montar a prévia." : "Sem internet, a prévia só funciona se já foi usada antes."));
  }
}

/** Currículo em PDF no modelo escolhido (ver pdf.js). */
async function gerarPdf(cv, tituloVaga, modelo = "moderno") {
  const JsPDF = await carregarJsPDF();
  const doc = await montarPdf(JsPDF, cv, modelo, lerFonte, estiloAtual());
  const limpar = (t) => t.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40);
  doc.save(`Curriculo_${limpar(cv.nome)}_${limpar(tituloVaga)}.pdf`);
}

// ---------- ajustes ----------
function desenharAjustes() {
  const a = ajustes();
  $("referencia").value = a.referencia ?? "";
  $("ia-ativa").checked = a.iaAtiva;
  $("ia-provedor").value = a.provedor;
  $("ia-chave").value = a.chave ? "••••••••••••" : "";
  $("ia-modelo").value = a.modelo;
  desenharProvedor(a.provedor);

  const modelos = $("modelos");
  modelos.replaceChildren();
  for (const m of MODELOS) {
    const b = el("button", `modelo ${modeloAtual() === m.id ? "ativo" : ""}`);
    const mini = el("img", "miniatura-img"); mini.src = `modelos/${m.id}.png`; mini.alt = `Modelo ${m.nome}`; mini.loading = "lazy";
    const txt = el("span", "modelo-texto");
    txt.append(el("strong", null, m.nome), el("span", null, m.descricao), el("span", `leitura leitura-${m.ats === "bom" ? "bom" : "otimo"}`, `Leitura por ATS: ${m.ats}`));
    b.append(mini, txt);
    b.addEventListener("click", () => { salvarAjustes({ modelo_cv: m.id }); desenharAjustes(); avisar(`Modelo ${m.nome} salvo`); });
    modelos.append(b);
  }
  desenharEstilo($("estilo-ajustes"));
  let bytes = 0;
  try { for (const k of Object.values(K)) bytes += (localStorage.getItem(k) || "").length * 2; } catch { /* ignore */ }
  $("espaco").textContent = `Espaço usado: ${(bytes / 1024 / 1024).toFixed(2).replace(".", ",")} MB, com ${historico().length} vagas salvas. Não há limite de vagas no app; o navegador costuma liberar cerca de 5 MB, o que dá para milhares de vagas.`;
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
const PROVEDORES = {
  gemini: { site: "aistudio.google.com/apikey", url: "https://aistudio.google.com/apikey", empresa: "o Google", extra: ". Ela fica guardada só neste aparelho.", aviso: "No plano gratuito, o Google pode usar o conteúdo para melhorar os produtos dele." },
  groq: { site: "console.groq.com/keys", url: "https://console.groq.com/keys", empresa: "a Groq", extra: ". Plano gratuito, sem cartão, com limite de pedidos por dia. A chave fica guardada só neste aparelho.", aviso: "O plano gratuito tem limite de pedidos por minuto e por dia; passando dele, o app tenta a outra IA salva." },
  claude: { site: "console.anthropic.com", url: "https://console.anthropic.com/settings/keys", empresa: "a Anthropic", extra: ". A API do Claude é paga por uso: é preciso colocar créditos na conta. A chave fica guardada só neste aparelho.", aviso: "Cada análise gasta um pouco dos créditos da sua conta." },
};
function desenharProvedor(p) {
  const info = PROVEDORES[p] || PROVEDORES.gemini;
  const link = el("a", null, info.site);
  link.href = info.url; link.target = "_blank"; link.rel = "noopener";
  $("ia-onde-criar").replaceChildren("Crie a chave em ", link, info.extra);
  const a = ajustes();
  const salvas = Object.keys(a.chaves).filter((k) => a.chaves[k]).map((k) => ({ gemini: "Gemini", groq: "Groq", claude: "Claude" }[k]));
  $("ia-aviso").textContent = `Com a IA ligada, o texto da vaga e do currículo vai para ${info.empresa}. Antes do envio, o app tira e-mail, telefone, CPF e links. ${info.aviso}${salvas.length > 1 ? ` Chaves salvas: ${salvas.join(", ")}. Se uma falhar, o app usa a outra.` : ""}`;
}
$("ia-provedor").addEventListener("change", () => {
  salvarAjustes({ provedor: $("ia-provedor").value });
  const a = ajustes();
  if (!a.chave) salvarAjustes({ iaAtiva: false });
  desenharAjustes();
});
$("ia-chave").addEventListener("change", () => {
  const chave = $("ia-chave").value.trim();
  if (!chave || chave.startsWith("•")) return;
  const a = ajustes();
  salvarAjustes({ chaves: { ...a.chaves, [a.provedor]: chave }, iaAtiva: true });
  $("ia-chave").value = "••••••••••••";
  $("ia-ativa").checked = true;
  atualizarPrivacidade();
  avisar("Chave salva neste aparelho");
});
$("ia-chave").addEventListener("blur", () => { if (!$("ia-chave").value && ajustes().chave) $("ia-chave").value = "••••••••••••"; });
$("ia-modelo").addEventListener("change", () => {
  const a = ajustes();
  salvarAjustes({ modelos: { ...a.modelos, [a.provedor]: $("ia-modelo").value.trim() || MODELOS_PADRAO[a.provedor] } });
});
$("apagar-chave").addEventListener("click", () => {
  const a = ajustes();
  const { [a.provedor]: _, ...outras } = a.chaves;
  salvarAjustes({ chaves: outras, chave: "", iaAtiva: false });
  desenharAjustes();
  avisar("Chave apagada");
});

function atualizarPrivacidade() {
  const a = ajustes();
  $("privacidade").textContent = a.iaAtiva && a.chave
    ? `IA ligada: a vaga e o currículo, sem contatos, vão para ${{ claude: "a Anthropic (Claude)", groq: "a Groq", gemini: "o Google Gemini" }[a.provedor] || "o Google Gemini"}. Desligue em Ajustes.`
    : "A comparação é feita no seu aparelho. Nenhum texto é enviado para a internet.";
}

$("exportar").addEventListener("click", () => {
  const { chave, chaves, modelo, ...semChave } = ajustes();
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
    const { chave: _c, chaves: _cs, ...restaurar } = dados.ajustes || {};
    salvarAjustes(restaurar);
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
  desenharBusca();
  desenharLembretes();
  atualizarPrivacidade();
})();
