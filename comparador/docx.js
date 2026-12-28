// Currículo e carta em Word (.docx), montados no próprio navegador, sem biblioteca externa.
// Um .docx é um arquivo zip com alguns XML dentro; aqui o zip é gravado sem compressão.
import { lerLinhas } from "./pdf.js";

// ---------- zip ----------
const TABELA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
export function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = TABELA_CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Junta os arquivos ({ nome, texto }) num zip sem compressão. */
export function zipar(arquivos) {
  const enc = new TextEncoder();
  const partes = [];
  const central = [];
  let posicao = 0;
  for (const { nome, texto } of arquivos) {
    const nomeB = enc.encode(nome);
    const dados = enc.encode(texto);
    const crc = crc32(dados);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // nomes em UTF-8
    local.setUint16(8, 0, true); // sem compressão
    local.setUint32(14, crc, true);
    local.setUint32(18, dados.length, true);
    local.setUint32(22, dados.length, true);
    local.setUint16(26, nomeB.length, true);
    partes.push(new Uint8Array(local.buffer), nomeB, dados);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint16(8, 0x0800, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, dados.length, true);
    c.setUint32(24, dados.length, true);
    c.setUint16(28, nomeB.length, true);
    c.setUint32(42, posicao, true);
    central.push(new Uint8Array(c.buffer), nomeB);
    posicao += 30 + nomeB.length + dados.length;
  }
  const tamanhoCentral = central.reduce((s, p) => s + p.length, 0);
  const fim = new DataView(new ArrayBuffer(22));
  fim.setUint32(0, 0x06054b50, true);
  fim.setUint16(8, arquivos.length, true);
  fim.setUint16(10, arquivos.length, true);
  fim.setUint32(12, tamanhoCentral, true);
  fim.setUint32(16, posicao, true);
  const todas = [...partes, ...central, new Uint8Array(fim.buffer)];
  const saida = new Uint8Array(todas.reduce((s, p) => s + p.length, 0));
  let i = 0;
  for (const p of todas) { saida.set(p, i); i += p.length; }
  return saida;
}

// ---------- XML do Word ----------
const esc = (t) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';

function trecho(texto, { negrito = false, italico = false, cor = null, tamanho = null } = {}) {
  const props = [negrito && "<w:b/>", italico && "<w:i/>", cor && `<w:color w:val="${cor}"/>`, tamanho && `<w:sz w:val="${tamanho}"/><w:szCs w:val="${tamanho}"/>`].filter(Boolean).join("");
  return `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ""}<w:t xml:space="preserve">${esc(texto)}</w:t></w:r>`;
}
function paragrafo(trechos, { estilo = null, alinhar = null, antes = null, depois = null, tab = false } = {}) {
  const props = [
    estilo && `<w:pStyle w:val="${estilo}"/>`,
    tab && '<w:tabs><w:tab w:val="right" w:pos="9638"/></w:tabs>',
    (antes !== null || depois !== null) && `<w:spacing${antes !== null ? ` w:before="${antes}"` : ""}${depois !== null ? ` w:after="${depois}"` : ""}/>`,
    alinhar && `<w:jc w:val="${alinhar}"/>`,
  ].filter(Boolean).join("");
  return `<w:p>${props ? `<w:pPr>${props}</w:pPr>` : ""}${(Array.isArray(trechos) ? trechos : [trechos]).join("")}</w:p>`;
}

