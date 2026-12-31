import { K, STATUS, $, guardar, ajustes, reservaIA, salvarAjustes, curriculos, historico, salvarRegistro, avisar, el, pct, real, hoje, dataCurta, notaDe, copiar, cvSelecionado, temIA } from "./base.js";
import { desenharTendencia, desenharTermos, iniciarPerfil } from "./perfil.js";
import { abrirSimulado } from "./simulado.js";
import { abrirCandidatura, abrirAjusteIA } from "./assistente.js";
import { abrirBoasVindas } from "./boasvindas.js";
import { iniciarMontagem } from "./guiado.js";
import { revisarLinhas, aplicarNaLinha } from "./revisao.js";
import { calcularClt, calcularPj, faturamentoParaEmpatar, TABELAS } from "./propostas.js";
import { PERGUNTAS_PERFIL, resultadoPerfil } from "./perfilteste.js";
import { lerVagaDoLink, linkValido } from "./lerlink.js";
import { diagnosticar, MINIMO, DIAS_SEM_RESPOSTA } from "./diagnostico.js";
import { Comparador, tituloDaVaga, extrairDados, compararSalario, montarResumo, normalizar } from "./motor.js";
import { analisarComIA, escreverComIA, conferirCarta, perguntasComIA, avaliarRespostaComIA, traduzirCurriculoComIA, MODELOS_PADRAO } from "./ia.js";
import { curriculoDocx, cartaDocx, TIPO_DOCX } from "./docx.js";
import { fonteDe, lembretesDe, quandoFalta, gerarICS, eventosDe, painelDaBusca, avaliarResposta, juntarListas, somarDias, competenciasEmIngles, diasSemAtualizar } from "./extras.js";
import { PERGUNTAS_FORMULARIO, respostasModelo, preencherResposta, empresaDaVaga, faixaSalarial, textoPretensao, mensagemAcompanhamento, mensagemAgradecimento, revisarTexto, idiomaDaVaga, inserirNaSecao, pedeCarta, retornosPendentes, textoParaPerfil, linhaDoTempo, dadosDeContato, AREAS, padronizarTitulos, limparFormatacao, inserirResumo, linhaDeExperiencia, adicionarCompetencia } from "./candidatura.js";
import { sinaisDeGolpe, extrairCnpj, cnpjValido, consultarCnpj } from "./confianca.js";
import { montarPdf, MODELOS, CORES, ESTILO_PADRAO, tituloNoIdioma } from "./pdf.js";
import { detectarATS, verificarCurriculoATS, vagasSemelhantes, resumoReaproveitado, separarVagas, ranquearVagas, SIMBOLOS, aceitaBrasil, salarioDaVaga } from "./ats.js";
import { nomeDoCurriculo, montarMensagem, montarCarta, perguntasEntrevista, agregarMercado, linksBusca, montarCurriculoAjustado, separarSecoes, UFS, TIPOS_OPORTUNIDADE, ESCOLARIDADES_BUSCA, modoIniciante, VAGA_INICIANTE, preparoEntrevista, culturaDaVaga } from "./textos.js";

const PDFJS = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.4.168";
const JSPDF = "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js";

let comparador;
let atual = null; // registro da vaga aberta no Resultado
let filtro = "todas";
let ordem = "recentes";
const MODELO_ANTIGO = { classico: "moderno", compacto: "minimalista" };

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

