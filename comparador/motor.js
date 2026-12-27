// Motor do comparador: mesma lógica de comparador/analise.py, para rodar no navegador.

const TITULOS_DESEJAVEIS = [
  "diferenciais?", "desejaveis?", "desejavel", "sera um diferencial", "seria um diferencial",
  "nice to have", "plus", "bonus", "conhecimentos? adicionais",
  "preferred qualifications?", "preferred", "good to have",
];
const TITULOS_OBRIGATORIOS = [
  "requisitos?", "obrigatorios?", "exigencias", "o que buscamos", "qualificacoes",
  "o que voce precisa ter", "o que esperamos", "requirements?", "qualifications?",
  "minimum qualifications?", "what you(?:'ll)? need", "responsabilidades", "atribuicoes", "responsibilities",
];
const TITULOS_FIM = [
  "beneficios", "o que oferecemos", "remuneracao", "etapas do processo", "benefits",
  "informacoes adicionais", "local de trabalho", "jornada",
];
const TITULOS_APRESENTACAO = ["sobre (?:a|o|nos)(?: .*)?", "about (?:us|the team|the company)", "quem somos"];

export function normalizar(texto) {
  return texto.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^\x00-\x7f]/g, "").toLowerCase();
}

function compilar(catalogo) {
  return catalogo.map((h) => ({ ...h, regex: h.padroes.map((p) => new RegExp(p)) }));
}

export class Comparador {
  constructor(catalogo) {
    this.catalogo = compilar(catalogo);
    this.ordem = new Map(catalogo.map((h, i) => [h.nome, i]));
    this.porNome = new Map(this.catalogo.map((h) => [h.nome, h]));
  }

  encontrar(texto) {
    const alvo = normalizar(texto);
    return new Set(this.catalogo.filter((h) => h.regex.some((r) => r.test(alvo))).map((h) => h.nome));
  }

  /** Linha original do texto onde a competência aparece, para mostrar como evidência. */
  evidencia(nome, texto) {
    const h = this.porNome.get(nome);
    for (const linha of texto.split(/\r?\n/)) {
      if (h.regex.some((r) => r.test(normalizar(linha)))) {
        const limpa = linha.replace(/\s+/g, " ").trim();
        return limpa.length > 160 ? `${limpa.slice(0, 157)}...` : limpa;
      }
    }
    return null;
  }

  separarVaga(texto) {
    const obrigatoria = [];
    const desejavel = [];
    let destino = obrigatoria;
    for (const linha of normalizar(texto).split(/\r?\n/)) {
      if (ehTitulo(linha, TITULOS_DESEJAVEIS)) { destino = desejavel; continue; }
      if (ehTitulo(linha, TITULOS_OBRIGATORIOS)) { destino = obrigatoria; continue; }
      if (ehTitulo(linha, TITULOS_FIM) || ehTitulo(linha, TITULOS_APRESENTACAO)) { destino = null; continue; }
      if (destino) destino.push(linha);
    }
    return [obrigatoria.join("\n"), desejavel.join("\n")];
  }

  requisitos(textoVaga) {
    const [parteObrigatoria, parteDesejavel] = this.separarVaga(textoVaga);
    let obrigatorios = this.encontrar(parteObrigatoria);
    const desejaveis = diferenca(this.encontrar(parteDesejavel), obrigatorios);
    if (obrigatorios.size === 0 && desejaveis.size === 0) obrigatorios = this.encontrar(textoVaga);
    return { obrigatorios, desejaveis };
  }

  comparar(textoVaga, textoCurriculo) {
    const { obrigatorios, desejaveis } = this.requisitos(textoVaga);
    const doCurriculo = this.encontrar(textoCurriculo);
    const ordenar = (conjunto) => [...conjunto].sort((a, b) => this.ordem.get(a) - this.ordem.get(b));
    const obrOk = intersecao(obrigatorios, doCurriculo);
    const desOk = intersecao(desejaveis, doCurriculo);
    const resultado = {
      obrigatoriosAtendidos: ordenar(obrOk),
      obrigatoriosFaltando: ordenar(diferenca(obrigatorios, doCurriculo)),
      desejaveisAtendidos: ordenar(desOk),
      desejaveisFaltando: ordenar(diferenca(desejaveis, doCurriculo)),
      outrasDoCurriculo: ordenar(diferenca(diferenca(doCurriculo, obrigatorios), desejaveis)),
      coberturaObrigatoria: cobertura(obrOk, obrigatorios),
      coberturaDesejavel: cobertura(desOk, desejaveis),
    };
    resultado.semRequisitos = obrigatorios.size === 0 && desejaveis.size === 0;
    resultado.nivel = nivel(resultado);
    resultado.evidencias = Object.fromEntries(
      [...resultado.obrigatoriosAtendidos, ...resultado.desejaveisAtendidos].map((n) => [n, this.evidencia(n, textoCurriculo)]),
    );
    resultado.plano = [...resultado.obrigatoriosFaltando, ...resultado.desejaveisFaltando].map((n) => {
      const h = this.porNome.get(n);
      return { nome: n, obrigatorio: obrigatorios.has(n), estudo: h.estudo, exemplo: h.exemplo };
    });
    return resultado;
  }
}

function ehTitulo(linha, titulos) {
  const limpa = linha.replace(/^[\s:\-•*#\t]+|[\s:\-•*#\t]+$/g, "");
  if (!limpa || limpa.length > 60) return false;
  return titulos.some((t) => new RegExp(`^(?:.*\\b)?${t}(?:\\b.*)?$`).test(limpa));
}

function intersecao(a, b) { return new Set([...a].filter((x) => b.has(x))); }
function diferenca(a, b) { return new Set([...a].filter((x) => !b.has(x))); }
function cobertura(atendidos, total) {
  return total.size ? Math.round((1000 * atendidos.size) / total.size) / 10 : null;
}
function nivel(r) {
  if (r.semRequisitos) return "Sem requisitos reconhecidos";
  if (r.coberturaObrigatoria === null) return "Vaga só com diferenciais";
  if (r.coberturaObrigatoria >= 80) return "Alta aderência";
  if (r.coberturaObrigatoria >= 50) return "Aderência média";
  return "Aderência baixa";
}

/** Primeira linha útil da vaga, para o histórico. */
export function tituloDaVaga(texto) {
  const linha = texto.split(/\r?\n/).map((l) => l.trim()).find((l) => l.length > 2) || "Vaga sem título";
  return linha.length > 70 ? `${linha.slice(0, 67)}...` : linha;
}