function estilos(cor) {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles ${W}>
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="21"/><w:szCs w:val="21"/><w:lang w:val="pt-BR"/></w:rPr></w:rPrDefault>
<w:pPrDefault><w:pPr><w:spacing w:after="80" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="40"/></w:pPr><w:rPr><w:b/><w:color w:val="${cor}"/><w:sz w:val="40"/><w:szCs w:val="40"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="80"/><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="${cor}"/></w:pBdr><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:caps/><w:color w:val="${cor}"/><w:sz w:val="23"/><w:szCs w:val="23"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="ListBullet"><w:name w:val="List Bullet"/><w:basedOn w:val="Normal"/><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr><w:spacing w:after="40"/><w:ind w:left="360" w:hanging="240"/></w:pPr></w:style>
</w:styles>`;
}
const NUMERACAO = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering ${W}><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="360" w:hanging="240"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`;

function documento(corpo, titulo) {
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document ${W}><w:body>${corpo}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  return [
    { nome: "[Content_Types].xml", texto: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>` },
    { nome: "_rels/.rels", texto: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>` },
    { nome: "word/_rels/document.xml.rels", texto: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/></Relationships>` },
    { nome: "docProps/core.xml", texto: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${esc(titulo)}</dc:title><dc:language>pt-BR</dc:language></cp:coreProperties>` },
    { nome: "word/document.xml", texto: doc },
  ];
}

const corHex = (cor) => (/^#?[0-9a-f]{6}$/i.test(cor || "") ? cor.replace("#", "").toUpperCase() : "1F4E5F");

/**
 * Currículo em Word, com a mesma estrutura do PDF (nome, contatos, seções, itens e experiências com data).
 * Fica numa coluna só, que é o formato que os sistemas de recrutamento leem melhor.
 */
export function curriculoDocx(cv, { cor = "#1f4e5f" } = {}) {
  const c = corHex(cor);
  const corpo = [paragrafo(trecho(cv.nome || "Currículo"), { estilo: "Title" })];
  if (cv.subtitulo) corpo.push(paragrafo(trecho(cv.subtitulo, { cor: "555555", tamanho: 24 }), { depois: 40 }));
  if (cv.contatos?.length) corpo.push(paragrafo(trecho(cv.contatos.join("  ·  "), { cor: "555555" }), { depois: 120 }));
  for (const secao of cv.secoes || []) {
    if (secao.titulo) corpo.push(paragrafo(trecho(secao.titulo), { estilo: "Heading1" }));
    if (secao.destaque) {
      const lista = secao.linhas.join(" · ").split(/\s*·\s*/).filter(Boolean);
      const forte = new Set(secao.destaque);
      corpo.push(paragrafo(lista.flatMap((item, i) => [i ? trecho("  ·  ", { cor: "888888" }) : "", trecho(item, { negrito: forte.has(item) })])));
      continue;
    }
    for (const l of lerLinhas(secao)) {
      if (l.tipo === "item") corpo.push(paragrafo(trecho(l.texto), { estilo: "ListBullet" }));
      else if (l.tipo === "entrada") {
        corpo.push(paragrafo([
          trecho(l.titulo, { negrito: true }),
          l.detalhe ? trecho(`  ·  ${l.detalhe}`, { cor: "444444" }) : "",
          l.data ? `<w:r><w:tab/></w:r>${trecho(l.data, { cor: "666666", italico: true })}` : "",
        ], { tab: Boolean(l.data), antes: 100, depois: 40 }));
      } else corpo.push(paragrafo(trecho(l.texto)));
    }
  }
  return montar(corpo.join(""), cv.nome, c);
}

/** Carta de apresentação em Word: um parágrafo por bloco do texto, com o nome no fim. */
export function cartaDocx(texto, { nome = "", cor = "#1f4e5f" } = {}) {
  const c = corHex(cor);
  const corpo = [];
  if (nome) corpo.push(paragrafo(trecho(nome, { negrito: true, cor: c, tamanho: 28 }), { depois: 240 }));
  for (const bloco of String(texto).split(/\n{2,}/)) {
    const linhas = bloco.split("\n");
    corpo.push(paragrafo(linhas.flatMap((l, i) => [i ? "<w:r><w:br/></w:r>" : "", trecho(l)]), { depois: 200, alinhar: linhas.length > 1 ? null : "both" }));
  }
  return montar(corpo.join(""), `Carta de apresentação${nome ? ` - ${nome}` : ""}`, c);
}

function montar(corpo, titulo, cor) {
  const arquivos = documento(corpo, titulo || "Documento");
  arquivos.splice(4, 0, { nome: "word/styles.xml", texto: estilos(cor) }, { nome: "word/numbering.xml", texto: NUMERACAO });
  return zipar(arquivos);
}

export const TIPO_DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
