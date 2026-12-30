// Modelos de currículo em PDF. Todos com texto selecionável (o sistema de recrutamento lê),
// fontes Lato e Crimson Text (licença OFL, pasta fontes/) e o conteúdo vindo só do currículo da pessoa.
// O estilo (cor, fonte, tamanhos, espaçamentos, margem, alinhamento, foto e idioma dos títulos) é escolhido pela pessoa.

export const MODELOS = [
  { id: "executivo", nome: "Executivo", descricao: "Coluna lateral colorida com contato e competências", ats: "bom" },
  { id: "lateral-clara", nome: "Lateral clara", descricao: "Coluna lateral em tom suave, visual leve", ats: "bom" },
  { id: "elegante", nome: "Elegante", descricao: "Nome centralizado, títulos com linhas finas", ats: "ótimo" },
  { id: "moderno", nome: "Moderno", descricao: "Faixa no topo, competências em etiquetas", ats: "ótimo" },
  { id: "minimalista", nome: "Minimalista", descricao: "Títulos na margem, muito espaço em branco", ats: "bom" },
  { id: "destaque", nome: "Destaque", descricao: "Cabeçalho colorido, uma coluna, projetos e conquistas em quadro", ats: "ótimo" },
  { id: "ats", nome: "ATS simples", descricao: "Preto e branco, o mais seguro para Gupy e afins", ats: "máximo" },
];

export const CORES = [
  { nome: "Azul-petróleo", hex: "#1f4e63" },
  { nome: "Marinho", hex: "#1c2b4a" },
  { nome: "Azul", hex: "#1d4ed8" },
  { nome: "Verde-água", hex: "#0f766e" },
  { nome: "Vinho", hex: "#8f1d2c" },
  { nome: "Grafite", hex: "#3f4a5a" },
  { nome: "Areia", hex: "#9a7b4f" },
  { nome: "Terracota", hex: "#a4482f" },
  { nome: "Roxo", hex: "#5b3a8e" },
  { nome: "Mostarda", hex: "#8a6d0b" },
];

export const ESTILO_PADRAO = {
  cor: "#1f4e63",
  fonte: "lato",        // lato | crimson | misto (títulos em Crimson, texto em Lato)
  tamanho: 1,           // 0,85 a 1,15
  espSecoes: 1,         // 0,5 a 1,6
  espLinhas: 1,         // 0,85 a 1,3
  margem: 1,            // 0,7 a 1,4
  justificado: false,
  idioma: "pt",         // pt | en | es (só os títulos das seções)
  foto: null,           // imagem PNG quadrada já recortada em círculo (data URL)
  tamanhoFoto: 1,       // 0,7 a 1,3
};

const FONTES = {
  Lato: { normal: "Lato-Regular.ttf", bold: "Lato-Bold.ttf", italic: "Lato-Italic.ttf" },
  Crimson: { normal: "CrimsonText-Regular.ttf", bold: "CrimsonText-Bold.ttf" },
};

/** Registra as fontes no documento. lerFonte(nomeDoArquivo) devolve o arquivo em base64. */
export async function registrarFontes(doc, lerFonte) {
  for (const [familia, estilos] of Object.entries(FONTES)) {
    for (const [estilo, arquivo] of Object.entries(estilos)) {
      doc.addFileToVFS(arquivo, await lerFonte(arquivo));
      doc.addFont(arquivo, familia, estilo);
    }
  }
}

// ---------- cores ----------

export function hexParaRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim());
  if (!m) return [31, 78, 99];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const misturar = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const clarear = (c, t) => misturar(c, [255, 255, 255], t);