// Só recria os botões quando a lista muda: recriar no meio de um toque faz o toque se perder.
let chaveSeletor = "";
function desenharSeletor() {
  const lista = curriculos();
  const seletor = $("seletor-cv");
  const idAtual = cvSelecionado();
  const chave = JSON.stringify(lista.map((c) => [c.id, c.nome]));
  if (chave === chaveSeletor) {
    for (const b of seletor.children) { const ativo = (b.dataset.id || null) === idAtual; b.classList.toggle("ativo", ativo); b.setAttribute("aria-pressed", String(ativo)); }
    return;
  }
  chaveSeletor = chave;
  seletor.replaceChildren();
  for (const cv of lista) {
    const b = el("button", `chip ${cv.id === idAtual ? "ativo" : ""}`, cv.nome);
    b.dataset.id = cv.id;
    b.setAttribute("aria-pressed", String(cv.id === idAtual));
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
  if (cv) {
    if (cv.texto !== texto || cv.nome !== nome) cv.atualizado = new Date().toISOString();
    cv.texto = texto; cv.nome = nome;
  } else {
    id = `cv${Date.now()}`;
    cv = { id, nome, texto, atualizado: new Date().toISOString() };
    lista.push(cv);
  }
  guardar.gravar(K.curriculos, lista);
  guardar.gravar(K.cvAtual, id);
  // O nome padrão ("Currículo 1") não é escrito no campo: assim quem vai digitar o nome não precisa apagar.
  desenharSeletor();
  return cv;
}
$("curriculo").addEventListener("change", () => { if (!$("so-testar").checked) salvarCurriculoAtual(); });
$("revisar-cv").addEventListener("click", desenharRevisao);
function desenharRevisao() {
  const caixa = $("revisao-cv");
  caixa.replaceChildren();
  const texto = $("curriculo").value;
  if (texto.trim().length < 40) { avisar("Cole ou envie o currículo primeiro"); return; }
  const achados = revisarTexto(texto);
  const itens = revisarLinhas(texto);
  if (!achados.length && !itens.length) { caixa.append(el("p", "selo-ok", "Não encontrei frases fracas. Confira também a nota para ATS depois de comparar uma vaga.")); return; }
  if (achados.length) {
    caixa.append(el("p", "dica", `${achados.length} ${achados.length === 1 ? "ponto geral" : "pontos gerais"} para melhorar. Corrija no texto acima e toque em Revisar de novo.`));
    const ul = el("ul", "checklist revisao");
    for (const a of achados) {
      const li = el("li", "falta");
      if (a.trecho) li.append(el("span", "trecho-cv", a.linha ? `Linha ${a.linha}: "${a.trecho}"` : a.trecho));
      li.append(el("strong", null, a.problema), el("span", null, ` ${a.sugestao}`));
      ul.append(li);
    }
    caixa.append(ul);
  }
  if (!itens.length) return;
  caixa.append(el("h3", "subtitulo", "Item por item"), el("p", "dica", `${itens.length} ${itens.length === 1 ? "item" : "itens"} da experiência e dos projetos podem ficar mais fortes. Nada muda sem você tocar em Aceitar.`));
  const lista = el("div", "revisao-itens");
  // Salva o texto novo e redesenha: os índices das linhas não mudam, porque cada troca é na mesma linha.
  const aplicar = (indice, opcoes, aviso) => {
    $("curriculo").value = aplicarNaLinha($("curriculo").value, indice, opcoes);
    salvarCurriculoAtual();
    avisar(aviso);
    desenharRevisao();
  };
  for (const item of itens) {
    const bloco = el("div", "item-revisao");
    bloco.append(el("p", "trecho-cv", item.original.trim()));
    for (const m of item.motivos) bloco.append(el("p", "dica", m));
    const acoes = el("div", "acoes-painel");
    if (item.sugerida) {
      bloco.append(el("p", "sugerida", item.sugerida));
      const aceitar = el("button", "botao-principal pequeno", "Aceitar");
      aceitar.addEventListener("click", () => aplicar(item.indice, { nova: item.sugerida }, "Item atualizado no currículo"));
      acoes.append(aceitar);
    }
    if (item.pedeNumero) {
      const campo = el("label", "campo", "Resultado com número (opcional)");
      const entrada = el("input");
      entrada.placeholder = "Ex.: atendia cerca de 40 clientes por dia";
      campo.append(entrada);
      bloco.append(campo);
      const colocar = el("button", "botao-secundario pequeno", "Acrescentar resultado");
      colocar.addEventListener("click", () => {
        if (!entrada.value.trim()) { avisar("Escreva o resultado, só se for verdade"); entrada.focus(); return; }
        aplicar(item.indice, { nova: item.sugerida, resultado: entrada.value }, "Resultado acrescentado ao item");
      });
      acoes.append(colocar);
    }
    const ignorar = el("button", "link", "Ignorar");
    ignorar.addEventListener("click", () => bloco.remove());
    acoes.append(ignorar);
    bloco.append(acoes);
    lista.append(bloco);
  }
  caixa.append(lista);
}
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

// ---------- currículo escaneado ou foto: leitura do texto da imagem (OCR), no próprio aparelho ----------
const TESSERACT = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";
const MAX_PAGINAS_OCR = 4;
const ehImagem = (f) => /^image\//.test(f.type) || /\.(png|jpe?g|webp)$/i.test(f.name);
const ehTexto = (f) => f.type === "text/plain" || /\.txt$/i.test(f.name);
function carregarTesseract() {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  return new Promise((ok, falha) => {
    const s = document.createElement("script");
    s.src = TESSERACT;
    s.onload = () => ok(window.Tesseract);
    s.onerror = () => falha(new Error("sem leitor de imagem"));
    document.head.append(s);
  });
}
/** Páginas do PDF desenhadas como imagem, para o OCR ler. */
async function paginasComoImagem(arquivo) {
  const pdfjs = await import(`${PDFJS}/pdf.min.mjs`);
  pdfjs.GlobalWorkerOptions.workerSrc = `${PDFJS}/pdf.worker.min.mjs`;
  const pdf = await pdfjs.getDocument({ data: await arquivo.arrayBuffer() }).promise;
  const telas = [];
  for (let i = 1; i <= Math.min(pdf.numPages, MAX_PAGINAS_OCR); i++) {
    const pagina = await pdf.getPage(i);
    const vista = pagina.getViewport({ scale: 2 });
    const tela = document.createElement("canvas");
    tela.width = vista.width; tela.height = vista.height;
    await pagina.render({ canvasContext: tela.getContext("2d"), viewport: vista }).promise;
    telas.push(tela);
  }
  return telas;
}
/** Lê o texto de uma foto ou de um PDF escaneado. aoProgresso(0 a 1, frase). */
async function textoPorOcr(arquivo, aoProgresso = () => {}) {
  aoProgresso(0, "Preparando a leitura da imagem (na primeira vez baixa cerca de 10 MB)...");
  const Tesseract = await carregarTesseract();
  const imagens = ehImagem(arquivo) ? [arquivo] : await paginasComoImagem(arquivo);
  let pagina = 0;
  const worker = await Tesseract.createWorker("por", 1, {
    logger: (m) => { if (m.status === "recognizing text") aoProgresso((pagina + m.progress) / imagens.length, `Lendo a imagem${imagens.length > 1 ? `, página ${pagina + 1} de ${imagens.length}` : ""}...`); },
  });
  try {
    const partes = [];
    for (const img of imagens) {
      const { data } = await worker.recognize(img);
      partes.push(data.text);
      pagina += 1;
    }
    return limparOcr(partes.join("\n"));
  } finally {
    await worker.terminate();
  }
}
/** Tira linhas soltas de ruído que o OCR costuma deixar (só símbolos, uma letra). */
function limparOcr(texto) {
  return texto.split(/\r?\n/).map((l) => l.replace(/[ \t]+/g, " ").replace(/^[|_~=]+\s*/, "").trim())
    .filter((l, i, todas) => (l.length > 1 && /[A-Za-zÀ-ÿ0-9]/.test(l)) || (l === "" && todas[i - 1] !== ""))
    .join("\n").trim();
}
/** Texto do currículo vindo de .txt, PDF com texto, PDF escaneado ou foto. */
async function lerCurriculo(arquivo, aoProgresso) {
  if (ehTexto(arquivo)) return { texto: await arquivo.text(), ocr: false };
  if (!ehImagem(arquivo)) {
    const texto = await textoDoPdf(arquivo);
    if (texto.trim().length >= 50) return { texto, ocr: false };
  }
  return { texto: await textoPorOcr(arquivo, aoProgresso), ocr: true };
}

$("arquivo").addEventListener("change", async (e) => {
  const arquivo = e.target.files[0];
  if (!arquivo) return;
  const estado = $("estado-arquivo");
  estado.replaceChildren(`Lendo ${arquivo.name}...`);
  const barra = el("progress");
  barra.max = 1; barra.value = 0;
  const aoProgresso = (v, frase) => {
    estado.classList.add("estado-ocr");
    barra.value = v;
    barra.setAttribute("aria-label", frase);
    estado.replaceChildren(el("span", null, frase), barra);
  };
  try {
    const { texto, ocr } = await lerCurriculo(arquivo, aoProgresso);
    estado.classList.remove("estado-ocr");
    if (texto.trim().length < 50) {
      estado.textContent = "Não consegui ler texto nesse arquivo. Tente uma foto mais nítida, com boa luz, ou cole o texto do currículo abaixo.";
      return;
    }
    $("curriculo").value = texto;
    if (!$("cv-nome").value.trim()) $("cv-nome").value = arquivo.name.replace(/\.(pdf|txt|png|jpe?g|webp)$/i, "").slice(0, 40);
    salvarCurriculoAtual();
    estado.textContent = ocr
      ? `${arquivo.name} era uma imagem: o app leu o texto e salvou. Confira abaixo, a leitura de imagem pode trocar letras e números.`
      : `${arquivo.name} carregado e salvo. Confira o texto abaixo se quiser.`;
  } catch (erro) {
    console.error(erro);
    estado.classList.remove("estado-ocr");
    estado.textContent = navigator.onLine
      ? "Não consegui ler esse arquivo. Tente outro arquivo ou cole o texto abaixo."
      : "Sem internet, o leitor só funciona se já foi usado antes neste aparelho. Cole o texto abaixo.";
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
  // O favorito "Salvar no Vaga x Currículo" manda a vaga depois do #, que não vai para o servidor e aceita textos longos.
  const p = new URLSearchParams(location.hash.startsWith("#text=") || location.hash.startsWith("#url=") ? location.hash.slice(1) : location.search);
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
    aviso.replaceChildren("Veio só o link da vaga. O app está tentando ler a descrição; se não der, abra a vaga, copie o texto e cole abaixo.");
    if (link) setTimeout(() => puxarDoLink(), 0);
    if (link) {
      const a = el("a", "link", " Abrir a vaga");
      a.href = link; a.target = "_blank"; a.rel = "noopener";
      aviso.append(a);
    }
  }
  aviso.hidden = false;
  history.replaceState(null, "", location.pathname);
  mostrar("comparar");
}

// ---------- puxar a descrição pelo link ----------
let textoAntesDoLink = null;
async function puxarDoLink({ automatico = false } = {}) {
  const url = $("link").value.trim();
  const status = $("puxar-status");
  const botao = $("puxar-link");
  if (!url) { if (!automatico) { avisar("Cole o link da vaga primeiro"); $("link").focus(); } return; }
  if (!linkValido(url)) { status.textContent = "Esse link não parece válido. Ele deve começar com https://"; return; }
  const atualTexto = $("vaga").value.trim();
  if (automatico && atualTexto.length >= 40) return;
  // Primeiro, o que o app já tem: vaga do dia ou vaga já comparada com o mesmo link.
  const doDia = (vagasDoDia?.vagas || []).find((v) => v.link === url);
  const salva = historico().find((h) => h.link === url);
  let texto = salva?.vaga || (doDia ? [doDia.titulo, [doDia.empresa, doDia.local].filter(Boolean).join(" · "), doDia.contrato, "", doDia.descricao].filter((x) => x !== undefined).join("\n") : "");
  botao.disabled = true; botao.textContent = "Lendo a página...";
  status.textContent = texto ? "" : "Lendo a vaga pelo link. Pode levar alguns segundos.";
  try {
    if (!texto) texto = (await lerVagaDoLink(url)).texto;
    textoAntesDoLink = atualTexto;
    $("vaga").value = texto;
    status.replaceChildren("Descrição puxada do link. Confira se veio completa, com requisitos.");
    if (atualTexto) {
      const desfazer = el("button", "link", " Desfazer");
      desfazer.type = "button";
      desfazer.addEventListener("click", () => { $("vaga").value = textoAntesDoLink || ""; status.textContent = "Voltei o texto que estava antes."; });
      status.append(desfazer);
    }
    $("aviso-compartilhado").hidden = true;
  } catch (erro) {
    status.textContent = erro.message;
  } finally {
    botao.disabled = false; botao.textContent = "Puxar a descrição pelo link";
  }
}
$("puxar-link").addEventListener("click", () => puxarDoLink());
$("link").addEventListener("change", () => puxarDoLink({ automatico: true }));
$("link").addEventListener("paste", () => setTimeout(() => puxarDoLink({ automatico: true }), 50));

// ---------- primeiro acesso ----------
function abrirPrimeiroAcesso() {
  abrirBoasVindas({
    ufs: UFS,
    lerArquivo: async (f, aoProgresso) => (await lerCurriculo(f, aoProgresso)).texto,
    salvarCurriculo: (texto, nome) => { $("curriculo").value = texto; $("cv-nome").value = nome.slice(0, 40); salvarCurriculoAtual(); },
    aoTerminar: () => { saudar(); desenharBusca(); desenharPerfil(); mostrar("comparar"); avisarVagasNovas(); },
  });
}
function saudar() {
  const nome = ajustes().perfil?.nome;
  document.querySelector(".topo .sub").textContent = nome ? `Olá, ${nome}. Compare, ajuste o currículo e acompanhe suas candidaturas` : "Compare, ajuste o currículo e acompanhe suas candidaturas";
}
function desenharPerfil() {
  const p = ajustes().perfil;
  const lugar = p?.modalidade === "remoto" ? "" : p?.ondePresencial === "brasil" ? "qualquer lugar do Brasil" : p?.ondePresencial === "estado" ? (UFS[p.uf] || p.uf || "") : [p?.cidade, p?.uf].filter(Boolean).join("-");
  const partes = p && !p.pulou ? [p.nome, p.area === "Outra" ? p.areaOutra : p.area, p.nivel, { remoto: "remoto", presencial: "presencial ou híbrido", "os-dois": "remoto ou presencial" }[p.modalidade], lugar, p.contrato && p.contrato !== "Qualquer" ? p.contrato : ""].filter(Boolean) : [];
  $("perfil-resumo").textContent = partes.length ? partes.join(", ") : "Você ainda não preencheu o perfil. Com ele, a busca e as Vagas do dia já vêm ajustadas para você.";
  $("editar-perfil").textContent = partes.length ? "Editar perfil" : "Preencher perfil";
}
$("editar-perfil").addEventListener("click", abrirPrimeiroAcesso);

/** Atalhos do ícone do app (segurar o ícone no Android): ?tela=historico abre direto em Vagas. */
// O aviso de vagas novas (ntfy) abre ?vaga=<id>: vai direto para a vaga, destacada nas Vagas do dia.
let vagaDestacada = null;
function abrirAtalho() {
  const p = new URLSearchParams(location.search);
  const tela = p.get("tela");
  vagaDestacada = p.get("vaga");
  if (!vagaDestacada && !["comparar", "historico", "ajustes"].includes(tela)) return;
  history.replaceState(null, "", location.pathname);
  if (vagaDestacada) { filtroDia = "todas"; limiteDia = 10; }
  mostrar(vagaDestacada ? "historico" : tela);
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
    docs: anterior?.docs,
    prazo: anterior?.prazo || "",
    entrevista: anterior?.entrevista || "",
    candidatouEm: anterior?.candidatouEm || "",
    etapas: anterior?.etapas,
    perguntouRetorno: anterior?.perguntouRetorno,
    publicada: anterior?.publicada || "",
    fonte: anterior?.fonte || "",
    atualizado: new Date().toISOString(),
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
  // Só testar: compara sem guardar o currículo nem a vaga no aparelho.
  const soTestar = $("so-testar").checked;
  const textoCv = $("curriculo").value.trim();
  const cv = soTestar ? (textoCv.length >= 40 ? { id: "teste", nome: "Teste", texto: textoCv } : null) : salvarCurriculoAtual();
  if (!cv) { avisar("Envie ou cole o seu currículo"); $("curriculo").focus(); return; }
  const registro = novoRegistro(vaga, cv, $("link").value.trim());
  if (soTestar) registro.temporario = true;
  else salvarRegistro(registro);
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
    if (!ok) {
      corpo.append(el("p", "evidencia falta", "Não encontrei no seu currículo."));
      const tenho = el("button", "link tenho", "Tenho essa experiência");
      tenho.setAttribute("aria-expanded", "false");
      tenho.addEventListener("click", () => {
        const aberto = corpo.querySelector(".form-tenho");
        if (aberto) { aberto.remove(); tenho.setAttribute("aria-expanded", "false"); return; }
        tenho.setAttribute("aria-expanded", "true");
        corpo.append(formTenhoExperiencia(nome));
      });
      corpo.append(tenho);
    }
    linha.append(corpo);
    alvo.append(linha);
  }
}

/** Troca o texto do currículo usado nesta vaga, compara de novo e mostra a aderência antes e depois. */
function atualizarCurriculoDaVaga(reg, novoTexto, mensagem) {
  const lista = curriculos();
  const cv = lista.find((c) => c.id === reg.cvId) || lista.find((c) => c.id === cvSelecionado());
  if (!cv) { avisar("Envie ou cole o currículo primeiro, na tela Comparar"); return; }
  const antes = notaDe(reg.resultado);
  cv.texto = novoTexto;
  cv.atualizado = new Date().toISOString();
  guardar.gravar(K.curriculos, lista);
  if (cvSelecionado() === cv.id) $("curriculo").value = novoTexto;
  reg.cvId = cv.id;
  reg.resultado = comparador.comparar(reg.vaga, novoTexto);
  reg.atualizado = new Date().toISOString();
  salvarRegistro(reg);
  const rolagem = window.scrollY;
  abrirResultado(reg);
  scrollTo(0, rolagem);
  const depois = notaDe(reg.resultado);
  avisar(`${mensagem}${antes !== null && depois !== null && antes !== depois ? ` Aderência: ${pct(antes)} → ${pct(depois)}.` : ""}`);
}

/** Perguntas curtas para a pessoa contar onde usou a competência que falta; vira uma linha no currículo. */
function formTenhoExperiencia(nome) {
  const reg = atual;
  const info = comparador.porNome.get(nome);
  const cvTexto = textoDoCv(reg);
  const form = el("div", "form-tenho");
  form.append(el("p", "dica", `Conte em poucas palavras. O app coloca no seu currículo com a palavra que a vaga usa. Só coloque o que você fez de verdade.`));
  const campo = (rotulo, valor, exemplo) => {
    const c = el("label", "campo", rotulo);
    const i = el("input");
    i.value = valor; i.placeholder = exemplo;
    c.append(i);
    form.append(c);
    return i;
  };
  const termo = campo("Palavra que vai no currículo", nome.includes(" e ") ? nome.split(" e ")[0] : nome, "Ex.: Django");
  const fez = campo("O que você fez", "", info?.exemplo ? `Ex.: ${info.exemplo.replace(/\.$/, "")}` : "Ex.: desenvolvi o cadastro de clientes");
  const onde = campo("Onde (empresa, projeto, curso ou trabalho voluntário)", "", "Ex.: projeto da faculdade, ou nome da empresa");
  const cSecao = el("label", "campo", "Em qual parte do currículo");
  const secao = el("select");
  const { secoes } = separarSecoes(cvTexto);
  const nomes = secoes.map((x) => x.titulo).filter((t) => /^(experiencia|projetos|atividades|voluntar|cursos|historico|atuacao|trajetoria)/.test(normalizar(t)));
  for (const padrao of ["Experiência profissional", "Projetos"]) if (!nomes.some((n) => normalizar(n).startsWith(normalizar(padrao).slice(0, 6)))) nomes.push(padrao);
  for (const n of nomes) secao.append(new Option(n, n));
  cSecao.append(secao);
  form.append(cSecao);
  const soCompetencia = el("label", "opcao-carta");
  const caixaComp = el("input");
  caixaComp.type = "checkbox";
  soCompetencia.append(caixaComp, document.createTextNode(" Só colocar a palavra na lista de competências"));
  caixaComp.addEventListener("change", () => { fez.closest("label").hidden = onde.closest("label").hidden = cSecao.hidden = caixaComp.checked; });
  form.append(soCompetencia);
  const acoes = el("div", "acoes-painel");
  const colocar = el("button", "botao-principal pequeno", "Colocar no currículo");
  colocar.addEventListener("click", () => {
    const t = termo.value.trim();
    if (!t) { avisar("Escreva a palavra que vai no currículo"); termo.focus(); return; }
    let texto = textoDoCv(reg);
    if (!caixaComp.checked) {
      const linha = linhaDeExperiencia({ termo: t, oQueFez: fez.value, onde: onde.value });
      if (!linha) { avisar("Conte o que você fez com isso"); fez.focus(); return; }
      texto = inserirNaSecao(texto, secao.value, linha);
    }
    texto = adicionarCompetencia(texto, t);
    if (!comparador.encontrar(texto).has(nome)) avisar(`O app ainda não reconhece "${t}" como ${nome}. Use a palavra que aparece na vaga.`);
    atualizarCurriculoDaVaga(reg, texto, caixaComp.checked ? `${t} entrou nas competências.` : `${t} entrou em ${secao.value} e nas competências.`);
  });
  const cancelar = el("button", "link", "Cancelar");
  cancelar.addEventListener("click", () => { form.previousElementSibling?.setAttribute("aria-expanded", "false"); form.remove(); });
  acoes.append(colocar, cancelar);
  form.append(acoes);
  setTimeout(() => fez.focus(), 0);
  return form;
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
  // O que a vaga conta da empresa e os benefícios: ajuda a ver se combina com você antes de se candidatar.
  const cultura = culturaDaVaga(registro.vaga || "");
  const caixaCultura = $("dados-cultura");
  caixaCultura.replaceChildren();
  caixaCultura.hidden = !cultura.cultura.length && !cultura.beneficios.length;
  for (const [chave, titulo] of [["cultura", "Sobre a empresa e a cultura"], ["beneficios", "Benefícios"]]) {
    if (!cultura[chave].length) continue;
    const bloco2 = el("div", "bloco-cultura");
    const ul = el("ul");
    for (const t of cultura[chave]) ul.append(el("li", null, t));
    bloco2.append(el("h3", "subtitulo", titulo), ul);
    caixaCultura.append(bloco2);
  }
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
  $("ats-dicas-titulo").textContent = ats.nome ? `Dicas para a ${ats.nome === "LinkedIn" || ats.nome === "Gupy" || ats.nome.startsWith("página") ? "" : "plataforma "}${ats.nome}` : "Dicas para sistemas de recrutamento";
  $("ats-dicas").replaceChildren(...ats.dicas.map((d) => el("li", null, d)));
  const check = verificarCurriculoATS(textoDoCv(registro), registro.resultado);
  const anel = $("ats-anel");
  anel.style.setProperty("--p", check.nota);
  anel.style.setProperty("--cor", check.nota >= 80 ? "#2f7d57" : check.nota >= 60 ? "#d9822b" : "#b4452f");
  $("ats-nota").textContent = check.nota;
  const falhas = check.itens.filter((i) => !i.ok).length;
  const ader = notaDe(registro.resultado);
  $("ats-resumo").textContent = `${falhas === 0
    ? "Seu currículo está pronto para ser lido por sistemas de recrutamento."
    : `${falhas === 1 ? "1 ponto" : `${falhas} pontos`} para ajustar. Toque em Corrigir em cada um.`} Esta nota olha o formato (títulos, contatos, resumo, datas); a aderência à vaga${ader !== null ? `, ${pct(ader)},` : ""} é o placar do topo.`;
  const ul = $("ats-itens");
  ul.replaceChildren();
  for (const i of [...check.itens.filter((x) => !x.ok), ...check.itens.filter((x) => x.ok)]) {
    const li = el("li", i.ok ? "ok" : "falta");
    li.append(el("span", `marcador ${i.ok ? "ok" : "falta"}`, i.ok ? "✓" : "!"));
    const corpo = el("div");
    corpo.append(el("strong", null, i.titulo), el("p", null, i.detalhe));
    if (!i.ok) { const acao = correcaoATS(i.id, registro); if (acao) corpo.append(acao); }
    li.append(corpo);
    ul.append(li);
  }
}

/** Botão de correção para cada ponto da checagem. Corrige sozinho o que dá; o resto leva ao lugar certo. */
function correcaoATS(id, reg) {
  const botao = (texto, aoClicar, classe = "botao-secundario pequeno") => {
    const b = el("button", `${classe} corrigir`, texto);
    b.addEventListener("click", aoClicar);
    return b;
  };
  const editar = (dica) => botao("Editar o currículo", () => {
    mostrar("comparar");
    if (reg.cvId && cvSelecionado() !== reg.cvId) selecionarCv(reg.cvId);
    $("curriculo").focus();
    if (dica) avisar(dica);
  }, "link");
  if (id === "secoes") return botao("Corrigir os títulos", () => {
    const { texto, trocas } = padronizarTitulos(textoDoCv(reg), comparador);
    if (!trocas.length) { mostrar("comparar"); $("curriculo").focus(); avisar("Não achei títulos para trocar. Escreva a seção que falta (por exemplo, Experiência profissional) numa linha própria."); return; }
    atualizarCurriculoDaVaga(reg, texto, `Títulos ajustados: ${trocas.map(([de, para]) => (de === "(nova seção)" ? `nova seção ${para}` : `${de} → ${para}`)).join(", ")}.`);
  });
  if (id === "formato") return botao("Limpar a formatação", () => {
    const antes = textoDoCv(reg);
    const texto = limparFormatacao(antes, SIMBOLOS);
    if (texto === antes) { avisar("Não achei ícones nem barras para tirar no texto. Se o PDF tem colunas, use um dos modelos do app ao gerar o currículo."); return; }
    atualizarCurriculoDaVaga(reg, texto, "Ícones tirados e barras trocadas por pontos.");
  });
  if (id === "resumo") return botao("Colocar um resumo", () => {
    const resumo = resumoPadrao(reg).texto || montarResumo(reg.resultado, comparador, reg.titulo);
    if (!resumo) { editar().click(); return; }
    atualizarCurriculoDaVaga(reg, inserirResumo(textoDoCv(reg), resumo), "Resumo profissional colocado no começo do currículo. Confira e ajuste com as suas palavras.");
  });
  if (id === "palavras") return botao("Tenho algumas delas", () => {
    const primeiro = document.querySelector("#lista-obr .tenho");
    if (!primeiro) return;
    primeiro.scrollIntoView({ behavior: "smooth", block: "center" });
    primeiro.click();
  });
  if (id === "numeros") return botao("Montar frase com resultado", () => {
    mostrar("comparar");
    const d = document.querySelector("#frase-acao")?.closest("details");
    if (d) { d.open = true; d.scrollIntoView({ behavior: "smooth" }); $("frase-acao").focus(); }
  });
  const dicas = {
    contatos: "Coloque o e-mail e o telefone no topo, como texto.",
    perfil: "Coloque o link do seu LinkedIn (e do GitHub ou portfólio, se tiver) no topo.",
    datas: "Coloque mês e ano de início e fim em cada experiência.",
    tamanho: "Ajuste o tamanho: 1 a 2 páginas.",
    legivel: "Cole o texto do currículo ou envie uma foto: o app lê a imagem.",
  };
  return editar(dicas[id]);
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

const notaDoResultado = (r) => Math.round(r?.coberturaObrigatoria ?? r?.coberturaDesejavel ?? 0);
function marcarCandidatei(reg) {
  if (reg.status && reg.status !== "salva") return;
  reg.status = "candidatei";
  reg.statusData = hoje();
  reg.candidatouEm = reg.candidatouEm || hoje();
  if (!reg.retorno) { const d = new Date(); d.setDate(d.getDate() + 7); reg.retorno = d.toISOString().slice(0, 10); }
  salvarRegistro(reg);
  atualizarContador();
}
/** Respostas do formulário já preenchidas para a vaga (as quatro que mais aparecem). */
function respostasDaVaga(reg) {
  const cv = textoDoCv(reg);
  const modelos = respostasModelo({ cvTexto: cv, competencias: [...reg.resultado.obrigatoriosAtendidos, ...reg.resultado.desejaveisAtendidos, ...reg.resultado.outrasDoCurriculo] });
  const salvas = ajustes().respostas || {};
  const faixa = faixaSalarial(reg.titulo, historico().map((h) => ({ titulo: h.titulo, salario: h.dados?.salario })));
  const dadosVaga = { cargo: reg.titulo, empresa: reg.empresa ?? empresaDaVaga(reg.vaga), pretensao: textoPretensao(faixa, ajustes().referencia, real) };
  return PERGUNTAS_FORMULARIO.filter((q) => ["sobre", "porque", "pretensao", "inicio"].includes(q.id))
    .map((q) => ({ pergunta: q.pergunta, texto: preencherResposta(salvas[q.id] ?? modelos[q.id], dadosVaga) }));
}
function depsAssistente(reg) {
  const cv = textoDoCv(reg);
  return {
    cv,
    comparador,
    nota: (r) => notaDoResultado(r.resultado),
    notaCom: (r, texto) => notaDoResultado(comparador.comparar(r.vaga, texto)),
    baixarPdf: async (r) => {
      const pronto = curriculoParaPdf(r, cv, null);
      await gerarPdf(pronto.estrutura, r.titulo, modeloAtual(), pronto.extra);
      marcarDoc(r, "curriculo");
      avisar("PDF baixado. Anexe na vaga.");
    },
    podeEnviarArquivo: () => Boolean(navigator.canShare && navigator.canShare({ files: [new File(["x"], "x.pdf", { type: "application/pdf" })] })),
    /** Abre o "compartilhar" do celular com o PDF e o texto: a pessoa escolhe Gmail, WhatsApp ou outro app. */
    enviarPdf: async (r, { titulo, texto }) => {
      const pronto = curriculoParaPdf(r, cv, null);
      const arquivo = await arquivoPdf(pronto.estrutura, r.titulo, modeloAtual(), pronto.extra);
      marcarDoc(r, "curriculo");
      if (navigator.canShare?.({ files: [arquivo] })) {
        try { await navigator.share(texto ? { files: [arquivo], title: titulo, text: texto } : { files: [arquivo], title: titulo }); return "enviado"; }
        catch (erro) { if (erro.name === "AbortError") return "cancelado"; }
      }
      baixarArquivo(arquivo);
      return "baixado";
    },
    baixarDocx: (r) => { baixarArquivo(arquivoDocx(r, cv)); marcarDoc(r, "curriculo"); avisar("Currículo em Word baixado"); },
    carta: (r) => textoDaCarta(r, cv),
    textoPerfil: (r) => textoParaPerfil({ resumo: resumoPadrao(r).texto, pedidas: [...r.resultado.obrigatoriosAtendidos, ...r.resultado.desejaveisAtendidos], outras: r.resultado.outrasDoCurriculo || [] }),
    marcarCarta: (r) => marcarDoc(r, "carta"),
    atualizarCv: (r, texto, mensagem) => atualizarCurriculoDaVaga(r, texto, mensagem),
    pedeCarta: (r) => pedeCarta(r.vaga),
    baixarCarta: (r) => { baixarArquivo(arquivoCarta(r, cv)); marcarDoc(r, "carta"); avisar("Carta em Word baixada"); },
    enviarCarta: async (r) => {
      const arquivo = arquivoCarta(r, cv);
      marcarDoc(r, "carta");
      if (navigator.canShare?.({ files: [arquivo] })) {
        try { await navigator.share({ files: [arquivo], title: `Carta de apresentação: ${r.titulo}` }); return "enviado"; }
        catch (erro) { if (erro.name === "AbortError") return "cancelado"; }
      }
      baixarArquivo(arquivo);
      return "baixado";
    },
    nome: nomeDoCurriculo(cv),
    resumo: (r) => resumoPadrao(r).texto,
    abrirFerramenta: (tipo) => { abrirFerramenta(tipo); $("painel-ferramenta").scrollIntoView({ behavior: "smooth", block: "start" }); },
    respostas: respostasDaVaga,
    mensagem: (r) => r.textos?.mensagem ?? montarMensagem({ titulo: r.titulo, nome: nomeDoCurriculo(cv), resultado: r.resultado, comparador }),
    marcarCandidatei,
    irParaAjustes: () => { mostrar("ajustes"); $("ia-ativa")?.scrollIntoView({ block: "center" }); },
    aoMudarLink: (r) => { $("abrir-link").hidden = !r.link; if (r.link) $("abrir-link").href = r.link; },
    aoFechar: () => { if (atual) { desenharCandidatura(atual); desenharMensagensCandidatura(atual); } },
  };
}
$("candidatar").addEventListener("click", () => atual && abrirCandidatura(atual, depsAssistente(atual)));
$("barra-candidatar").addEventListener("click", () => atual && abrirCandidatura(atual, depsAssistente(atual)));
$("barra-ajustar").addEventListener("click", () => atual && abrirAjusteIA(atual, depsAssistente(atual)));


function desenharAvisoTeste(registro) {
  const caixa = $("aviso-teste");
  caixa.hidden = !registro.temporario;
  caixa.replaceChildren();
  if (!registro.temporario) return;
  const salvar = el("button", "botao-secundario pequeno", "Salvar esta vaga e o currículo");
  salvar.addEventListener("click", () => {
    $("so-testar").checked = false;
    const cv = salvarCurriculoAtual();
    if (!cv) { avisar("Cole o currículo de novo para salvar"); return; }
    delete registro.temporario;
    registro.cvId = cv.id; registro.cvNome = cv.nome;
    salvarRegistro(registro);
    desenharAvisoTeste(registro);
    atualizarContador();
    avisar("Vaga e currículo salvos");
  });
  caixa.append(el("span", null, "Modo teste: nada foi salvo no aparelho."), salvar);
}

function desenharLinhaDoTempo(registro) {
  const caixa = $("linha-tempo");
  if (!caixa) return;
  const itens = linhaDoTempo(registro, hoje());
  caixa.replaceChildren();
  caixa.hidden = itens.length < 2;
  const ol = el("ol", "linha-tempo");
  for (const i of itens) {
    const li = el("li", i.feito ? "feito" : "falta");
    li.append(el("span", "lt-data", dataCurta(i.data)), el("span", "lt-texto", i.texto));
    ol.append(li);
  }
  caixa.append(el("h3", "subtitulo", "Linha do tempo"), ol);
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
      if (s.id !== "salva" && !registro.candidatouEm) registro.candidatouEm = hoje();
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
  desenharMensagensCandidatura(registro);
  desenharLinhaDoTempo(registro);
  $("retorno").value = registro.retorno || "";
  $("prazo").value = registro.prazo || "";
  $("entrevista").value = registro.entrevista || "";
  $("notas").value = registro.notas || "";
  const a = $("abrir-link");
  a.hidden = !registro.link;
  if (registro.link) a.href = registro.link;
}
$("retorno").addEventListener("change", () => { if (atual) { atual.retorno = $("retorno").value; salvarRegistro(atual); atualizarContador(); } });
$("prazo").addEventListener("change", () => { if (atual) { atual.prazo = $("prazo").value; salvarRegistro(atual); atualizarContador(); } });
$("entrevista").addEventListener("change", () => {
  if (!atual) return;
  atual.entrevista = $("entrevista").value;
  if (atual.entrevista && ["salva", "candidatei"].includes(atual.status)) { atual.status = "entrevista"; atual.statusData = hoje(); atual.candidatouEm = atual.candidatouEm || hoje(); desenharCandidatura(atual); avisar("Marcada como Entrevista"); }
  salvarRegistro(atual);
  atualizarContador();
});
function diasDesde(iso) { return Math.max(1, Math.round((new Date(`${hoje()}T12:00`) - new Date(`${iso.slice(0, 10)}T12:00`)) / 86400000)); }
function mensagemDoRegistro(h) {
  const nome = nomeDoCurriculo(textoDoCv(h));
  if (h.status === "entrevista" && h.entrevista && h.entrevista.slice(0, 10) <= hoje()) return { tipo: "Agradecimento pela entrevista", texto: mensagemAgradecimento({ titulo: h.titulo, nome }) };
  if (["candidatei", "entrevista"].includes(h.status)) return { tipo: "Mensagem de acompanhamento", texto: mensagemAcompanhamento({ titulo: h.titulo, nome, dias: diasDesde(h.candidatouEm || h.statusData || h.data) }) };
  return null;
}
function desenharMensagensCandidatura(h) {
  const caixa = $("mensagens-candidatura");
  caixa.replaceChildren();
  const m = mensagemDoRegistro(h);
  if (!m) return;
  const b = el("button", "link", `Copiar: ${m.tipo.toLowerCase()}`);
  b.addEventListener("click", () => { copiar(m.texto, "Mensagem copiada. Envie pelo e-mail ou LinkedIn do recrutador."); });
  caixa.append(b);
}
function baixarAgenda(eventos, nome) {
  if (!eventos.length) { avisar("Preencha uma data primeiro"); return; }
  const blob = new Blob([gerarICS(eventos)], { type: "text/calendar;charset=utf-8" });
  const a = el("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${nome}.ics`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  avisar("Abra o arquivo para salvar na sua agenda");
}
$("agenda-vaga").addEventListener("click", () => { if (atual) baixarAgenda(eventosDe(atual), "candidatura"); });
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
  desenharAvisoTeste(registro);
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
/** Lembretes que pedem atenção agora: retorno vencido, prazo ou entrevista hoje ou amanhã. */
function urgentes() { return lembretesDe(historico(), hoje()).filter((l) => l.faltam <= 1); }
function pendentes() {
  const ids = new Set(urgentes().map((l) => l.id));
  return historico().filter((h) => ids.has(h.id));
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
  const u = urgentes();
  const prazos = u.filter((l) => l.tipo === "prazo").length;
  const entrevistas = u.filter((l) => l.tipo === "entrevista").length;
  const partes = [entrevistas && `${entrevistas} entrevista${entrevistas > 1 ? "s" : ""}`, prazos && `${prazos} prazo${prazos > 1 ? "s" : ""} de inscrição terminando`, (u.length - prazos - entrevistas) && `${u.length - prazos - entrevistas} retorno${u.length - prazos - entrevistas > 1 ? "s" : ""} para cobrar`].filter(Boolean);
  faixa.textContent = `${partes.join(", ")}. Toque para ver.`;
  atualizarContador();
  notificar(u);
}
/** Aviso na barra do celular, uma vez por dia, quando a pessoa abre o app (o app não tem servidor para avisar sozinho). */
async function notificar(u) {
  const a = ajustes();
  if (!u.length || !a.avisos || a.ultimoAviso === hoje() || !("Notification" in window) || Notification.permission !== "granted") return;
  const corpo = u.slice(0, 4).map((l) => `${l.texto} ${quandoFalta(l.faltam)}: ${l.titulo}`).join("\n");
  try {
    const reg = await navigator.serviceWorker?.ready;
    if (reg?.showNotification) await reg.showNotification("Vaga x Currículo", { body: corpo, tag: "lembretes", icon: "icone-192.png" });
    else new Notification("Vaga x Currículo", { body: corpo });
    salvarAjustes({ ultimoAviso: hoje() });
  } catch { /* sem permissão para notificar */ }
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

/** Depois de 15 dias sem resposta, o app pergunta: assim a análise "Por que não me chamaram" tem dados. */
function desenharRetornos() {
  const caixa = $("retornos");
  const pendentes = retornosPendentes(historico());
  caixa.hidden = !pendentes.length;
  caixa.replaceChildren();
  if (!pendentes.length) return;
  const reg = pendentes[0];
  const dias = Math.round((Date.now() - new Date(`${reg.candidatouEm}T12:00:00`)) / 86400000);
  caixa.append(el("h2", null, "A empresa respondeu?"), el("p", null, `Você se candidatou a "${reg.titulo}" há ${dias} dias.${pendentes.length > 1 ? ` Mais ${pendentes.length - 1} ${pendentes.length > 2 ? "candidaturas esperam" : "candidatura espera"} resposta.` : ""}`));
  const acoes = el("div", "acoes-painel");
  const responder = (status, mensagem) => {
    if (status) { reg.status = status; reg.statusData = hoje(); }
    reg.perguntouRetorno = hoje();
    salvarRegistro(reg);
    avisar(mensagem);
    desenharHistorico();
  };
  for (const [texto, status, mensagem, classe] of [
    ["Me chamaram para entrevista", "entrevista", "Ótimo! Marcada como Entrevista.", "botao-principal pequeno"],
    ["Recebi recusa", "recusada", "Marcada como Recusada. Ela entra na análise do que melhorar.", "botao-secundario pequeno"],
    ["Ainda não", null, "Pergunto de novo daqui a 15 dias.", "botao-secundario pequeno"],
  ]) {
    const b = el("button", classe, texto);
    b.addEventListener("click", () => responder(status, mensagem));
    acoes.append(b);
  }
  caixa.append(acoes);
}

function desenharHistorico() {
  desenharRetornos();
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
  desenharProximos();
  desenharPainel();
  desenharDiagnostico();
  desenharTendencia();
  desenharTermos();
  $("li-ia").hidden = !temIA();
}

function desenharProximos() {
  const itens = lembretesDe(historico(), hoje(), 14);
  $("cartao-proximos").hidden = !itens.length;
  const ul = $("lista-proximos");
  ul.replaceChildren();
  for (const l of itens) {
    const li = el("li", `proximo ${l.faltam <= 1 ? "urgente" : ""}`);
    const b = el("button");
    const quando = l.data.length > 10 ? `${quandoFalta(l.faltam)}, ${l.data.slice(11, 16)}` : quandoFalta(l.faltam);
    b.append(el("span", `mini tipo-${l.tipo}`, l.texto), el("span", "titulo", l.titulo), el("span", "quando", quando));
    b.addEventListener("click", () => { const h = historico().find((x) => x.id === l.id); if (h) abrirResultado(h); });
    li.append(b);
    if (l.tipo === "retorno" || (l.tipo === "entrevista" && l.faltam <= 0)) {
      const h = historico().find((x) => x.id === l.id);
      const m = h && mensagemDoRegistro(h);
      if (m) {
        const c = el("button", "link copiar-msg", `Copiar ${m.tipo.toLowerCase()}`);
        c.addEventListener("click", () => copiar(m.texto, "Mensagem copiada"));
        li.append(c);
      }
    }
    ul.append(li);
  }
}
$("agenda-tudo").addEventListener("click", () => baixarAgenda(historico().filter((h) => !["aprovada", "recusada"].includes(h.status)).flatMap(eventosDe).filter((e) => e.data.slice(0, 10) >= somarDias(hoje(), -1)), "candidaturas"));

function desenharPainel() {
  const lista = historico();
  const p = painelDaBusca(lista, hoje());
  $("cartao-painel").hidden = lista.length < 2;
  if (lista.length < 2) return;
  const funil = $("painel-funil");
  funil.replaceChildren();
  const topo = Math.max(1, p.funil[0].valor);
  for (const f of p.funil) {
    const linha = el("div", "linha-funil");
    const barra = el("span", "barra");
    const cheia = el("span");
    cheia.style.width = `${Math.max(f.valor ? 3 : 0, (100 * f.valor) / topo)}%`;
    barra.append(cheia);
    linha.append(el("span", "m-nome", f.nome), barra, el("strong", "m-num", String(f.valor)));
    funil.append(linha);
  }
  $("painel-taxas").textContent = p.taxaResposta === null ? "" : `Taxa de resposta: ${p.taxaResposta}% · Viraram entrevista: ${p.taxaEntrevista}% das candidaturas.`;
  const conc = $("painel-conclusoes");
  conc.replaceChildren(...p.conclusoes.map((c) => el("li", null, c)));
  const ritmo = $("painel-ritmo");
  ritmo.replaceChildren();
  const maior = Math.max(1, ...p.ritmo.map((r) => r.valor));
  for (const r of p.ritmo) {
    const col = el("div", "semana");
    const barra = el("span", "barra-v");
    barra.style.height = `${(100 * r.valor) / maior}%`;
    col.title = `${dataCurta(r.inicio)} a ${dataCurta(r.fim)}: ${r.valor} candidatura${r.valor === 1 ? "" : "s"}`;
    col.append(el("span", "v-num", String(r.valor)), barra, el("span", "v-rotulo", dataCurta(r.inicio)));
    ritmo.append(col);
  }
  const grupos = $("painel-grupos");
  grupos.replaceChildren();
  for (const [titulo, itens] of [["Por site da vaga", p.porFonte], ["Por currículo", p.porCurriculo], ["Por modelo de PDF", p.porModelo], ["Por aderência", p.porNota]]) {
    if (itens.length < 1 || (itens.length === 1 && titulo !== "Por site da vaga")) continue;
    grupos.append(el("h3", "subtitulo", titulo));
    const tabela = el("table", "tabela-painel");
    const cab = el("tr");
    for (const t of ["", "Candidaturas", "Respostas", "Entrevistas"]) cab.append(el("th", null, t));
    tabela.append(cab);
    for (const g of itens.slice(0, 6)) {
      const tr = el("tr");
      tr.append(el("td", null, g.nome), el("td", null, String(g.candidaturas)), el("td", null, String(g.respostas)), el("td", null, `${g.entrevistas} (${g.taxa}%)`));
      tabela.append(tr);
    }
    grupos.append(tabela);
  }
}

const listaComE = (itens) => (itens.length <= 1 ? itens.join("") : `${itens.slice(0, -1).join(", ")} e ${itens.at(-1)}`);

// ---------- por que não me chamaram ----------
function barrasTaxa(grupos) {
  const caixa = el("div", "barras-taxa");
  for (const g of grupos) {
    const linha = el("div", "linha-taxa");
    const barra = el("span", "barra");
    const cheia = el("span");
    cheia.style.width = `${Math.max(g.taxa ? 3 : 0, g.taxa)}%`;
    barra.append(cheia);
    linha.append(el("span", "m-nome", g.nome), barra, el("span", "m-num", `${g.taxa}%`), el("span", "m-det", `${g.chamadas} de ${g.total}`));
    linha.setAttribute("aria-label", `${g.nome}: chamada em ${g.chamadas} de ${g.total} candidaturas, ${g.taxa}%`);
    caixa.append(linha);
  }
  return caixa;
}
function desenharDiagnostico() {
  const lista = historico();
  const caixa = $("diagnostico");
  const d = diagnosticar(lista, hoje(), {
    notaATS: (h) => { const t = textoDoCv(h); return t ? verificarCurriculoATS(t, h.resultado).nota : null; },
    idioma: (h) => idiomaDaVaga(h.vaga),
    fonte: fonteDe,
  });
  $("cartao-diagnostico").hidden = d.total + d.emAnalise === 0;
  caixa.replaceChildren();
  const numeros = el("div", "resumo-vagas");
  for (const [rotulo, valor] of [["Te chamaram", d.chamadas], ["Sem resposta", d.semResposta], ["Taxa de chamada", `${d.taxa}%`]]) {
    const b = el("div", "numero");
    b.append(el("strong", null, String(valor)), el("span", null, rotulo));
    numeros.append(b);
  }
  caixa.append(numeros);
  if (d.emAnalise) caixa.append(el("p", "dica", `${d.emAnalise} ${d.emAnalise === 1 ? "candidatura ainda está" : "candidaturas ainda estão"} em análise (menos de ${DIAS_SEM_RESPOSTA} dias) e não ${d.emAnalise === 1 ? "entra" : "entram"} na conta.`));
  if (!d.pronto) {
    const prog = el("div", "barra progresso");
    const cheia = el("span");
    cheia.style.width = `${Math.min(100, (100 * d.total) / MINIMO)}%`;
    prog.append(cheia);
    caixa.append(prog, el("p", "dica", d.total >= MINIMO
      ? "Ainda não há candidaturas sem resposta para comparar."
      : `Faltam ${d.faltam} ${d.faltam === 1 ? "candidatura com resultado" : "candidaturas com resultado"} para a análise ficar confiável. Marque "Entrevista" quando te chamarem e "Recusada" quando disserem não; depois de ${DIAS_SEM_RESPOSTA} dias sem resposta, o app conta sozinho.`));
    return;
  }
  if (d.notaChamadas !== null && d.notaSemResposta !== null) {
    caixa.append(el("h3", "subtitulo", "Aderência média ao currículo"));
    caixa.append(barrasTaxa([{ nome: "Vagas que te chamaram", taxa: d.notaChamadas, chamadas: d.notaChamadas, total: 100 }, { nome: "Vagas sem resposta", taxa: d.notaSemResposta, chamadas: d.notaSemResposta, total: 100 }]));
    caixa.lastChild.querySelectorAll(".m-det").forEach((x) => x.remove());
  }
  if (d.conclusoes.length) {
    caixa.append(el("h3", "subtitulo", "O que mais pesou"));
    const ol = el("ol", "plano conclusoes-diag");
    for (const c of d.conclusoes) {
      const li = el("li");
      li.append(el("h3", null, c.titulo), el("p", null, c.texto));
      ol.append(li);
    }
    caixa.append(ol);
  } else caixa.append(el("p", "dica", "Nenhum fator separa bem as vagas que te chamaram das sem resposta. Com mais candidaturas, os padrões ficam mais claros."));
  const detalhes = el("details", "detalhes-diag");
  detalhes.append(el("summary", null, "Ver todos os fatores (taxa de chamada em cada grupo)"));
  for (const f of d.fatores) {
    detalhes.append(el("h3", "subtitulo", f.titulo));
    if (f.lacunas) {
      const tabela = el("table", "tabela-painel");
      const cab = el("tr");
      for (const t of ["Competência", "Faltava nas sem resposta", "Faltava nas que chamaram"]) cab.append(el("th", null, t));
      tabela.append(cab);
      for (const l of f.lacunas) {
        const tr = el("tr");
        tr.append(el("td", null, l.nome), el("td", null, `${l.semResposta} (${l.pctSem}%)`), el("td", null, `${l.chamadas} (${l.pctCham}%)`));
        tabela.append(tr);
      }
      detalhes.append(tabela);
    } else detalhes.append(barrasTaxa(f.grupos));
  }
  caixa.append(detalhes);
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
  const atraso = diasSemAtualizar(dados.atualizado);
  $("dia-atrasado").hidden = !(atraso >= 2);
  if (atraso >= 2) $("dia-atrasado").textContent = `A lista não é atualizada há ${atraso} dias: o robô pode ter falhado. Veja em github.com/Isabel828/isabel828.github.io/actions e, se houver um X vermelho, rode de novo em "Executar fluxo de trabalho".`;
  const cvs = curriculos();
  if (!cvs.length) { resumo.textContent = `${dados.vagas.length} vagas novas. Salve seu currículo em Comparar para ver quais combinam com você.`; return; }
  const ocultas = ajustes().vagasOcultas || [];
  const todas = ranquearVagas(dados.vagas, cvs, comparador, { ocultas, jaComparadas: historico().map((h) => h.link) });
  const perfilAtual = ajustes().perfil || {};
  const cidade = (perfilAtual.ondePresencial || "cidade") === "cidade" && perfilAtual.modalidade !== "remoto" ? perfilAtual.cidade || "" : "";
  const naCidade = (v) => Boolean(cidade) && !v.remoto && normalizar(`${v.local || ""} ${v.titulo} ${v.descricao || ""}`).includes(normalizar(cidade));
  const filtros = [["todas", "Todas"], ["compativeis", "70% ou mais"], ...(cidade ? [["cidade", `Em ${cidade}`]] : []), ["iniciante", "Sem experiência"], ["remotas", "Remotas"], ["aceitaBrasil", "Remotas que aceitam o Brasil"], ["locais", "No Brasil"]];
  const editais = (dados.editais || []).filter((e) => !ocultas.includes(e.id));
  const passaEm = (id, v) => id === "todas" || (id === "compativeis" ? (v.nota ?? 0) >= 70 : id === "cidade" ? naCidade(v) : id === "iniciante" ? VAGA_INICIANTE.test(`${v.titulo} ${v.descricao || ""}`) : id === "aceitaBrasil" ? v.remoto && aceitaBrasil(v) : id === "remotas" ? v.remoto : !v.remoto);
  if (filtroDia === "cidade" && !cidade) filtroDia = "todas";
  const passa = (v) => passaEm(filtroDia, v);
  for (const [id, nome] of filtros) {
    const n = todas.filter((v) => passaEm(id, v)).length;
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
  const posDestacada = vagaDestacada ? visiveis.findIndex((v) => v.id === vagaDestacada) : -1;
  if (posDestacada >= limiteDia) limiteDia = posDestacada + 1;
  const boas = todas.filter((v) => (v.nota ?? 0) >= 70).length;
  marcarVistas(todas);
  resumo.textContent = `${todas.length} vagas de ${listaComE(dados.fontes || []) || "sites de vagas"}, ${boas} com 70% ou mais de aderência. A porcentagem é uma estimativa pelo trecho da vaga: compare para ver a análise completa.`;
  for (const v of visiveis.slice(0, limiteDia)) {
    const li = el("li", `vaga-dia${v.id === vagaDestacada ? " destacada" : ""}`);
    li.dataset.id = v.id;
    const topo = el("div", "vaga-topo");
    const texto = el("div", "vaga-texto");
    const mono = el("span", "monograma", (v.empresa || v.fonte || "?").trim().charAt(0).toUpperCase());
    mono.setAttribute("aria-hidden", "true");
    topo.append(mono);
    texto.append(el("div", "titulo", v.titulo));
    const info = el("div", "data", [v.empresa, v.local, v.publicada ? dataCurta(v.publicada) : ""].filter(Boolean).join(" · "));
    texto.append(info);
    const prazoV = v.ia?.prazo || v.prazo;
    if (prazoV) texto.append(el("div", "prazo-dia", `Inscrições até ${dataCurta(prazoV)}`));
    const sal = salarioDaVaga(v);
    if (sal) texto.append(el("div", "salario-dia", sal.minimo === sal.maximo ? real(sal.minimo) : `${real(sal.minimo)} a ${real(sal.maximo)}${sal.estimado ? " (estimado)" : ""}`));
    if (v.remoto && aceitaBrasil(v) && !/brasil|brazil/i.test(v.local || "")) texto.append(el("div", "aceita-dia", "Aceita candidatos do Brasil"));
    const pedidas = [...comparador.encontrar(v.texto)].slice(0, 6);
    if (pedidas.length) { const c = el("div", "etiquetas pedidas"); c.setAttribute("aria-label", "O que a vaga pede"); for (const t of pedidas) c.append(el("span", "etiqueta suave", t)); texto.append(c); }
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
      reg.fonte = reg.fonte || v.fonte || "";
      reg.publicada = reg.publicada || v.publicada || "";
      reg.prazo = reg.prazo || v.ia?.prazo || v.prazo || "";
      salvarRegistro(reg);
      abrirResultado(reg);
    });
    const nao = el("button", "link", "Não combina");
    nao.addEventListener("click", () => { salvarAjustes({ vagasOcultas: [...(ajustes().vagasOcultas || []), v.id].slice(-500) }); desenharVagasDoDia(); });
    acoes.append(ver, comparar, nao);
    li.append(topo, acoes, el("p", "fonte-dia", `Fonte: ${v.fonte}`));
    lista.append(li);
  }
  if (vagaDestacada) {
    const alvo = lista.querySelector(".vaga-dia.destacada");
    if (alvo) { alvo.scrollIntoView({ block: "center" }); alvo.querySelector("button, a")?.focus({ preventScroll: true }); }
    else avisar("Essa vaga não está mais na lista de hoje. Veja as outras abaixo.");
    vagaDestacada = null;
  }
  const mais = $("dia-mais");
  mais.hidden = visiveis.length <= limiteDia;
  mais.textContent = `Mostrar mais (${visiveis.length - limiteDia})`;
}
function desenharEditais(editais) {
  const lista = $("dia-lista");
  $("dia-resumo").textContent = `${editais.length} notícias recentes de vagas na cidade, concursos, seletivos, mestrado, especialização e bolsas. Abra para ler e conferir prazos e requisitos.`;
  const salvos = new Set(historico().map((h) => h.link));
  for (const e of editais.slice(0, limiteDia)) {
    const li = el("li", "vaga-dia");
    const topo = el("div", "vaga-topo");
    const texto = el("div");
    texto.append(el("span", "mini status-proposta", e.tipo), el("div", "titulo", e.titulo), el("div", "data", [e.fonte, e.publicada ? dataCurta(e.publicada) : ""].filter(Boolean).join(" · ")));
    if (e.prazo) texto.append(el("div", "prazo-dia", `Inscrições até ${dataCurta(e.prazo)}`));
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
      reg.fonte = reg.fonte || e.fonte || "";
      reg.prazo = reg.prazo || e.prazo || "";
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

/** Vagas do dia com 70% ou mais que a pessoa ainda não viu na lista. */
async function vagasNovasBoas() {
  const dados = await carregarVagasDoDia();
  const cvs = curriculos();
  if (!dados.vagas?.length || !cvs.length || !comparador) return [];
  const a = ajustes();
  const vistas = new Set(a.vagasVistas || []);
  return ranquearVagas(dados.vagas, cvs, comparador, { ocultas: a.vagasOcultas || [], jaComparadas: historico().map((h) => h.link) })
    .filter((v) => (v.nota ?? 0) >= 70 && !v.comparada && !vistas.has(v.id));
}
function marcarVistas(vagas) {
  const a = ajustes();
  const vistas = new Set(a.vagasVistas || []);
  const novas = vagas.map((v) => v.id).filter((id) => !vistas.has(id));
  if (novas.length) salvarAjustes({ vagasVistas: [...(a.vagasVistas || []), ...novas].slice(-1500) });
  $("faixa-vagas").hidden = true;
}
async function avisarVagasNovas() {
  const novas = await vagasNovasBoas();
  const faixa = $("faixa-vagas");
  faixa.hidden = !novas.length;
  if (!novas.length) return;
  faixa.textContent = `${novas.length === 1 ? "1 vaga nova" : `${novas.length} vagas novas`} com 70% ou mais de aderência ao seu currículo. Toque para ver.`;
  const a = ajustes();
  if (a.avisos && a.ultimoAvisoVagas !== hoje() && "Notification" in window && Notification.permission === "granted") {
    const corpo = novas.slice(0, 3).map((v) => `${v.nota}% · ${v.titulo}`).join("\n");
    try {
      const reg = await navigator.serviceWorker?.ready;
      if (reg?.showNotification) await reg.showNotification(`${novas.length} vagas novas para você`, { body: corpo, tag: "vagas", icon: "icone-192.png" });
      salvarAjustes({ ultimoAvisoVagas: hoje() });
    } catch { /* sem permissão para notificar */ }
  }
}
$("faixa-vagas").addEventListener("click", () => { filtroDia = "compativeis"; mostrar("historico"); });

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
    chip.addEventListener("click", () => {
      salvarAjustes({ busca: { ...buscaSalva(), contrato: c } });
      desenharBusca();
      $("busca-sites").scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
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
  // Sem termo digitado, usa a área do perfil (ou "vagas"), para os botões de tipo (Freelance, Estágio...) já mostrarem onde procurar.
  let termo = b.termo.trim();
  if (!termo) {
    const p = ajustes().perfil || {};
    termo = (p.area === "Outra" ? p.areaOutra : AREAS[p.area]) || "";
    caixa.append(el("p", "dica", termo ? `Buscando por "${termo}", da sua área. Digite acima para procurar outra coisa.` : "Digite o que procurar acima para resultados melhores. Enquanto isso, veja onde procurar:"));
    if (!termo) termo = b.contrato === "Freelance" ? "freelancer" : "vagas";
  }
  if (b.contrato) caixa.append(el("p", "rotulo-campo", `Onde procurar: ${b.contrato}`));
  for (const l of linksBusca(termo, b)) {
    const a = el("a", "site", /^(Programas|Cia |Senai|Senac|Radar|Empregare|Chamadas|Editais|SINE|SECTI|FAPEMA)/.test(l.site) ? l.site : `Abrir no ${l.site}`);
    a.href = l.url; a.target = "_blank"; a.rel = "noopener";
    caixa.append(a);
  }
}
["busca-termo", "busca-cidade"].forEach((id) => $(id).addEventListener("input", salvarBusca));
["busca-onde", "busca-uf", "busca-escolaridade"].forEach((id) => $(id).addEventListener("change", salvarBusca));

// ---------- o que o mercado pede ----------
let periodoMercado = "todas";
function desenharMercado() {
  // Cada vaga é conferida de novo com o currículo de hoje: o que a pessoa acrescentou já conta.
  const cvs = curriculos();
  const limite = Date.now() - 30 * 86400000;
  const todas = historico().map((h) => {
    const cv = cvs.find((c) => c.id === h.cvId) || cvs.find((c) => c.id === cvSelecionado());
    return cv ? { ...h, resultado: comparador.comparar(h.vaga, cv.texto) } : h;
  });
  const recentes = todas.filter((h) => new Date(h.data).getTime() >= limite);
  const m = agregarMercado(periodoMercado === "30" ? recentes : todas);
  $("cartao-mercado").hidden = todas.length < 2;
  if (todas.length < 2) return;
  const chips = $("mercado-periodo");
  chips.replaceChildren();
  for (const [id, nome] of [["todas", `Todas (${todas.length})`], ["30", `Últimos 30 dias (${recentes.length})`]]) {
    const c = el("button", `chip pequeno ${periodoMercado === id ? "ativo" : ""}`, nome);
    c.setAttribute("aria-pressed", String(periodoMercado === id));
    c.addEventListener("click", () => { periodoMercado = id; desenharMercado(); });
    chips.append(c);
  }
  if (m.total === 0) { $("mercado-resumo").textContent = "Nenhuma vaga comparada nos últimos 30 dias."; $("mercado-lista").replaceChildren(); $("mercado-prioridades").replaceChildren(); return; }
  $("mercado-resumo").textContent = `Soma das ${m.total} vagas que você comparou, conferidas com o seu currículo de hoje${m.media !== null ? ` (aderência média de ${m.media}% nos obrigatórios)` : ""}. Muda a cada vaga nova e quando você atualiza o currículo.`;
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
const IDIOMAS_CV = { pt: "Português", en: "Inglês", es: "Espanhol" };
/** Tradução guardada na vaga, se ainda vale para o texto atual do currículo. */
function traducaoValida(reg, cv, idioma = reg.idiomaCv) {
  if (reg.cvEn && !reg.cvTrad) reg.cvTrad = { en: reg.cvEn }; // versão anterior guardava só o inglês
  const t = reg.cvTrad?.[idioma];
  return t && t.base === cv ? t : null;
}
const chaveResumoIdioma = (idioma) => (idioma === "en" ? "resumoPdfEn" : idioma === "es" ? "resumoPdfEs" : "resumoPdf");
/** Estrutura do PDF no idioma escolhido para a vaga (português, ou inglês e espanhol se já traduzido). */
function inicianteNaVaga(reg, cv) {
  return modoIniciante({ nivel: ajustes().perfil?.nivel, texto: cv, vaga: reg?.vaga || "" });
}
function curriculoParaPdf(reg, cv, resumo) {
  const idioma = reg.idiomaCv;
  const t = idioma && idioma !== "pt" ? traducaoValida(reg, cv, idioma) : null;
  if (t) {
    const r = resumo ?? reg.textos?.[chaveResumoIdioma(idioma)] ?? t.resumo;
    return { estrutura: competenciasEmIngles(montarCurriculoAjustado({ texto: t.texto, resumo: r, resultado: reg.resultado, comparador }), t.competencias), extra: { idioma }, ingles: true };
  }
  const ia = reg.usarCvIA && reg.cvIA && reg.cvIA.base === cv ? reg.cvIA : null;
  const resumoIA = ia?.resumo && reg.textos?.resumoPdf === undefined ? ia.resumo : null;
  return { estrutura: montarCurriculoAjustado({ texto: ia ? ia.texto : cv, resumo: resumo ?? resumoIA ?? resumoPadrao(reg).texto, resultado: reg.resultado, comparador, iniciante: inicianteNaVaga(reg, cv) }), extra: {}, ingles: false };
}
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
function marcarDoc(registro, tipo) {
  registro.docs = { ...(registro.docs || {}), [tipo]: hoje(), ...(tipo === "curriculo" ? { modelo: MODELOS.find((m) => m.id === modeloAtual())?.nome || modeloAtual() } : {}) };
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
    const idiomaCv = reg.idiomaCv || "pt";
    const en = idiomaCv !== "pt" ? traducaoValida(reg, cv, idiomaCv) : null;
    const ingles = Boolean(en);
    const nomeIdioma = IDIOMAS_CV[idiomaCv].toLowerCase();
    const idiomas = el("div", "seletor");
    for (const [id, nomeI] of Object.entries(IDIOMAS_CV)) {
      const b = el("button", `chip pequeno ${idiomaCv === id ? "ativo" : ""}`, nomeI);
      b.addEventListener("click", () => { reg.idiomaCv = id; salvarRegistro(reg); abrirFerramenta("pdf"); });
      idiomas.append(b);
    }
    painel.append(el("p", "rotulo-campo", "Idioma do currículo"), idiomas);
    const idiomaVaga = idiomaDaVaga(reg.vaga);
    if (idiomaVaga !== "pt" && idiomaCv !== idiomaVaga) painel.append(el("p", "aviso", `Esta vaga está em ${IDIOMAS_CV[idiomaVaga].toLowerCase()}. Envie o currículo no mesmo idioma: toque em ${IDIOMAS_CV[idiomaVaga]}.`));
    if (idiomaCv !== "pt" && !en) {
      const caixa = el("div", "aviso");
      if (reg.cvTrad?.[idiomaCv] || (idiomaCv === "en" && reg.cvEn)) caixa.append(el("p", null, "Seu currículo mudou depois da tradução. Traduza de novo para ficar igual."));
      caixa.append(el("p", null, temIA()
        ? `A IA traduz o seu currículo e o resumo para o ${nomeIdioma}, sem acrescentar nada. Os títulos das seções e as competências também mudam de idioma.`
        : "Para traduzir, ligue a IA em Ajustes (Gemini, Groq e OpenRouter são gratuitos)."));
      if (temIA()) {
        const traduzir = el("button", "botao-principal pequeno", "Traduzir com IA");
        traduzir.addEventListener("click", async () => {
          const a = ajustes();
          traduzir.disabled = true; traduzir.textContent = "Traduzindo...";
          const nomesComp = [...reg.resultado.obrigatoriosAtendidos, ...reg.resultado.desejaveisAtendidos, ...reg.resultado.outrasDoCurriculo];
          try {
            const t = await traduzirCurriculoComIA({ provedor: a.provedor, reserva: reservaIA(a), chave: a.chave, modelo: a.modelo, curriculo: cv, resumo: reg.textos?.resumoPdf ?? padrao.texto, competencias: nomesComp, idioma: idiomaCv });
            reg.cvTrad = { ...(reg.cvTrad || {}), [idiomaCv]: { base: cv, texto: t.texto, competencias: t.competencias, resumo: t.resumo } };
            delete reg.cvEn;
            if (reg.textos?.[chaveResumoIdioma(idiomaCv)]) delete reg.textos[chaveResumoIdioma(idiomaCv)];
            salvarRegistro(reg);
            avisar("Currículo traduzido. Confira a prévia antes de enviar.");
            abrirFerramenta("pdf");
          } catch (erro) { avisar(erro instanceof TypeError ? "Sem conexão com a IA" : erro.message); traduzir.disabled = false; traduzir.textContent = "Traduzir com IA"; }
        });
        caixa.append(traduzir);
      }
      painel.append(caixa);
      return;
    }
    const escolha = el("div", "galeria");
    for (const m of MODELOS) {
      const c = el("button", `cartao-modelo ${modeloAtual() === m.id ? "ativo" : ""}`);
      const img = el("img"); img.src = `modelos/${m.id}.png`; img.alt = `Modelo ${m.nome}`; img.loading = "lazy";
      c.append(img, el("span", null, m.nome), el("span", `leitura leitura-${m.ats === "bom" ? "bom" : "otimo"}`, `ATS: ${m.ats}`));
      c.title = m.ats === "bom" ? "Duas colunas: a maioria dos sistemas lê bem, alguns misturam a ordem. Para Gupy, prefira os de uma coluna." : "Uma coluna: leitura segura pelos sistemas de recrutamento.";
      c.addEventListener("click", () => { salvarAjustes({ modelo_cv: m.id }); abrirFerramenta("pdf"); });
      escolha.append(c);
    }
    painel.append(el("p", "rotulo-campo", "Modelo (fica salvo para os próximos)"), escolha);
    const deteccao = detectarATS(reg.link, reg.vaga);
    const sistema = deteccao.nome;
    if (sistema && deteccao.dicas.length) {
      const dicas = el("details", "dicas-sistema");
      dicas.append(el("summary", null, `Como a ${sistema} lê o currículo`));
      const ul = el("ul", "lista-dicas");
      for (const d of deteccao.dicas) ul.append(el("li", null, d));
      dicas.append(ul);
      painel.append(dicas);
    }
    if (sistema && MODELOS.find((m) => m.id === modeloAtual())?.ats === "bom") painel.append(el("p", "aviso", `Esta vaga é pela ${sistema}. O modelo escolhido tem duas colunas; para o sistema ler na ordem certa, prefira Destaque, Moderno, Elegante ou ATS simples.`));
    if (inicianteNaVaga(reg, cv)) painel.append(el("p", "dica", "Modo estágio e primeiro emprego: Formação, Projetos e Cursos aparecem antes da Experiência, porque é o que mais conta agora."));
    const caixaPrevia = el("div", "previa");
    const chaveResumo = chaveResumoIdioma(ingles ? idiomaCv : "pt");
    const resumoInicial = ingles ? (reg.textos?.[chaveResumo] ?? en.resumo) : padrao.texto;
    const campo = el("label", "campo", ingles ? `Resumo profissional em ${nomeIdioma} (vai no topo do PDF)` : "Resumo profissional que vai no topo do PDF");
    const area = el("textarea");
    const atualizarPrevia = () => { const p = curriculoParaPdf(reg, cv, area.value); previa(caixaPrevia, p.estrutura, modeloAtual(), p.extra); };
    const estilo = el("details", "estilo-painel");
    estilo.append(el("summary", null, "Cor, fonte, espaçamento e foto"));
    const caixaEstilo = el("div");
    desenharEstilo(caixaEstilo, atualizarPrevia);
    estilo.append(caixaEstilo);
    painel.append(estilo);
    area.rows = 5;
    area.value = resumoInicial;
    area.addEventListener("change", () => guardarTexto(reg, chaveResumo, area.value));
    campo.append(area);
    if (padrao.origem && !ingles) campo.append(el("span", "origem", padrao.origem));
    const estrutura = curriculoParaPdf(reg, cv, "").estrutura;
    area.addEventListener("change", atualizarPrevia);
    painel.append(campo, el("p", "dica", ingles
      ? "Tradução feita pela IA a partir do seu currículo, sem acrescentar nada. Leia com atenção: cargos e cursos traduzidos são os pontos que mais pedem revisão."
      : "As competências pedidas pela vaga que você tem vêm primeiro. Experiência, formação e projetos ficam como estão no seu currículo."));
    painel.append(caixaPrevia);
    atualizarPrevia();
    if (estrutura.semTitulos) painel.append(el("p", "aviso", "Não encontrei títulos de seção no seu currículo (como Experiência ou Formação). O PDF vai ter o texto na ordem original."));
    botao("Gerar PDF", "botao-principal pequeno", async (e) => {
      e.target.disabled = true; e.target.textContent = "Gerando...";
      try { const p = curriculoParaPdf(reg, cv, area.value); await gerarPdf(p.estrutura, reg.titulo, modeloAtual(), p.extra); marcarDoc(reg, "curriculo"); avisar("PDF pronto"); }
      catch (erro) { console.error(erro); avisar(navigator.onLine ? "Não consegui gerar o PDF" : "Sem internet, o gerador de PDF só funciona se já foi usado antes"); }
      finally { e.target.disabled = false; e.target.textContent = "Gerar PDF"; }
    });
    botao("Baixar em Word", "botao-secundario pequeno", () => {
      try { baixarArquivo(arquivoDocx(reg, cv, area.value)); marcarDoc(reg, "curriculo"); avisar("Currículo em Word baixado"); }
      catch (erro) { console.error(erro); avisar("Não consegui gerar o arquivo do Word"); }
    });
    if (ingles) botao("Traduzir de novo", "link", () => { if (reg.cvTrad) delete reg.cvTrad[idiomaCv]; delete reg.cvEn; salvarRegistro(reg); abrirFerramenta("pdf"); });
    painel.append(botoes);
    return;
  }

  if (tipo === "proposta") {
    desenharProposta(painel, reg);
    return;
  }
  if (tipo === "formulario") {
    const cvAtual = curriculos().find((c) => c.id === reg.cvId);
    const modelos = respostasModelo({ cvTexto: cv, competencias: [...reg.resultado.obrigatoriosAtendidos, ...reg.resultado.desejaveisAtendidos, ...reg.resultado.outrasDoCurriculo] });
    const salvas = ajustes().respostas || {};
    const faixa = faixaSalarial(reg.titulo, [...historico().map((h) => ({ titulo: h.titulo, salario: h.dados?.salario })), ...((vagasDoDia?.vagas || []).map((v) => ({ titulo: v.titulo, salario: extrairDados(`${v.titulo}\n${v.descricao || ""}`).salario })))]);
    const pretensao = textoPretensao(faixa, ajustes().referencia, real);
    const empresa = el("label", "campo", "Empresa");
    const inEmpresa = el("input");
    inEmpresa.value = reg.empresa ?? empresaDaVaga(reg.vaga);
    inEmpresa.placeholder = "Nome da empresa, para as respostas";
    inEmpresa.addEventListener("change", () => { reg.empresa = inEmpresa.value.trim(); salvarRegistro(reg); abrirFerramenta("formulario"); });
    empresa.append(inEmpresa);
    painel.append(el("p", "dica", "Respostas para as perguntas que quase todo formulário faz. Edite uma vez: o app guarda e troca o cargo e a empresa a cada vaga. Complete o que estiver entre colchetes."), empresa);
    const caixaFaixa = el("div", "faixa-salarial");
    if (faixa) caixaFaixa.append(el("strong", null, `Faixa nas vagas ${faixa.parecidas ? "parecidas" : "que você viu"}: ${real(faixa.minimo)} a ${real(faixa.maximo)}`), el("span", null, ` · mediana ${real(faixa.mediana)} · ${faixa.n} vagas com salário`));
    else caixaFaixa.append(el("span", null, ajustes().referencia ? `Pretensão a partir do seu salário de referência (${real(ajustes().referencia)}). Quanto mais vagas com salário você comparar, melhor a faixa.` : "Ainda não há vagas com salário suficientes para sugerir uma faixa. Coloque seu salário de referência em Ajustes."));
    painel.append(caixaFaixa);
    const dadosVaga = { cargo: reg.titulo, empresa: inEmpresa.value.trim(), pretensao };
    // Campos curtos que todo formulário pede: um toque copia, e você cola no site da vaga.
    const rapidos = dadosDeContato(cv);
    if (rapidos.length) {
      const caixa = el("div", "dados-rapidos");
      caixa.append(el("p", "rotulo-campo", "Toque para copiar e cole no formulário da vaga"));
      const linha = el("div", "chips-copiar");
      for (const d of rapidos) {
        const b = el("button", "chip-copiar");
        b.append(el("span", "rotulo", d.rotulo), el("span", "valor", d.valor));
        b.addEventListener("click", () => copiar(d.valor, `${d.rotulo} copiado`));
        linha.append(b);
      }
      caixa.append(linha);
      painel.append(caixa);
    }
    const copiarTodas = el("button", "botao-secundario pequeno", "Copiar todas as respostas");
    copiarTodas.addEventListener("click", () => {
      const texto = PERGUNTAS_FORMULARIO.map((q) => `${q.pergunta}\n${preencherResposta(salvas[q.id] ?? modelos[q.id], dadosVaga)}`).join("\n\n");
      copiar(texto, "Respostas copiadas: cole num bloco de notas e vá pegando cada uma");
    });
    painel.append(copiarTodas);
    for (const q of PERGUNTAS_FORMULARIO) {
      const bloco = el("details", "pergunta");
      bloco.append(el("summary", null, q.pergunta));
      const area = el("textarea");
      area.rows = 4;
      area.setAttribute("aria-label", `Resposta para: ${q.pergunta}`);
      area.value = salvas[q.id] ?? modelos[q.id];
      const pronta = el("p", "texto-sugestao");
      const atualizar = () => { pronta.textContent = preencherResposta(area.value, dadosVaga); };
      area.addEventListener("input", atualizar);
      area.addEventListener("change", () => salvarAjustes({ respostas: { ...(ajustes().respostas || {}), [q.id]: area.value } }));
      atualizar();
      const copiarB = el("button", "botao-principal pequeno", "Copiar para esta vaga");
      copiarB.addEventListener("click", () => {
        if (/\[[^\]]+\]/.test(pronta.textContent)) avisar("Ainda há partes entre colchetes para completar");
        copiar(pronta.textContent, "Resposta copiada");
      });
      const voltar = el("button", "link", "Voltar ao modelo");
      voltar.addEventListener("click", () => { area.value = modelos[q.id]; atualizar(); const r = { ...(ajustes().respostas || {}) }; delete r[q.id]; salvarAjustes({ respostas: r }); });
      const acoesQ = el("div", "acoes-painel");
      acoesQ.append(copiarB, voltar);
      bloco.append(el("p", "rotulo-campo", "Sua resposta (vale para todas as vagas)"), area, el("p", "rotulo-campo", "Como fica para esta vaga"), pronta, acoesQ);
      painel.append(bloco);
    }
    if (!cvAtual) painel.append(el("p", "aviso", "Salve o currículo para as respostas usarem as suas competências."));
    return;
  }

  if (tipo === "mensagem" || tipo === "carta") {
    const empresa = reg.empresa ?? empresaDaVaga(reg.vaga);
    const modelo = () => (tipo === "mensagem" ? montarMensagem(base) : montarCarta({ ...base, empresa, resumo: montarResumo(reg.resultado, comparador, reg.titulo) }));
    const area = el("textarea", "texto-longo");
    area.setAttribute("aria-label", tipo === "mensagem" ? "Mensagem para o recrutador" : "Carta de apresentação");
    area.rows = tipo === "mensagem" ? 8 : 14;
    area.value = reg.textos?.[tipo] ?? modelo();
    const conferencia = el("div", "conferencia-carta");
    const conferir = () => {
      conferencia.replaceChildren();
      if (tipo !== "carta") return;
      const c = conferirCarta(area.value, cv, comparador);
      if (c.citadas.length) conferencia.append(el("p", "aviso", `A carta cita ${c.citadas.join(", ")}, que não ${c.citadas.length > 1 ? "aparecem" : "aparece"} no seu currículo. Se for algo que você ainda estuda, deixe claro; se não, tire antes de enviar.`));
      if (c.colchetes.length) conferencia.append(el("p", "aviso", `Complete antes de enviar: ${c.colchetes.join(", ")}.`));
    };
    area.addEventListener("change", () => { guardarTexto(reg, tipo, area.value); conferir(); });
    if (tipo === "carta") {
      const campoEmpresa = el("label", "campo", "Empresa");
      const inEmpresa = el("input");
      inEmpresa.value = empresa;
      inEmpresa.placeholder = "Nome da empresa, para a carta";
      inEmpresa.addEventListener("change", () => {
        reg.empresa = inEmpresa.value.trim(); salvarRegistro(reg);
        if (reg.textos?.carta === undefined) abrirFerramenta("carta");
        else avisar("Empresa salva. Toque em Voltar ao modelo para refazer a carta com ela.");
      });
      campoEmpresa.append(inEmpresa);
      painel.append(campoEmpresa);
    }
    painel.append(area, conferencia);
    conferir();
    botao("Copiar", "botao-principal pequeno", () => { copiar(area.value, "Texto copiado"); marcarDoc(reg, tipo); });
    if (tipo === "carta") {
      botao("Baixar em Word", "botao-secundario pequeno", () => { guardarTexto(reg, "carta", area.value); baixarArquivo(arquivoCarta(reg, cv)); marcarDoc(reg, "carta"); avisar("Carta em Word baixada"); });
    }
    if (temIA()) {
      botao("Escrever com IA", "botao-secundario pequeno", async (e) => {
        const a = ajustes();
        e.target.disabled = true; e.target.textContent = "Escrevendo...";
        try { area.value = await escreverComIA({ tipo, provedor: a.provedor, reserva: reservaIA(a), chave: a.chave, modelo: a.modelo, vaga: reg.vaga, curriculo: cv }); guardarTexto(reg, tipo, area.value); conferir(); avisar("Confira o texto antes de enviar"); }
        catch (erro) { avisar(erro instanceof TypeError ? "Sem conexão com a IA" : erro.message); }
        finally { e.target.disabled = false; e.target.textContent = "Escrever com IA"; }
      });
    }
    botao("Voltar ao modelo", "link", () => { area.value = modelo(); guardarTexto(reg, tipo, area.value); });
    painel.append(botoes);
    if (tipo === "mensagem") painel.append(el("p", "dica", "Envie você mesma, pelo LinkedIn ou pelo e-mail do recrutador."));
    else painel.append(el("p", "dica", "Quando a vaga pede o currículo por e-mail, a carta pode ir no corpo do e-mail: escolha isso no Candidatar-se."));
    return;
  }

  // entrevista
  const perguntas = reg.perguntasIA || perguntasEntrevista({ ...base, iniciante: inicianteNaVaga(reg, cv) });
  const respostas = reg.respostas || {};
  desenharPreparo(painel, reg);
  desenharTestePerfil(painel);
  const simulado = el("button", "botao-principal pequeno", "Começar simulado (2 min por pergunta)");
  simulado.addEventListener("click", () => abrirSimulado(reg, perguntas, () => abrirFerramenta("entrevista")));
  painel.append(simulado);
  painel.append(el("p", "dica", reg.perguntasIA ? "Perguntas criadas pela IA para esta vaga." : "Perguntas prováveis, a partir dos requisitos da vaga. Escreva ou fale sua resposta e peça a avaliação."));
  for (const q of perguntas) {
    const bloco = el("details", "pergunta");
    const resumo = el("summary", null, q.pergunta);
    if (respostas[q.pergunta]) resumo.append(el("span", "selo bom", "respondida"));
    bloco.append(resumo);
    if (q.dica) bloco.append(el("p", "dica", q.dica));
    const area = el("textarea");
    area.rows = 4;
    area.placeholder = "Sua resposta, em primeira pessoa: eu fiz, eu desenvolvi...";
    area.setAttribute("aria-label", `Sua resposta: ${q.pergunta}`);
    area.value = respostas[q.pergunta] || "";
    area.addEventListener("change", () => { reg.respostas = { ...(reg.respostas || {}), [q.pergunta]: area.value }; salvarRegistro(reg); });
    const retorno = el("div", "retorno-treino");
    const acoesQ = el("div", "acoes-painel");
    const salvarResposta = () => { reg.respostas = { ...(reg.respostas || {}), [q.pergunta]: area.value }; salvarRegistro(reg); };
    const Reconhecer = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (Reconhecer) {
      const falar = el("button", "botao-secundario pequeno", "Responder falando");
      let ouvindo = null;
      falar.addEventListener("click", () => {
        if (ouvindo) { ouvindo.stop(); return; }
        const rec = new Reconhecer();
        rec.lang = "pt-BR"; rec.continuous = true; rec.interimResults = false;
        const antes = area.value.trim();
        let falado = "";
        rec.onresult = (ev) => { for (let i = ev.resultIndex; i < ev.results.length; i += 1) if (ev.results[i].isFinal) falado += `${ev.results[i][0].transcript} `; area.value = `${antes ? `${antes} ` : ""}${falado}`.trim(); };
        rec.onend = () => { ouvindo = null; falar.textContent = "Responder falando"; falar.classList.remove("gravando"); salvarResposta(); };
        rec.onerror = (ev) => avisar(ev.error === "not-allowed" ? "Libere o microfone para o app" : "Não consegui ouvir. Tente de novo.");
        rec.start();
        ouvindo = rec;
        falar.textContent = "Parar"; falar.classList.add("gravando");
        avisar("Pode falar. Toque em Parar quando terminar.");
      });
      acoesQ.append(falar);
    }
    const avaliar = el("button", "botao-secundario pequeno", "Avaliar resposta");
    avaliar.addEventListener("click", () => {
      salvarResposta();
      const r = avaliarResposta(area.value);
      retorno.replaceChildren(el("p", "nota-treino", `Nota ${r.nota} de 100 · ${r.palavras} palavras`));
      const ul = el("ul", "checklist");
      for (const i of r.itens) ul.append(el("li", i.ok ? "ok" : "falta", i.texto));
      retorno.append(ul);
    });
    acoesQ.append(avaliar);
    if (temIA()) {
      const ia = el("button", "botao-secundario pequeno", "Retorno da IA");
      ia.addEventListener("click", async () => {
        if (area.value.trim().length < 20) { avisar("Escreva ou fale a sua resposta primeiro"); return; }
        salvarResposta();
        const a = ajustes();
        ia.disabled = true; ia.textContent = "Avaliando...";
        try {
          const v = await avaliarRespostaComIA({ provedor: a.provedor, reserva: reservaIA(a), chave: a.chave, modelo: a.modelo, pergunta: q.pergunta, resposta: area.value, vaga: reg.vaga, curriculo: cv });
          retorno.replaceChildren();
          if (v.fortes.length) { retorno.append(el("h4", null, "Pontos fortes")); const u = el("ul", "checklist"); v.fortes.forEach((t) => u.append(el("li", "ok", t))); retorno.append(u); }
          if (v.melhorar.length) { retorno.append(el("h4", null, "Para melhorar")); const u = el("ul", "checklist"); v.melhorar.forEach((t) => u.append(el("li", "falta", t))); retorno.append(u); }
          if (v.sugestao) {
            retorno.append(el("h4", null, "Versão sugerida (complete o que estiver entre colchetes)"), el("p", "texto-sugestao", v.sugestao));
            const usar = el("button", "link", "Usar esta versão");
            usar.addEventListener("click", () => { area.value = v.sugestao; salvarResposta(); avisar("Resposta trocada. Treine em voz alta."); });
            retorno.append(usar);
          }
        } catch (erro) { avisar(erro instanceof TypeError ? "Sem conexão com a IA" : erro.message); }
        finally { ia.disabled = false; ia.textContent = "Retorno da IA"; }
      });
      acoesQ.append(ia);
    }
    bloco.append(area, acoesQ, retorno);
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
  linha("Títulos das seções", escolha(e.idioma, [["pt", "Em português"], ["en", "Em inglês (o texto continua como está)"], ["es", "Em espanhol (o texto continua como está)"]], "idioma"));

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
async function previa(alvo, cv, modelo, extra = {}) {
  alvo.replaceChildren(el("p", "carregando", "Montando a prévia..."));
  try {
    const JsPDF = await carregarJsPDF();
    const doc = await montarPdf(JsPDF, cv, modelo, lerFonte, { ...estiloAtual(), ...extra });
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
/** O PDF do currículo como arquivo, para baixar ou enviar direto (e-mail, WhatsApp, Drive). */
async function arquivoPdf(cv, tituloVaga, modelo = "moderno", extra = {}) {
  const JsPDF = await carregarJsPDF();
  const doc = await montarPdf(JsPDF, cv, modelo, lerFonte, { ...estiloAtual(), ...extra });
  const limpar = (t) => (t || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40);
  return new File([doc.output("blob")], `Curriculo_${limpar(cv.nome)}_${limpar(tituloVaga)}.pdf`, { type: "application/pdf" });
}
const limparNome = (t) => (t || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40);
/** Currículo em Word, com a mesma estrutura e o mesmo idioma do PDF desta vaga. */
function arquivoDocx(reg, cv, resumo = null) {
  const p = curriculoParaPdf(reg, cv, resumo);
  const idioma = p.extra.idioma || estiloAtual().idioma;
  const estrutura = { ...p.estrutura, secoes: p.estrutura.secoes.map((s) => ({ ...s, titulo: tituloNoIdioma(s.titulo, idioma) })) };
  return new File([curriculoDocx(estrutura, { cor: estiloAtual().cor })], `Curriculo_${limparNome(estrutura.nome)}_${limparNome(reg.titulo)}.docx`, { type: TIPO_DOCX });
}
function textoDaCarta(reg, cv) {
  return reg.textos?.carta ?? montarCarta({ titulo: reg.titulo, nome: nomeDoCurriculo(cv), resultado: reg.resultado, comparador, empresa: reg.empresa ?? empresaDaVaga(reg.vaga), resumo: montarResumo(reg.resultado, comparador, reg.titulo) });
}
function arquivoCarta(reg, cv) {
  const nome = nomeDoCurriculo(cv);
  return new File([cartaDocx(textoDaCarta(reg, cv), { nome, cor: estiloAtual().cor })], `Carta_${limparNome(nome)}_${limparNome(reg.titulo)}.docx`, { type: TIPO_DOCX });
}
function baixarArquivo(arquivo) {
  const a = el("a");
  a.href = URL.createObjectURL(arquivo);
  a.download = arquivo.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
async function gerarPdf(cv, tituloVaga, modelo = "moderno", extra = {}) {
  baixarArquivo(await arquivoPdf(cv, tituloVaga, modelo, extra));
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
  $("tema").value = a.tema || "";
  desenharPerfil();
  $("avisos-ativos").checked = Boolean(a.avisos) && "Notification" in window && Notification.permission === "granted";
  $("avisos-estado").textContent = !("Notification" in window) ? "Este navegador não mostra avisos. Os lembretes continuam aparecendo dentro do app."
    : Notification.permission === "denied" ? "Os avisos estão bloqueados para este site. Libere nas configurações do navegador." : "";
  $("ultima-copia").textContent = a.ultimaCopia ? `Última cópia: ${new Date(a.ultimaCopia).toLocaleString("pt-BR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}.` : "Você ainda não salvou nenhuma cópia.";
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
function aplicarTema(tema) {
  if (tema) document.documentElement.dataset.tema = tema; else delete document.documentElement.dataset.tema;
  const escuro = tema === "escuro" || (!tema && window.matchMedia?.("(prefers-color-scheme: dark)").matches);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", escuro ? "#0f1a20" : "#1f4e63");
}
$("tema").addEventListener("change", () => { salvarAjustes({ tema: $("tema").value }); aplicarTema($("tema").value); });
window.matchMedia?.("(prefers-color-scheme: dark)").addEventListener?.("change", () => aplicarTema(ajustes().tema || ""));
$("avisos-ativos").addEventListener("change", async () => {
  if (!$("avisos-ativos").checked) { salvarAjustes({ avisos: false }); return; }
  if (!("Notification" in window)) { $("avisos-ativos").checked = false; return; }
  const permissao = await Notification.requestPermission();
  salvarAjustes({ avisos: permissao === "granted", ultimoAviso: null });
  desenharAjustes();
  if (permissao === "granted") { avisar("Avisos ligados"); notificar(urgentes()); }
});
$("ia-chave").addEventListener("focus", () => { if ($("ia-chave").value.startsWith("•")) $("ia-chave").value = ""; });
const PROVEDORES = {
  gemini: { site: "aistudio.google.com/apikey", url: "https://aistudio.google.com/apikey", empresa: "o Google", extra: ". Ela fica guardada só neste aparelho.", aviso: "No plano gratuito, o Google pode usar o conteúdo para melhorar os produtos dele." },
  groq: { site: "console.groq.com/keys", url: "https://console.groq.com/keys", empresa: "a Groq", extra: ". Plano gratuito, sem cartão, com limite de pedidos por dia. A chave fica guardada só neste aparelho.", aviso: "O plano gratuito tem limite de pedidos por minuto e por dia; passando dele, o app tenta a outra IA salva." },
  claude: { site: "console.anthropic.com", url: "https://console.anthropic.com/settings/keys", empresa: "a Anthropic", extra: ". A API do Claude é paga por uso: é preciso colocar créditos na conta. A chave fica guardada só neste aparelho.", aviso: "Cada análise gasta um pouco dos créditos da sua conta." },
  openai: { site: "platform.openai.com/api-keys", url: "https://platform.openai.com/api-keys", empresa: "a OpenAI", extra: ". A API do ChatGPT é paga por uso e separada da assinatura do ChatGPT: é preciso colocar créditos na conta. A chave fica guardada só neste aparelho.", aviso: "Cada análise gasta um pouco dos créditos da sua conta." },
  openrouter: { site: "openrouter.ai/keys", url: "https://openrouter.ai/keys", empresa: "o OpenRouter (que repassa para o modelo gratuito escolhido)", extra: ". Os modelos gratuitos não pedem cartão, com limite de cerca de 50 pedidos por dia. A chave fica guardada só neste aparelho.", aviso: "O modelo \"openrouter/free\" escolhe sozinho um modelo gratuito; a qualidade varia, por isso é melhor como reserva." },
};
// Passo a passo para quem nunca criou uma chave: o app é público, então cada pessoa usa a própria (grátis no Gemini e na Groq).
const PASSOS_CHAVE = {
  gemini: ["Abra o link acima e entre com a sua conta Google (a mesma do Gmail).", "Toque em \"Criar chave de API\" (Create API key).", "Copie a chave e cole no campo Chave da API, acima.", "Marque \"Usar IA nas comparações\". Pronto: é grátis, sem cartão."],
  groq: ["Abra o link acima e entre com Google ou e-mail.", "Toque em \"Create API Key\" e dê um nome, por exemplo: app de vagas.", "Copie a chave na hora (ela só aparece uma vez) e cole no campo acima.", "Marque \"Usar IA nas comparações\". É grátis, sem cartão."],
  openrouter: ["Abra o link acima e entre com Google ou e-mail.", "Toque em \"Create Key\".", "Copie e cole no campo acima. Use como segunda opção, se o Gemini ou a Groq falharem."],
  claude: ["Abra o link acima e crie a conta.", "Coloque créditos em Billing (é pago por uso).", "Crie a chave em API Keys e cole acima."],
  openai: ["Abra o link acima e crie a conta (é diferente da assinatura do ChatGPT).", "Coloque créditos em Billing (é pago por uso).", "Crie a chave e cole acima."],
};
const NOMES_IA = { gemini: "Gemini", groq: "Groq", claude: "Claude", openai: "ChatGPT", openrouter: "OpenRouter" };
function desenharProvedor(p) {
  const info = PROVEDORES[p] || PROVEDORES.gemini;
  const link = el("a", null, info.site);
  link.href = info.url; link.target = "_blank"; link.rel = "noopener";
  $("ia-onde-criar").replaceChildren("Crie a chave em ", link, info.extra);
  const passos = PASSOS_CHAVE[p] || PASSOS_CHAVE.gemini;
  $("ia-passos").replaceChildren(...passos.map((t) => el("li", null, t)));
  const a = ajustes();
  const salvas = Object.keys(a.chaves).filter((k) => a.chaves[k]).map((k) => NOMES_IA[k] || k);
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
    ? `IA ligada: a vaga e o currículo, sem contatos, vão para ${{ claude: "a Anthropic (Claude)", groq: "a Groq", gemini: "o Google Gemini", openai: "a OpenAI (ChatGPT)", openrouter: "o OpenRouter" }[a.provedor] || "o Google Gemini"}. Desligue em Ajustes.`
    : "A comparação é feita no seu aparelho. Nenhum texto é enviado para a internet.";
}

function arquivoDeCopia() {
  const { chave, chaves, modelo, ...semChave } = ajustes();
  const dados = { app: "vaga-x-curriculo", versao: 3, exportado: new Date().toISOString(), curriculos: curriculos(), historico: historico(), ajustes: semChave };
  return new File([JSON.stringify(dados, null, 1)], `vaga-x-curriculo-${hoje()}.json`, { type: "application/json" });
}
function baixarCopia() {
  const arquivo = arquivoDeCopia();
  const a = el("a");
  a.href = URL.createObjectURL(arquivo);
  a.download = arquivo.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  salvarAjustes({ ultimaCopia: new Date().toISOString() });
}
$("exportar").addEventListener("click", baixarCopia);
$("enviar-copia").addEventListener("click", async () => {
  const arquivo = arquivoDeCopia();
  if (navigator.canShare?.({ files: [arquivo] })) {
    try {
      await navigator.share({ files: [arquivo], title: "Cópia do Vaga x Currículo" });
      salvarAjustes({ ultimaCopia: new Date().toISOString() });
      desenharAjustes();
    } catch (erro) { if (erro.name !== "AbortError") avisar("Não consegui enviar. Use Salvar cópia."); }
    return;
  }
  baixarCopia();
  avisar("Arquivo salvo. Envie para o Drive ou para o outro aparelho.");
  desenharAjustes();
});
$("importar").addEventListener("change", async (e) => {
  const arquivo = e.target.files[0];
  e.target.value = "";
  if (!arquivo) return;
  try {
    const dados = JSON.parse(await arquivo.text());
    if (dados.app !== "vaga-x-curriculo") throw new Error();
    if (!confirm("Juntar esta cópia com o que está neste aparelho? De cada vaga e currículo, fica a versão mais nova.")) return;
    const cvs = juntarListas(curriculos(), dados.curriculos || []);
    guardar.gravar(K.curriculos, cvs.lista);
    const hs = juntarListas(historico(), dados.historico || []);
    guardar.gravar(K.historico, hs.lista.sort((a, b) => b.id - a.id));
    const { chave: _c, chaves: _cs, ultimoAviso: _u, ...restaurar } = dados.ajustes || {};
    const locais = ajustes();
    salvarAjustes({ ...restaurar, linkedin: locais.linkedin?.titulo || locais.linkedin?.sobre ? locais.linkedin : restaurar.linkedin });
    selecionarCv(cvSelecionado() && curriculos().some((c) => c.id === cvSelecionado()) ? cvSelecionado() : curriculos()[0]?.id ?? null);
    desenharAjustes();
    const n = (q, um, varios) => `${q} ${q === 1 ? um : varios}`;
    avisar(`Cópia juntada: ${n(hs.novos, "vaga nova", "vagas novas")}, ${n(hs.atualizados, "atualizada", "atualizadas")}, ${n(cvs.novos + cvs.atualizados, "currículo", "currículos")}`);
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

// ---------- favorito que salva a vaga de qualquer site ----------
function codigoDoFavorito() {
  const base = `${location.origin}${location.pathname.replace(/index\.html$/, "")}`;
  return `javascript:(()=>{var s=String(getSelection()).trim(),t=(s.length>200?s:document.body.innerText).replace(/\\n{3,}/g,'\\n\\n').slice(0,12000);window.open('${base}#text='+encodeURIComponent(document.title+'\\n'+t)+'&url='+encodeURIComponent(location.href),'_blank')})()`;
}
$("favorito").href = codigoDoFavorito();
$("favorito").addEventListener("click", (e) => { e.preventDefault(); avisar("Arraste este botão para a barra de favoritos. No celular, use Copiar o código."); });
$("copiar-favorito").addEventListener("click", () => copiar(codigoDoFavorito(), "Código copiado. Cole no endereço de um favorito."));
window.addEventListener("hashchange", lerCompartilhado);

// ---------- aviso de vagas novas fora do app (ntfy, grátis e sem servidor próprio) ----------
fetch("busca-vagas.json").then((r) => (r.ok ? r.json() : null)).then((cfg) => {
  const topico = cfg?.ntfy?.ativo !== false && cfg?.ntfy?.topico;
  if (!topico) return;
  $("ntfy-topico").textContent = topico;
  $("ntfy-abrir").href = `https://ntfy.sh/${encodeURIComponent(topico)}`;
  $("ntfy-copiar").addEventListener("click", () => copiar(topico, "Tópico copiado. Cole no app ntfy."));
  $("avisos-fora").hidden = false;
}).catch(() => {});

// ---------- início ----------
(async () => {
  comparador = new Comparador(await fetch("catalogo.json").then((r) => r.json()));
  iniciarPerfil({ obterComparador: () => comparador, carregarVagasDoDia });
  iniciarMontagem({
    aoMontar: (texto, nome) => {
      const atualTexto = $("curriculo").value.trim();
      // Vira uma versão nova; se o campo já tiver outro currículo, ele continua salvo na versão dele.
      if (atualTexto) salvarCurriculoAtual();
      selecionarCv(null);
      $("curriculo").value = texto;
      $("cv-nome").value = nome.slice(0, 40);
      salvarCurriculoAtual();
      $("curriculo").scrollIntoView({ behavior: "smooth", block: "center" });
      avisar("Currículo montado e salvo. Confira o texto e compare com uma vaga.");
    },
  });
  // No iPhone, o compartilhar do Safari não manda a vaga para apps instalados pelo navegador.
  $("dica-iphone").hidden = !(/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
  // Versão anterior guardava um currículo só: vira o primeiro da lista.
  const antigo = guardar.ler(K.antigo, "");
  if (antigo && !curriculos().length) { guardar.gravar(K.curriculos, [{ id: "cv1", nome: "Meu currículo", texto: antigo }]); guardar.gravar(K.cvAtual, "cv1"); }
  guardar.apagar(K.antigo);
  const lista = curriculos();
  const id = lista.some((c) => c.id === cvSelecionado()) ? cvSelecionado() : lista[0]?.id ?? null;
  selecionarCv(id);
  lerCompartilhado();
  abrirAtalho();
  saudar();
  if (!ajustes().perfil && !curriculos().length && !historico().length && !$("vaga").value.trim()) abrirPrimeiroAcesso();
  desenharBusca();
  aplicarTema(ajustes().tema || "");
  desenharLembretes();
  atualizarPrivacidade();
  avisarVagasNovas();
})();

// ---------- comparar propostas CLT x PJ ----------
const CHAVE_PROPOSTA = "vxc.proposta";
function desenharProposta(painel, reg) {
  let salvo = {};
  try { salvo = JSON.parse(localStorage.getItem(CHAVE_PROPOSTA) || "{}"); } catch { salvo = {}; }
  const daVaga = reg?.dados?.salario?.minimo || extrairDados(reg?.vaga || "").salario?.minimo || 0;
  const v = { bruto: daVaga || salvo.bruto || 3000, beneficios: salvo.beneficios ?? 0, dependentes: salvo.dependentes ?? 0, faturamento: salvo.faturamento || Math.round((daVaga || 3000) * 1.5), aliquota: salvo.aliquota ?? 6, contador: salvo.contador ?? 250, proLabore: salvo.proLabore ?? 28, meses: salvo.meses ?? 12 };
  painel.append(el("p", "dica", `Conta aproximada com as tabelas de ${TABELAS.ano} do INSS e do Imposto de Renda (isenção até R$ 5 mil). Não é consultoria: confirme com um contador antes de decidir.`));
  if (daVaga) painel.append(el("p", "dica", `O salário CLT veio da vaga: ${real(daVaga)}. Troque se a proposta for outra.`));
  const grade = el("div", "proposta-grade");
  const campo = (lado, chave, rotulo, ajuda) => {
    const c = el("label", "campo", rotulo);
    const entrada = el("input");
    entrada.type = "number"; entrada.min = "0"; entrada.step = "any"; entrada.inputMode = "decimal"; entrada.value = v[chave];
    entrada.addEventListener("input", () => { v[chave] = Number(entrada.value) || 0; calcular(); });
    c.append(entrada);
    if (ajuda) c.append(el("span", "dica", ajuda));
    lado.append(c);
  };
  const clt = el("fieldset", "proposta-lado");
  clt.append(el("legend", null, "CLT"));
  campo(clt, "bruto", "Salário bruto por mês (R$)");
  campo(clt, "beneficios", "Benefícios por mês (R$)", "Vale-alimentação, plano de saúde e outros que a empresa paga.");
  campo(clt, "dependentes", "Dependentes no Imposto de Renda");
  const pj = el("fieldset", "proposta-lado");
  pj.append(el("legend", null, "PJ"));
  campo(pj, "faturamento", "Valor da nota por mês (R$)");
  campo(pj, "aliquota", "Imposto do Simples (%)", "6% no Anexo III, quando o pró-labore é pelo menos 28% do faturamento. Sem isso, muitas áreas caem no Anexo V (15,5%).");
  campo(pj, "proLabore", "Pró-labore (% do faturamento)");
  campo(pj, "contador", "Contador por mês (R$)");
  campo(pj, "meses", "Meses que você fatura no ano", "PJ não tem férias pagas. Se for tirar um mês de folga, coloque 11.");
  grade.append(clt, pj);
  const saida = el("div", "proposta-resultado");
  painel.append(grade, saida);
  // Cada célula pode ter várias linhas: a primeira é o valor, as outras o detalhe.
  const celula = (conteudo) => {
    const td = el("td");
    [].concat(conteudo).forEach((t, i) => td.append(el("span", i ? "detalhe" : "valor", t)));
    return td;
  };
  const linha = (tabela, nome, a, b) => { const tr = el("tr"); tr.append(el("th", null, nome), celula(a), celula(b)); tabela.append(tr); };
  function calcular() {
    try { localStorage.setItem(CHAVE_PROPOSTA, JSON.stringify(v)); } catch { /* sem armazenamento */ }
    const c = calcularClt({ bruto: v.bruto, beneficios: v.beneficios, dependentes: v.dependentes });
    const opcoesPj = { aliquota: v.aliquota / 100, contador: v.contador, proLabore: v.proLabore / 100, meses: v.meses, dependentes: v.dependentes };
    const p = calcularPj({ ...opcoesPj, faturamento: v.faturamento });
    saida.replaceChildren();
    const tabela = el("table", "tabela-proposta");
    const cab = el("tr"); cab.append(el("th"), el("th", null, "CLT"), el("th", null, "PJ")); tabela.append(cab);
    linha(tabela, "Descontos no mês", [real(c.mensal.inss + c.mensal.ir), `INSS ${real(c.mensal.inss)}`, `IR ${real(c.mensal.ir)}`], [real(p.imposto + p.inss + p.ir + p.contador), `Simples ${real(p.imposto)}`, `INSS ${real(p.inss)}`, `IR ${real(p.ir)}`, `Contador ${real(p.contador)}`]);
    linha(tabela, "Na conta por mês", real(c.mensal.liquido), real(p.liquidoMes));
    linha(tabela, "13º, férias e FGTS no ano", `${real(c.decimo + c.fgts + (c.ferias - c.mensal.liquido))}`, "Não tem");
    linha(tabela, "Benefícios no ano", real(c.beneficiosAno), "Não tem");
    linha(tabela, "Total no ano", real(c.anual), real(p.anual));
    linha(tabela, "Média por mês", real(c.porMes), real(p.porMes));
    saida.append(tabela);
    const diferenca = p.anual - c.anual;
    const empate = faturamentoParaEmpatar(c, opcoesPj);
    saida.append(el("p", diferenca >= 0 ? "selo-ok" : "aviso", diferenca >= 0
      ? `A PJ rende ${real(Math.abs(diferenca))} a mais no ano.`
      : `A CLT rende ${real(Math.abs(diferenca))} a mais no ano.`));
    saida.append(el("p", "dica", `Para empatar com essa CLT, a nota PJ precisa ser de pelo menos ${real(empate)} por mês. Lembre que na PJ não há seguro-desemprego, multa do FGTS nem licença paga.`));
  }
  calcular();
}

// ---------- antes da entrevista ----------
function desenharPreparo(painel, reg) {
  const empresa = reg.empresa || reg.dados?.empresa || empresaDaVaga(reg.vaga || "") || "";
  const p = preparoEntrevista({ empresa, cargo: reg.titulo || "" });
  const caixa = el("details", "preparo");
  caixa.open = !reg.preparo || Object.values(reg.preparo).filter(Boolean).length < p.checklist.length;
  caixa.append(el("summary", null, "Antes da entrevista"));
  if (p.links.length) {
    caixa.append(el("p", "rotulo-campo", `Pesquise a ${empresa}`));
    const ul = el("ul", "lista-links");
    for (const l of p.links) {
      const li = el("li");
      const a = el("a", null, l.site); a.href = l.url; a.target = "_blank"; a.rel = "noopener";
      li.append(a, el("span", "dica", ` ${l.para}`));
      ul.append(li);
    }
    caixa.append(ul);
  } else caixa.append(el("p", "dica", "Escreva o nome da empresa na carta de apresentação para ver os links de pesquisa sobre ela."));
  caixa.append(el("p", "rotulo-campo", "Deixe pronto"));
  const lista = el("div", "checklist-marcar");
  p.checklist.forEach((t, i) => {
    const rotulo = el("label", "marcar");
    const caixaMarcar = el("input"); caixaMarcar.type = "checkbox"; caixaMarcar.checked = Boolean(reg.preparo?.[i]);
    caixaMarcar.addEventListener("change", () => { reg.preparo = { ...(reg.preparo || {}), [i]: caixaMarcar.checked }; salvarRegistro(reg); });
    rotulo.append(caixaMarcar, el("span", null, t));
    lista.append(rotulo);
  });
  caixa.append(lista, el("p", "rotulo-campo", "Perguntas para fazer no fim"));
  const ol = el("ol", "perguntas-fazer");
  for (const q of p.perguntas) ol.append(el("li", null, q));
  const copiarQ = el("button", "link", "Copiar perguntas");
  copiarQ.addEventListener("click", () => copiar(p.perguntas.join("\n"), "Perguntas copiadas"));
  caixa.append(ol, copiarQ);
  painel.append(caixa);
}

// ---------- teste rápido do jeito de trabalhar ----------
function desenharTestePerfil(painel) {
  const caixa = el("details", "preparo teste-perfil");
  caixa.append(el("summary", null, "Como você se descreve? Teste rápido de 1 minuto"));
  caixa.append(el("p", "dica", "Escolha, em cada linha, a frase que mais combina com você. Não tem certo nem errado: o resultado vira palavras para a pergunta \"fale sobre você\"."));
  const salvas = ajustes().testePerfil || [];
  const respostas = [...salvas];
  const saida = el("div", "resultado-perfil");
  const mostrar = () => {
    saida.replaceChildren();
    const r = resultadoPerfil(respostas);
    if (respostas.filter(Boolean).length < PERGUNTAS_PERFIL.length) { saida.append(el("p", "dica", `Faltam ${PERGUNTAS_PERFIL.length - respostas.filter(Boolean).length} respostas.`)); return; }
    saida.append(el("p", "selo-ok", r.frase));
    const ul = el("ul", "lista-dicas");
    for (const t of r.tracos) { const li = el("li"); li.append(el("strong", null, `${t.nome[0].toUpperCase()}${t.nome.slice(1)}: `), el("span", null, t.dica)); ul.append(li); }
    const copiarF = el("button", "link", "Copiar a frase");
    copiarF.addEventListener("click", () => copiar(r.frase, "Frase copiada"));
    saida.append(el("p", "dica", "Para cada palavra, tenha um exemplo seu pronto:"), ul, copiarF);
  };
  PERGUNTAS_PERFIL.forEach((q, i) => {
    const grupo = el("fieldset", "par-perfil");
    grupo.append(el("legend", "so-leitor", `Pergunta ${i + 1}`));
    for (const lado of ["a", "b"]) {
      const rotulo = el("label", "opcao-perfil");
      const radio = el("input"); radio.type = "radio"; radio.name = `perfil-${i}`; radio.value = lado; radio.checked = respostas[i] === lado;
      radio.addEventListener("change", () => { respostas[i] = lado; salvarAjustes({ testePerfil: respostas }); mostrar(); });
      rotulo.append(radio, el("span", null, q[lado]));
      grupo.append(rotulo);
    }
    caixa.append(grupo);
  });
  caixa.append(saida);
  mostrar();
  painel.append(caixa);
}
