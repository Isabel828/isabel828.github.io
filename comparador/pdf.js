// Modelos de currículo em PDF. Todos com texto selecionável (o sistema de recrutamento lê),
// fontes Lato e Crimson Text (licença OFL, pasta fontes/) e o conteúdo vindo só do currículo da pessoa.

export const MODELOS = [
  { id: "executivo", nome: "Executivo", descricao: "Coluna lateral colorida com contato e competências", ats: "bom" },
  { id: "elegante", nome: "Elegante", descricao: "Fonte serifada, nome centralizado, detalhes dourados", ats: "ótimo" },
  { id: "moderno", nome: "Moderno", descricao: "Faixa no topo, competências em etiquetas", ats: "ótimo" },
  { id: "minimalista", nome: "Minimalista", descricao: "Títulos na margem, muito espaço em branco", ats: "bom" },
  { id: "ats", nome: "ATS simples", descricao: "Preto e branco, o mais seguro para Gupy e afins", ats: "máximo" },
];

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

// ---------- leitura das linhas do currículo ----------

const MES = "(?:jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-zç]*\\.?\\s*(?:de\\s*)?\\/?\\s*";
const DATA = new RegExp(`\\s*[(\\[·|,–-]?\\s*((?:${MES})?(?:\\d{2}\\/)?(?:19|20)\\d{2}\\s*(?:[-–—]|a|até)\\s*(?:(?:${MES})?(?:\\d{2}\\/)?(?:19|20)\\d{2}|atual|o momento|presente|hoje|em andamento)|(?:${MES})?(?:\\d{2}\\/)?(?:19|20)\\d{2})\\s*[)\\]]?\\s*$`, "i");
const SECAO_ENTRADAS = /^(experiencia|formacao|educacao|projetos?|cursos|certificac|voluntariado|atividades)/;
const LATERAL = /^(formacao|educacao|cursos|certificac|idiomas)/;
const semAcento = (t) => t.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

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

// ---------- desenho ----------

class Pagina {
  constructor(doc, { margem = 18, topo = 20, fim = 282, aoNovaPagina = null } = {}) {
    Object.assign(this, { doc, margem, topo, fim, aoNovaPagina, y: topo });
  }
  espaco(alt) {
    if (this.y + alt <= this.fim) return;
    this.doc.addPage();
    this.aoNovaPagina?.(this.doc);
    this.y = this.topo;
  }
}

function fonte(doc, familia, estilo, tamanho, cor) {
  doc.setFont(familia, estilo);
  doc.setFontSize(tamanho);
  if (cor) doc.setTextColor(...cor);
}

/** Escreve um bloco de linhas (itens, entradas, parágrafos) entre x e x + largura. */
function blocoDeLinhas(pg, linhas, { x, largura, familia, corpo, corTexto, corSuave, corDestaque, entrelinha, marcador = "•", corMarcador }) {
  const { doc } = pg;
  for (const l of linhas) {
    if (l.tipo === "entrada") {
      pg.espaco(entrelinha * 2.2);
      pg.y += 1.2;
      fonte(doc, familia, "bold", corpo + 0.6, corDestaque);
      const larguraData = l.data ? doc.getTextWidth(l.data) + 4 : 0;
      fonte(doc, familia, "bold", corpo + 0.6, corDestaque);
      const titulo = doc.splitTextToSize(l.titulo, largura - larguraData);
      doc.text(titulo[0], x, pg.y);
      if (l.data) { fonte(doc, familia, "normal", corpo - 0.6, corSuave); doc.text(l.data, x + largura, pg.y, { align: "right" }); }
      pg.y += entrelinha;
      for (const resto of titulo.slice(1)) { fonte(doc, familia, "bold", corpo + 0.6, corDestaque); doc.text(resto, x, pg.y); pg.y += entrelinha; }
      if (l.detalhe) {
        fonte(doc, familia, familia === "Lato" ? "italic" : "normal", corpo - 0.2, corSuave);
        for (const parte of doc.splitTextToSize(l.detalhe, largura)) { doc.text(parte, x, pg.y); pg.y += entrelinha; }
      }
      pg.y += 0.6;
    } else {
      const recuo = l.tipo === "item" ? 4 : 0;
      fonte(doc, familia, "normal", corpo, corTexto);
      const partes = doc.splitTextToSize(l.texto, largura - recuo);
      for (let i = 0; i < partes.length; i++) {
        pg.espaco(entrelinha);
        if (l.tipo === "item" && i === 0) {
          fonte(doc, familia, "bold", corpo, corMarcador || corDestaque);
          doc.text(marcador, x + 0.6, pg.y);
          fonte(doc, familia, "normal", corpo, corTexto);
        }
        doc.text(partes[i], x + recuo, pg.y);
        pg.y += entrelinha;
      }
      pg.y += 0.9;
    }
  }
}