const escurecer = (c, t) => misturar(c, [0, 0, 0], t);
/** Luminância relativa (0 a 1), para escolher texto claro ou escuro sobre a cor. */
export function luminancia([r, g, b]) {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

// ---------- títulos em inglês ----------

const EM_INGLES = [
  [/^resumo|^perfil|^objetivo|^sobre/, "Professional Summary"],
  [/^competencias|^habilidades|^conhecimentos/, "Skills"],
  [/^experiencia/, "Experience"],
  [/^formacao|^educacao/, "Education"],
  [/^projetos?/, "Projects"],
  [/^idiomas/, "Languages"],
  [/^cursos/, "Courses"],
  [/^certificac/, "Certifications"],
  [/^atividades/, "Activities"],
  [/^voluntariado/, "Volunteering"],
  [/^premios/, "Awards"],
  [/^contato/, "Contact"],
];
const semAcento = (t) => t.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const EM_ESPANHOL = [
  [/^resumo|^perfil|^objetivo|^sobre/, "Perfil profesional"],
  [/^competencias|^habilidades|^conhecimentos/, "Habilidades"],
  [/^experiencia/, "Experiencia"],
  [/^formacao|^educacao/, "Formación"],
  [/^projetos?/, "Proyectos"],
  [/^idiomas/, "Idiomas"],
  [/^cursos/, "Cursos"],
  [/^certificac/, "Certificaciones"],
  [/^atividades/, "Actividades"],
  [/^voluntariado/, "Voluntariado"],
  [/^premios/, "Premios"],
  [/^contato/, "Contacto"],
];
export function tituloNoIdioma(titulo, idioma) {
  const tabela = idioma === "en" ? EM_INGLES : idioma === "es" ? EM_ESPANHOL : null;
  if (!tabela) return titulo;
  const achado = tabela.find(([re]) => re.test(semAcento(titulo)));
  return achado ? achado[1] : titulo;
}

// ---------- leitura das linhas do currículo ----------

const MES = "(?:jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-zç]*\\.?\\s*(?:de\\s*)?\\/?\\s*";
const DATA = new RegExp(`\\s*[(\\[·|,–-]?\\s*((?:${MES})?(?:\\d{2}\\/)?(?:19|20)\\d{2}\\s*(?:[-–—]|a|até)\\s*(?:(?:${MES})?(?:\\d{2}\\/)?(?:19|20)\\d{2}|atual|o momento|presente|hoje|em andamento|present|current|now|actualidad|actual)|(?:${MES})?(?:\\d{2}\\/)?(?:19|20)\\d{2})\\s*[)\\]]?\\s*$`, "i");
const SECAO_ENTRADAS = /^(experiencia|formacao|educacao|projetos?|cursos|certificac|voluntariado|atividades)/;
const LATERAL = /^(formacao|educacao|cursos|certificac|idiomas)/;

/** Classifica cada linha: item de lista, cabeçalho de experiência (com data à direita) ou parágrafo. */
export function lerLinhas(secao) {
  const comEntradas = SECAO_ENTRADAS.test(semAcento(secao.titulo));
  return secao.linhas.map((linha) => {
    if (/^[-•*–]\s*/.test(linha)) return { tipo: "item", texto: linha.replace(/^[-•*–]\s*/, "") };
    if (comEntradas && linha.length <= 120) {
      const m = linha.match(DATA);
      if (m && m.index > 0) {
        const texto = linha.slice(0, m.index).replace(/[\s·|,–-]+$/, "");
        const [titulo, ...resto] = texto.split(/\s[·|]\s/);
        return { tipo: "entrada", titulo, detalhe: resto.join(" · "), data: m[1].replace(/\s*[-–—]\s*/, " – ") };
      }
      if (/\s[·|]\s/.test(linha) && !/[.;]$/.test(linha)) {
        const [titulo, ...resto] = linha.split(/\s[·|]\s/);
        return { tipo: "entrada", titulo, detalhe: resto.join(" · "), data: "" };
      }
    }
    return { tipo: "texto", texto: linha };
  });
}

function competenciasDe(secao) {
  return secao.linhas.join(" · ").split(/\s*[·,;]\s*/).map((c) => c.trim()).filter(Boolean);
}

// ---------- estilo calculado ----------

export function calcularEstilo(estilo) {
  const e = { ...ESTILO_PADRAO, ...(estilo || {}) };
  const limitar = (v, a, b) => Math.min(b, Math.max(a, Number(v) || 1));
  e.tamanho = limitar(e.tamanho, 0.85, 1.15);
  e.espSecoes = limitar(e.espSecoes, 0.5, 1.6);
  e.espLinhas = limitar(e.espLinhas, 0.85, 1.3);
  e.margem = limitar(e.margem, 0.7, 1.4);
  e.tamanhoFoto = limitar(e.tamanhoFoto, 0.7, 1.3);
  const cor = hexParaRgb(e.cor);
  return {
    ...e,
    rgb: cor,
    escura: escurecer(cor, 0.25),
    clara: clarear(cor, 0.9),
    media: clarear(cor, 0.55),
    textoSobreCor: luminancia(cor) > 0.45 ? [25, 30, 36] : [255, 255, 255],
    corpo: 10 * e.tamanho,
    linha: 4.9 * e.tamanho * e.espLinhas,
    gap: e.espSecoes,
    titulo: e.fonte === "crimson" || e.fonte === "misto" ? "Crimson" : "Lato",
    texto: e.fonte === "crimson" ? "Crimson" : "Lato",
    t: (titulo) => tituloNoIdioma(titulo, e.idioma),
  };
}

// ---------- desenho ----------

class Pagina {
  constructor(doc, { topo = 20, fim = 282, aoNovaPagina = null } = {}) {
    Object.assign(this, { doc, topo, fim, aoNovaPagina, y: topo });
  }
  espaco(alt) {
    if (this.y + alt <= this.fim) return;
    this.doc.addPage();
    this.aoNovaPagina?.(this.doc);
    this.y = this.topo;
  }
}

function fonte(doc, familia, estilo, tamanho, cor) {
  // Crimson Text não tem itálico aqui: usa o normal.
  doc.setFont(familia, familia === "Crimson" && estilo === "italic" ? "normal" : estilo);
  doc.setFontSize(tamanho);
  if (cor) doc.setTextColor(...cor);
}

/** Escreve um parágrafo já quebrado em linhas; com justificado, todas menos a última ocupam a largura toda. */
function paragrafo(pg, partes, x, largura, E, { recuo = 0, aoComecar = null } = {}) {
  const { doc } = pg;
  partes.forEach((p, i) => {
    pg.espaco(E.linha);
    if (i === 0) aoComecar?.();
    if (E.justificado && i < partes.length - 1 && p.includes(" ")) doc.text(p, x + recuo, pg.y, { maxWidth: largura - recuo, align: "justify" });
    else doc.text(p, x + recuo, pg.y);
    pg.y += E.linha;
  });
}

/** Escreve um bloco de linhas (itens, entradas, parágrafos) entre x e x + largura. */
function blocoDeLinhas(pg, linhas, E, { x, largura, corTexto, corSuave, corDestaque, marcador = "•", corMarcador }) {
  const { doc } = pg;
  const F = E.texto;
  for (const l of linhas) {
    if (l.tipo === "entrada") {
      pg.espaco(E.linha * 2.2);
      pg.y += 1.2 * E.espLinhas;
      fonte(doc, F, "normal", E.corpo - 0.6);
      const larguraData = l.data ? doc.getTextWidth(l.data) + 4 : 0;
      fonte(doc, F, "bold", E.corpo + 0.6, corDestaque);
      const titulo = doc.splitTextToSize(l.titulo, largura - larguraData);
      doc.text(titulo[0], x, pg.y);
      if (l.data) { fonte(doc, F, "normal", E.corpo - 0.6, corSuave); doc.text(l.data, x + largura, pg.y, { align: "right" }); }
      pg.y += E.linha;
      for (const resto of titulo.slice(1)) { fonte(doc, F, "bold", E.corpo + 0.6, corDestaque); doc.text(resto, x, pg.y); pg.y += E.linha; }
      if (l.detalhe) {
        fonte(doc, F, "italic", E.corpo - 0.2, corSuave);
        for (const parte of doc.splitTextToSize(l.detalhe, largura)) { doc.text(parte, x, pg.y); pg.y += E.linha; }
      }
      pg.y += 0.6;
    } else {
      const recuo = l.tipo === "item" ? 4 : 0;
      fonte(doc, F, "normal", E.corpo, corTexto);
      const partes = doc.splitTextToSize(l.texto, largura - recuo);
      paragrafo(pg, partes, x, largura, E, {
        recuo,
        aoComecar: l.tipo === "item" ? () => {
          fonte(doc, F, "bold", E.corpo, corMarcador || corDestaque);
          doc.text(marcador, x + 0.6, pg.y);
          fonte(doc, F, "normal", E.corpo, corTexto);
        } : null,
      });
      pg.y += 0.9 * E.espLinhas;
    }
  }
}

/** Competências como etiquetas arredondadas (continuam sendo texto para o sistema ler). */
function etiquetas(pg, lista, destaque, E, { x, largura, fundo, fundoDestaque, cor, corDestaque }) {
  const { doc } = pg;
  const corpo = E.corpo - 0.8;
  const alt = corpo * 0.62, folga = 2.6, gap = 2;
  let cx = x;
  pg.espaco(alt + 2);
  for (const nome of lista) {
    const forte = destaque.has(nome);
    fonte(doc, E.texto, forte ? "bold" : "normal", corpo);
    const w = doc.getTextWidth(nome) + 2 * folga;
    if (cx + w > x + largura) { cx = x; pg.y += alt + gap; pg.espaco(alt + 2); }
    doc.setFillColor(...(forte ? fundoDestaque : fundo));
    doc.roundedRect(cx, pg.y - alt * 0.72, w, alt, alt / 2, alt / 2, "F");
    doc.setTextColor(...(forte ? corDestaque : cor));
    doc.text(nome, cx + folga, pg.y);
    cx += w + gap;
  }
  pg.y += alt + 2.5;
}

function foto(doc, E, x, y, diametro, corAnel) {
  if (!E.foto) return 0;
  const d = diametro * E.tamanhoFoto;
  try {
    if (corAnel) { doc.setFillColor(...corAnel); doc.circle(x + d / 2, y + d / 2, d / 2 + 0.9, "F"); }
    doc.addImage(E.foto, "PNG", x, y, d, d);
  } catch { return 0; }
  return d;
}

// ---------- modelos ----------

function modeloLateral(doc, cv, E, clara) {
  const FUNDO = clara ? clarear(E.rgb, 0.88) : E.rgb;
  const TXT_LAT = clara ? [40, 44, 50] : E.textoSobreCor;
  const TXT_LAT_SUAVE = clara ? [90, 96, 104] : misturar(E.textoSobreCor, FUNDO, 0.25);
  const TITULO_LAT = clara ? E.escura : E.textoSobreCor;
  const ACENTO = clara ? E.rgb : E.media;
  const TEXTO = [38, 45, 52], SUAVE = [104, 116, 126];
  const LAT = 66, M = LAT + 10 * E.margem, L = 210 - M - 14 * E.margem;
  const fundo = (d) => { d.setFillColor(...FUNDO); d.rect(0, 0, LAT, 297, "F"); };
  fundo(doc);
  const lateral = cv.secoes.filter((s) => LATERAL.test(semAcento(s.titulo)) || s.destaque);
  const principal = cv.secoes.filter((s) => !lateral.includes(s));

  // Coluna principal primeiro: o sistema de recrutamento lê nessa ordem.
  const pg = new Pagina(doc, { topo: 20, aoNovaPagina: fundo });
  pg.y = 26;
  fonte(doc, E.titulo, "bold", 24 * E.tamanho, E.escura);
  for (const l of doc.splitTextToSize(cv.nome, L)) { doc.text(l, M, pg.y); pg.y += 9 * E.tamanho; }
  if (cv.subtitulo) { fonte(doc, E.texto, "normal", 12.5 * E.tamanho, E.rgb); doc.text(cv.subtitulo, M, pg.y - 2); pg.y += 5; }
  pg.y += 4 * E.gap;
  for (const s of principal) {
    pg.espaco(18);
    fonte(doc, E.titulo, "bold", 11 * E.tamanho, E.escura);
    doc.setCharSpace(0.6); doc.text(E.t(s.titulo).toUpperCase(), M, pg.y); doc.setCharSpace(0);
    doc.setDrawColor(...E.rgb); doc.setLineWidth(0.8); doc.line(M, pg.y + 2, M + 12, pg.y + 2);
    pg.y += 8;
    blocoDeLinhas(pg, lerLinhas(s), E, { x: M, largura: L, corTexto: TEXTO, corSuave: SUAVE, corDestaque: E.escura, corMarcador: E.rgb });
    pg.y += 4 * E.gap;
  }

  // Coluna lateral, na primeira página.
  doc.setPage(1);
  let y = 22;
  const xl = 9, wl = LAT - 18;
  if (E.foto) { const d = foto(doc, E, LAT / 2 - (30 * E.tamanhoFoto) / 2, y - 4, 30, clara ? [255, 255, 255] : E.media); y += d + 6; }
  else y += 4;
  const tituloLateral = (t) => {
    fonte(doc, E.titulo, "bold", 10, TITULO_LAT);
    doc.setCharSpace(0.6); doc.text(E.t(t).toUpperCase(), xl, y); doc.setCharSpace(0);
    doc.setDrawColor(...(clara ? E.media : TXT_LAT)); doc.setLineWidth(0.25); doc.line(xl, y + 2, xl + wl, y + 2);
    y += 7.5;
  };
  if (cv.contatos.length) {
    tituloLateral("Contato");
    fonte(doc, E.texto, "normal", 8.8, TXT_LAT_SUAVE);
    for (const c of cv.contatos.join(" · ").split(/\s*[·|]\s*/).filter(Boolean)) {
      for (const p of doc.splitTextToSize(c, wl)) { doc.text(p, xl, y); y += 4.3; }
      y += 1;
    }
    y += 5;
  }
  for (const s of lateral) {
    if (y > 270) break;
    tituloLateral(s.destaque ? "Competências" : s.titulo);
    if (s.destaque) {
      for (const c of competenciasDe(s)) {
        if (y > 280) break;
        const forte = s.destaque.includes(c);
        fonte(doc, E.texto, forte ? "bold" : "normal", 9.2, forte ? TXT_LAT : TXT_LAT_SUAVE);
        doc.setFillColor(...(forte ? ACENTO : misturar(TXT_LAT_SUAVE, FUNDO, 0.4)));
        doc.circle(xl + 1, y - 1.1, 0.8, "F");
        for (const p of doc.splitTextToSize(c, wl - 4)) { doc.text(p, xl + 4, y); y += 4.5; }
      }
    } else {
      for (const l of lerLinhas(s)) {
        const texto = l.tipo === "entrada" ? [l.titulo, l.detalhe, l.data].filter(Boolean) : [l.texto];
        texto.forEach((t, i) => {
          fonte(doc, E.texto, i === 0 && l.tipo === "entrada" ? "bold" : "normal", 8.8, i === 0 ? TXT_LAT : TXT_LAT_SUAVE);
          for (const p of doc.splitTextToSize(t, wl)) { doc.text(p, xl, y); y += 4.2; }
        });
        y += 1.5;
      }
    }
    y += 5;
  }
}

function modeloElegante(doc, cv, E) {
  const TINTA = E.escura, ACENTO = E.media, TEXTO = [45, 45, 50], SUAVE = [110, 110, 118];
  const M = 22 * E.margem, L = 210 - 2 * M, C = 105;
  const FN = E.fonte === "lato" ? "Lato" : "Crimson";
  const pg = new Pagina(doc, { topo: 22, fim: 280 });
  pg.y = 30;
  if (E.foto) { const d = foto(doc, E, C - (24 * E.tamanhoFoto) / 2, 12, 24, ACENTO); pg.y = 12 + d + 10; }
  fonte(doc, FN, "bold", 28 * E.tamanho, TINTA);
  doc.setCharSpace(0.8); doc.text(cv.nome.toUpperCase(), C, pg.y, { align: "center" }); doc.setCharSpace(0);
  pg.y += 8;
  if (cv.subtitulo) { fonte(doc, FN, "normal", 13 * E.tamanho, E.rgb); doc.setCharSpace(1.2); doc.text(cv.subtitulo.toUpperCase(), C, pg.y, { align: "center" }); doc.setCharSpace(0); pg.y += 6.5; }
  if (cv.contatos.length) {
    fonte(doc, "Lato", "normal", 8.8, SUAVE);
    for (const l of doc.splitTextToSize(cv.contatos.join("   ·   "), L)) { doc.text(l, C, pg.y, { align: "center" }); pg.y += 4.3; }
  }
  pg.y += 3;
  doc.setDrawColor(...ACENTO); doc.setLineWidth(0.4); doc.line(C - 18, pg.y, C + 18, pg.y);
  pg.y += 10 * E.gap;
  for (const s of cv.secoes) {
    pg.espaco(20);
    fonte(doc, FN, "bold", 12.5 * E.tamanho, TINTA);
    doc.setCharSpace(1.6);
    const t = E.t(s.titulo).toUpperCase();
    const w = doc.getTextWidth(t) + t.length * 1.6;
    doc.text(t, C, pg.y, { align: "center" });
    doc.setCharSpace(0);
    doc.setDrawColor(...ACENTO); doc.setLineWidth(0.3);
    doc.line(M, pg.y - 1.3, C - w / 2 - 5, pg.y - 1.3); doc.line(C + w / 2 + 5, pg.y - 1.3, M + L, pg.y - 1.3);
    pg.y += 8;
    if (s.destaque) {
      fonte(doc, E.texto, "normal", E.corpo - 0.2, TEXTO);
      for (const l of doc.splitTextToSize(competenciasDe(s).join("   ·   "), L)) { pg.espaco(5); doc.text(l, C, pg.y, { align: "center" }); pg.y += E.linha; }
      pg.y += 2;
    } else {
      blocoDeLinhas(pg, lerLinhas(s), E, { x: M, largura: L, corTexto: TEXTO, corSuave: SUAVE, corDestaque: TINTA, corMarcador: ACENTO });
    }
    pg.y += 5 * E.gap;
  }
}

function modeloModerno(doc, cv, E) {
  const TEXTO = [36, 44, 52], SUAVE = [100, 112, 122];
  const M = 18 * E.margem, L = 210 - 2 * M;
  const comFoto = Boolean(E.foto);
  const dFoto = 26 * E.tamanhoFoto;
  const larguraCabecalho = comFoto ? L - dFoto - 6 : L;
  fonte(doc, "Lato", "normal", 9);
  const linhasContato = doc.splitTextToSize(cv.contatos.join("   ·   "), larguraCabecalho);
  const altura = Math.max(26 + (cv.subtitulo ? 7 : 0) + linhasContato.length * 4.5, comFoto ? dFoto + 12 : 0);
  doc.setFillColor(...E.rgb); doc.rect(0, 0, 210, altura, "F");
  doc.setFillColor(...E.media); doc.rect(0, altura, 210, 1.6, "F");
  let y = 17;
  fonte(doc, E.titulo, "bold", 25 * E.tamanho, E.textoSobreCor); doc.text(cv.nome, M, y); y += 8;
  if (cv.subtitulo) { fonte(doc, E.texto, "normal", 13 * E.tamanho, misturar(E.textoSobreCor, E.rgb, 0.2)); doc.text(cv.subtitulo, M, y); y += 7; }
  fonte(doc, "Lato", "normal", 9, misturar(E.textoSobreCor, E.rgb, 0.25));
  for (const l of linhasContato) { doc.text(l, M, y); y += 4.5; }
  if (comFoto) foto(doc, E, 210 - M - dFoto, (altura - dFoto) / 2, 26, E.media);
  const pg = new Pagina(doc, { topo: 20 });
  pg.y = altura + 12;
  for (const s of cv.secoes) {
    pg.espaco(18);
    doc.setFillColor(...E.rgb); doc.rect(M, pg.y - 3.6, 3.2, 3.2, "F");
    fonte(doc, E.titulo, "bold", 12 * E.tamanho, E.escura); doc.setCharSpace(0.4); doc.text(E.t(s.titulo).toUpperCase(), M + 6, pg.y); doc.setCharSpace(0);
    pg.y += 7;
    if (s.destaque) {
      etiquetas(pg, competenciasDe(s), new Set(s.destaque), E, { x: M, largura: L, fundo: E.clara, fundoDestaque: E.rgb, cor: E.escura, corDestaque: E.textoSobreCor });
    } else {
      blocoDeLinhas(pg, lerLinhas(s), E, { x: M, largura: L, corTexto: TEXTO, corSuave: SUAVE, corDestaque: E.escura, corMarcador: E.rgb });
    }
    pg.y += 4 * E.gap;
  }
}

// Seções que ganham quadro no modelo Destaque: é onde ficam as entregas.
const SECAO_DESTAQUE = /^(projetos?|conquistas|premios|resultados|realizacoes|destaques)/;

/** Mede a altura que blocoDeLinhas vai ocupar, sem desenhar. */
function alturaDoBloco(doc, linhas, E, largura) {
  let h = 0;
  for (const l of linhas) {
    if (l.tipo === "entrada") {
      fonte(doc, E.texto, "normal", E.corpo - 0.6);
      const larguraData = l.data ? doc.getTextWidth(l.data) + 4 : 0;
      fonte(doc, E.texto, "bold", E.corpo + 0.6);
      h += 1.2 * E.espLinhas + doc.splitTextToSize(l.titulo, largura - larguraData).length * E.linha;
      if (l.detalhe) { fonte(doc, E.texto, "italic", E.corpo - 0.2); h += doc.splitTextToSize(l.detalhe, largura).length * E.linha; }
      h += 0.6;
    } else {
      fonte(doc, E.texto, "normal", E.corpo);
      h += doc.splitTextToSize(l.texto, largura - (l.tipo === "item" ? 4 : 0)).length * E.linha + 0.9 * E.espLinhas;
    }
  }
  return h;
}

// Uma coluna só (o sistema lê na ordem certa), com cor no cabeçalho e nos títulos,
// e as seções de projetos e conquistas num quadro de fundo claro para chamar o olho de quem lê.
function modeloDestaque(doc, cv, E) {
  const TEXTO = [34, 40, 48], SUAVE = [98, 108, 118];
  const M = 18 * E.margem, L = 210 - 2 * M;
  const comFoto = Boolean(E.foto);
  const dFoto = 28 * E.tamanhoFoto;
  const larguraCab = comFoto ? L - dFoto - 6 : L;
  fonte(doc, "Lato", "normal", 9.2);
  const contatos = doc.splitTextToSize(cv.contatos.join("   |   "), larguraCab);
  const altura = Math.max(30 + (cv.subtitulo ? 7 : 0) + contatos.length * 4.6, comFoto ? dFoto + 14 : 0);
  doc.setFillColor(...E.rgb); doc.rect(0, 0, 210, altura, "F");
  doc.setFillColor(...E.escura); doc.rect(0, altura - 5, 210, 5, "F");
  let y = 19;
  fonte(doc, E.titulo, "bold", 26 * E.tamanho, E.textoSobreCor);
  for (const l of doc.splitTextToSize(cv.nome, larguraCab)) { doc.text(l, M, y); y += 9 * E.tamanho; }
  if (cv.subtitulo) { fonte(doc, E.texto, "bold", 12.5 * E.tamanho, misturar(E.textoSobreCor, E.rgb, 0.15)); doc.text(cv.subtitulo, M, y - 1); y += 6; }
  fonte(doc, "Lato", "normal", 9.2, misturar(E.textoSobreCor, E.rgb, 0.2));
  for (const l of contatos) { doc.text(l, M, y); y += 4.6; }
  if (comFoto) foto(doc, E, 210 - M - dFoto, (altura - 5 - dFoto) / 2, 28, E.media);
  const pg = new Pagina(doc, { topo: 20 });
  pg.y = altura + 12;
  for (const s of cv.secoes) {
    pg.espaco(18);
    fonte(doc, E.titulo, "bold", 12.5 * E.tamanho, E.rgb);
    doc.text(E.t(s.titulo), M, pg.y);
    doc.setDrawColor(...E.media); doc.setLineWidth(0.4); doc.line(M + doc.getTextWidth(E.t(s.titulo)) + 3, pg.y - 1.2, M + L, pg.y - 1.2);
    pg.y += 6.5;
    if (s.destaque) {
      etiquetas(pg, competenciasDe(s), new Set(s.destaque), E, { x: M, largura: L, fundo: E.clara, fundoDestaque: E.rgb, cor: E.escura, corDestaque: E.textoSobreCor });
    } else if (SECAO_DESTAQUE.test(semAcento(s.titulo))) {
      const linhas = lerLinhas(s);
      const folga = 4, xi = M + folga + 2, li = L - 2 * folga - 2;
      const h = alturaDoBloco(doc, linhas, E, li) + 2 * folga;
      if (h < 240) {
        pg.espaco(h);
        doc.setFillColor(...E.clara); doc.roundedRect(M, pg.y - 4, L, h, 2, 2, "F");
        doc.setFillColor(...E.rgb); doc.rect(M, pg.y - 4, 1.6, h, "F");
        pg.y += folga - 2;
        blocoDeLinhas(pg, linhas, E, { x: xi, largura: li, corTexto: TEXTO, corSuave: SUAVE, corDestaque: E.escura, corMarcador: E.rgb });
        pg.y += folga - 1;
      } else {
        blocoDeLinhas(pg, linhas, E, { x: M, largura: L, corTexto: TEXTO, corSuave: SUAVE, corDestaque: E.escura, corMarcador: E.rgb });
      }
    } else {
      blocoDeLinhas(pg, lerLinhas(s), E, { x: M, largura: L, corTexto: TEXTO, corSuave: SUAVE, corDestaque: E.escura, corMarcador: E.rgb });
    }
    pg.y += 4 * E.gap;
  }
}

function modeloMinimalista(doc, cv, E) {
  const PRETO = [28, 30, 34], CINZA = [128, 134, 140], TEXTO = [52, 56, 62], LINHA = [222, 226, 230];
  const M = 18 * E.margem, ROT = 40, X = M + ROT, L = 210 - X - 18 * E.margem;
  const pg = new Pagina(doc, { topo: 22 });
  pg.y = 28;
  const dFoto = E.foto ? foto(doc, E, 210 - M - 24 * E.tamanhoFoto, 12, 24, null) : 0;
  fonte(doc, E.titulo, "bold", 26 * E.tamanho, PRETO); doc.text(cv.nome, M, pg.y); pg.y += 8;
  if (cv.subtitulo) { fonte(doc, E.texto, "normal", 12.5 * E.tamanho, E.rgb); doc.text(cv.subtitulo, M, pg.y); pg.y += 6.5; }
  fonte(doc, "Lato", "normal", 9, TEXTO);
  for (const l of doc.splitTextToSize(cv.contatos.join("    "), 210 - 2 * M - (dFoto ? dFoto + 6 : 0))) { doc.text(l, M, pg.y); pg.y += 4.4; }
  pg.y = Math.max(pg.y + 6, dFoto ? 12 + dFoto + 8 : 0);
  for (const s of cv.secoes) {
    pg.espaco(16);
    doc.setDrawColor(...LINHA); doc.setLineWidth(0.3); doc.line(M, pg.y - 5, 210 - 18 * E.margem, pg.y - 5);
    fonte(doc, E.titulo, "bold", 8.8 * E.tamanho, E.rgb); doc.setCharSpace(0.9);
    const titulo = doc.splitTextToSize(E.t(s.titulo).toUpperCase(), ROT - 6);
    titulo.forEach((t, i) => doc.text(t, M, pg.y + i * 4));
    doc.setCharSpace(0);
    if (s.destaque) {
      fonte(doc, E.texto, "normal", E.corpo, TEXTO);
      for (const l of doc.splitTextToSize(competenciasDe(s).join("  ·  "), L)) { pg.espaco(5); doc.text(l, X, pg.y); pg.y += E.linha; }
    } else {
      blocoDeLinhas(pg, lerLinhas(s), E, { x: X, largura: L, corTexto: TEXTO, corSuave: CINZA, corDestaque: PRETO, marcador: "–", corMarcador: E.rgb });
    }
    pg.y += 8 * E.gap;
  }
}

function modeloATS(doc, cv, E) {
  // Sem cor e sem foto: o mais seguro para os sistemas de recrutamento.
  const PRETO = [20, 20, 20], CINZA = [80, 80, 80];
  const M = 18 * E.margem, L = 210 - 2 * M;
  const pg = new Pagina(doc, { topo: 20 });
  pg.y = 24;
  fonte(doc, E.titulo, "bold", 20 * E.tamanho, PRETO); doc.text(cv.nome, M, pg.y); pg.y += 7;
  if (cv.subtitulo) { fonte(doc, E.texto, "bold", 11.5 * E.tamanho, PRETO); doc.text(cv.subtitulo, M, pg.y); pg.y += 6; }
  fonte(doc, "Lato", "normal", 9.5, CINZA);
  for (const l of doc.splitTextToSize(cv.contatos.join(" | "), L)) { doc.text(l, M, pg.y); pg.y += 4.5; }
  pg.y += 5 * E.gap;
  for (const s of cv.secoes) {
    pg.espaco(16);
    fonte(doc, E.titulo, "bold", 11.5 * E.tamanho, PRETO); doc.text(E.t(s.titulo), M, pg.y);
    doc.setDrawColor(...PRETO); doc.setLineWidth(0.3); doc.line(M, pg.y + 1.8, M + L, pg.y + 1.8);
    pg.y += 7;
    const linhas = s.destaque ? [{ tipo: "texto", texto: competenciasDe(s).join(", ") }] : lerLinhas(s);
    blocoDeLinhas(pg, linhas, { ...E, corpo: E.corpo * 1.05 }, { x: M, largura: L, corTexto: PRETO, corSuave: CINZA, corDestaque: PRETO, marcador: "-", corMarcador: PRETO });
    pg.y += 4 * E.gap;
  }
}

const DESENHOS = {
  executivo: (d, cv, E) => modeloLateral(d, cv, E, false),
  "lateral-clara": (d, cv, E) => modeloLateral(d, cv, E, true),
  elegante: modeloElegante,
  moderno: modeloModerno,
  destaque: modeloDestaque,
  minimalista: modeloMinimalista,
  ats: modeloATS,
};

/** Monta o PDF no modelo e estilo pedidos e devolve o documento (o app chama doc.save). */
export async function montarPdf(JsPDF, cv, modelo, lerFonte, estilo = {}) {
  const doc = new JsPDF({ unit: "mm", format: "a4" });
  await registrarFontes(doc, lerFonte);
  doc.setProperties({ title: `Currículo - ${cv.nome}`, author: cv.nome, subject: "Currículo", creator: "Vaga x Currículo" });
  (DESENHOS[modelo] || DESENHOS.moderno)(doc, cv, calcularEstilo(estilo));
  return doc;
}