/** Competências como etiquetas arredondadas (continuam sendo texto para o sistema ler). */
function etiquetas(pg, lista, destaque, { x, largura, familia, corpo, fundo, fundoDestaque, cor, corDestaque }) {
  const { doc } = pg;
  const alt = corpo * 0.62, folga = 2.6, gap = 2;
  let cx = x;
  pg.espaco(alt + 2);
  for (const nome of lista) {
    const forte = destaque.has(nome);
    fonte(doc, familia, forte ? "bold" : "normal", corpo - 0.8);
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

// ---------- modelos ----------

function modeloExecutivo(doc, cv) {
  const AZUL = [24, 62, 82], CLARO = [232, 240, 244], TEXTO = [38, 45, 52], SUAVE = [104, 116, 126], LARANJA = [217, 130, 43];
  const LAT = 66, M = LAT + 10, L = 210 - M - 14;
  const fundo = (d) => { d.setFillColor(...AZUL); d.rect(0, 0, LAT, 297, "F"); };
  fundo(doc);
  const lateral = cv.secoes.filter((s) => LATERAL.test(semAcento(s.titulo)) || s.destaque);
  const principal = cv.secoes.filter((s) => !lateral.includes(s));

  // Coluna principal primeiro: o sistema de recrutamento lê nessa ordem.
  const pg = new Pagina(doc, { topo: 20, aoNovaPagina: fundo });
  pg.y = 26;
  fonte(doc, "Lato", "bold", 24, AZUL);
  for (const l of doc.splitTextToSize(cv.nome, L)) { doc.text(l, M, pg.y); pg.y += 9; }
  if (cv.subtitulo) { fonte(doc, "Lato", "normal", 12.5, LARANJA); doc.text(cv.subtitulo, M, pg.y - 2); pg.y += 5; }
  pg.y += 4;
  for (const s of principal) {
    pg.espaco(18);
    fonte(doc, "Lato", "bold", 11, AZUL);
    doc.setCharSpace(0.6); doc.text(s.titulo.toUpperCase(), M, pg.y); doc.setCharSpace(0);
    doc.setDrawColor(...LARANJA); doc.setLineWidth(0.8); doc.line(M, pg.y + 2, M + 12, pg.y + 2);
    pg.y += 8;
    blocoDeLinhas(pg, lerLinhas(s), { x: M, largura: L, familia: "Lato", corpo: 10, corTexto: TEXTO, corSuave: SUAVE, corDestaque: AZUL, entrelinha: 4.9, corMarcador: LARANJA });
    pg.y += 4;
  }

  // Coluna lateral, na primeira página.
  doc.setPage(1);
  const lat = new Pagina(doc, { margem: 9, topo: 20, fim: 287 });
  lat.y = 26;
  const xl = 9, wl = LAT - 18;
  const tituloLateral = (t) => {
    fonte(doc, "Lato", "bold", 10, [255, 255, 255]);
    doc.setCharSpace(0.6); doc.text(t.toUpperCase(), xl, lat.y); doc.setCharSpace(0);
    doc.setDrawColor(255, 255, 255); doc.setLineWidth(0.25); doc.line(xl, lat.y + 2, xl + wl, lat.y + 2);
    lat.y += 7.5;
  };
  if (cv.contatos.length) {
    tituloLateral("Contato");
    fonte(doc, "Lato", "normal", 8.8, CLARO);
    for (const c of cv.contatos.join(" · ").split(/\s*[·|]\s*/).filter(Boolean)) {
      for (const p of doc.splitTextToSize(c, wl)) { doc.text(p, xl, lat.y); lat.y += 4.3; }
      lat.y += 1;
    }
    lat.y += 5;
  }
  for (const s of lateral) {
    if (lat.y > 270) break;
    tituloLateral(s.destaque ? "Competências" : s.titulo);
    if (s.destaque) {
      for (const c of competenciasDe(s)) {
        if (lat.y > 280) break;
        const forte = s.destaque.includes(c);
        fonte(doc, "Lato", forte ? "bold" : "normal", 9.2, forte ? [255, 255, 255] : CLARO);
        doc.setFillColor(...(forte ? LARANJA : [120, 160, 180]));
        doc.circle(xl + 1, lat.y - 1.1, 0.8, "F");
        for (const p of doc.splitTextToSize(c, wl - 4)) { doc.text(p, xl + 4, lat.y); lat.y += 4.5; }
      }
    } else {
      for (const l of lerLinhas(s)) {
        const texto = l.tipo === "entrada" ? [l.titulo, l.detalhe, l.data].filter(Boolean) : [l.texto];
        texto.forEach((t, i) => {
          fonte(doc, "Lato", i === 0 && l.tipo === "entrada" ? "bold" : "normal", 8.8, i === 0 ? [255, 255, 255] : CLARO);
          for (const p of doc.splitTextToSize(t, wl)) { doc.text(p, xl, lat.y); lat.y += 4.2; }
        });
        lat.y += 1.5;
      }
    }
    lat.y += 5;
  }
}

function modeloElegante(doc, cv) {
  const TINTA = [31, 42, 68], OURO = [176, 141, 87], TEXTO = [45, 45, 50], SUAVE = [110, 110, 118];
  const M = 22, L = 210 - 2 * M, C = 105;
  const pg = new Pagina(doc, { topo: 22, fim: 280 });
  pg.y = 30;
  fonte(doc, "Crimson", "bold", 28, TINTA);
  doc.setCharSpace(0.8); doc.text(cv.nome.toUpperCase(), C, pg.y, { align: "center" }); doc.setCharSpace(0);
  pg.y += 8;
  if (cv.subtitulo) { fonte(doc, "Crimson", "normal", 13, OURO); doc.setCharSpace(1.2); doc.text(cv.subtitulo.toUpperCase(), C, pg.y, { align: "center" }); doc.setCharSpace(0); pg.y += 6.5; }
  if (cv.contatos.length) {
    fonte(doc, "Lato", "normal", 8.8, SUAVE);
    for (const l of doc.splitTextToSize(cv.contatos.join("   ·   "), L)) { doc.text(l, C, pg.y, { align: "center" }); pg.y += 4.3; }
  }
  pg.y += 3;
  doc.setDrawColor(...OURO); doc.setLineWidth(0.4); doc.line(C - 18, pg.y, C + 18, pg.y);
  pg.y += 10;
  for (const s of cv.secoes) {
    pg.espaco(20);
    fonte(doc, "Crimson", "bold", 12.5, TINTA);
    doc.setCharSpace(1.6);
    const t = s.titulo.toUpperCase();
    const w = doc.getTextWidth(t) + t.length * 1.6;
    doc.text(t, C, pg.y, { align: "center" });
    doc.setCharSpace(0);
    doc.setDrawColor(...OURO); doc.setLineWidth(0.3);
    doc.line(M, pg.y - 1.3, C - w / 2 - 5, pg.y - 1.3); doc.line(C + w / 2 + 5, pg.y - 1.3, M + L, pg.y - 1.3);
    pg.y += 8;
    if (s.destaque) {
      fonte(doc, "Lato", "normal", 9.8, TEXTO);
      const texto = competenciasDe(s).join("   ·   ");
      for (const l of doc.splitTextToSize(texto, L)) { pg.espaco(5); doc.text(l, C, pg.y, { align: "center" }); pg.y += 5; }
      pg.y += 2;
    } else {
      blocoDeLinhas(pg, lerLinhas(s), { x: M, largura: L, familia: "Lato", corpo: 10, corTexto: TEXTO, corSuave: SUAVE, corDestaque: TINTA, entrelinha: 5, marcador: "•", corMarcador: OURO });
    }
    pg.y += 5;
  }
}

function modeloModerno(doc, cv) {
  const AZUL = [31, 78, 99], LARANJA = [217, 130, 43], TEXTO = [36, 44, 52], SUAVE = [100, 112, 122];
  const M = 18, L = 210 - 2 * M;
  fonte(doc, "Lato", "normal", 9);
  const linhasContato = doc.splitTextToSize(cv.contatos.join("   ·   "), L);
  const altura = 26 + (cv.subtitulo ? 7 : 0) + linhasContato.length * 4.5;
  doc.setFillColor(...AZUL); doc.rect(0, 0, 210, altura, "F");
  doc.setFillColor(...LARANJA); doc.rect(0, altura, 210, 1.6, "F");
  let y = 17;
  fonte(doc, "Lato", "bold", 25, [255, 255, 255]); doc.text(cv.nome, M, y); y += 8;
  if (cv.subtitulo) { fonte(doc, "Lato", "normal", 13, [246, 200, 150]); doc.text(cv.subtitulo, M, y); y += 7; }
  fonte(doc, "Lato", "normal", 9, [214, 228, 235]);
  for (const l of linhasContato) { doc.text(l, M, y); y += 4.5; }
  const pg = new Pagina(doc, { topo: 20 });
  pg.y = altura + 12;
  for (const s of cv.secoes) {
    pg.espaco(18);
    doc.setFillColor(...LARANJA); doc.rect(M, pg.y - 3.6, 3.2, 3.2, "F");
    fonte(doc, "Lato", "bold", 12, AZUL); doc.setCharSpace(0.4); doc.text(s.titulo.toUpperCase(), M + 6, pg.y); doc.setCharSpace(0);
    pg.y += 7;
    if (s.destaque) {
      etiquetas(pg, competenciasDe(s), new Set(s.destaque), { x: M, largura: L, familia: "Lato", corpo: 10, fundo: [235, 241, 245], fundoDestaque: [31, 78, 99], cor: AZUL, corDestaque: [255, 255, 255] });
    } else {
      blocoDeLinhas(pg, lerLinhas(s), { x: M, largura: L, familia: "Lato", corpo: 10, corTexto: TEXTO, corSuave: SUAVE, corDestaque: AZUL, entrelinha: 4.9, corMarcador: LARANJA });
    }
    pg.y += 4;
  }
}

function modeloMinimalista(doc, cv) {
  const PRETO = [28, 30, 34], CINZA = [128, 134, 140], TEXTO = [52, 56, 62], LINHA = [222, 226, 230];
  const M = 18, ROT = 40, X = M + ROT, L = 210 - X - 18;
  const pg = new Pagina(doc, { topo: 22 });
  pg.y = 28;
  fonte(doc, "Lato", "bold", 26, PRETO); doc.text(cv.nome, M, pg.y); pg.y += 8;
  if (cv.subtitulo) { fonte(doc, "Lato", "normal", 12.5, CINZA); doc.text(cv.subtitulo, M, pg.y); pg.y += 6.5; }
  fonte(doc, "Lato", "normal", 9, TEXTO);
  for (const l of doc.splitTextToSize(cv.contatos.join("    "), 210 - 2 * M)) { doc.text(l, M, pg.y); pg.y += 4.4; }
  pg.y += 6;
  for (const s of cv.secoes) {
    pg.espaco(16);
    doc.setDrawColor(...LINHA); doc.setLineWidth(0.3); doc.line(M, pg.y - 5, 210 - 18, pg.y - 5);
    fonte(doc, "Lato", "bold", 8.8, CINZA); doc.setCharSpace(0.9);
    const titulo = doc.splitTextToSize(s.titulo.toUpperCase(), ROT - 6);
    titulo.forEach((t, i) => doc.text(t, M, pg.y + i * 4));
    doc.setCharSpace(0);
    pg.y += 0.2;
    if (s.destaque) {
      fonte(doc, "Lato", "normal", 10, TEXTO);
      for (const l of doc.splitTextToSize(competenciasDe(s).join("  ·  "), L)) { pg.espaco(5); doc.text(l, X, pg.y); pg.y += 5; }
    } else {
      blocoDeLinhas(pg, lerLinhas(s), { x: X, largura: L, familia: "Lato", corpo: 10, corTexto: TEXTO, corSuave: CINZA, corDestaque: PRETO, entrelinha: 4.9, marcador: "–", corMarcador: CINZA });
    }
    pg.y += 8;
  }
}

function modeloATS(doc, cv) {
  const PRETO = [20, 20, 20], CINZA = [80, 80, 80];
  const M = 18, L = 210 - 2 * M;
  const pg = new Pagina(doc, { topo: 20 });
  pg.y = 24;
  fonte(doc, "Lato", "bold", 20, PRETO); doc.text(cv.nome, M, pg.y); pg.y += 7;
  if (cv.subtitulo) { fonte(doc, "Lato", "bold", 11.5, PRETO); doc.text(cv.subtitulo, M, pg.y); pg.y += 6; }
  fonte(doc, "Lato", "normal", 9.5, CINZA);
  for (const l of doc.splitTextToSize(cv.contatos.join(" | "), L)) { doc.text(l, M, pg.y); pg.y += 4.5; }
  pg.y += 5;
  for (const s of cv.secoes) {
    pg.espaco(16);
    fonte(doc, "Lato", "bold", 11.5, PRETO); doc.text(s.titulo, M, pg.y);
    doc.setDrawColor(...PRETO); doc.setLineWidth(0.3); doc.line(M, pg.y + 1.8, M + L, pg.y + 1.8);
    pg.y += 7;
    const linhas = s.destaque ? [{ tipo: "texto", texto: competenciasDe(s).join(", ") }] : lerLinhas(s);
    blocoDeLinhas(pg, linhas, { x: M, largura: L, familia: "Lato", corpo: 10.5, corTexto: PRETO, corSuave: CINZA, corDestaque: PRETO, entrelinha: 5, marcador: "-", corMarcador: PRETO });
    pg.y += 4;
  }
}

const DESENHOS = { executivo: modeloExecutivo, elegante: modeloElegante, moderno: modeloModerno, minimalista: modeloMinimalista, ats: modeloATS };

/** Monta o PDF no modelo pedido e devolve o documento (o app chama doc.save). */
export async function montarPdf(JsPDF, cv, modelo, lerFonte) {
  const doc = new JsPDF({ unit: "mm", format: "a4" });
  await registrarFontes(doc, lerFonte);
  doc.setProperties({ title: `Currículo - ${cv.nome}`, author: cv.nome, subject: "Currículo", creator: "Vaga x Currículo" });
  (DESENHOS[modelo] || modeloExecutivo)(doc, cv);
  return doc;
}
