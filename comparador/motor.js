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
      // "Requisitos: SQL e Python" na mesma linha: o título muda a seção e o resto vale como conteúdo.
      const i = linha.indexOf(":");
      const resto = i >= 0 ? linha.slice(i + 1).trim() : "";
      const cabeca = resto ? linha.slice(0, i) : linha;
      if (ehTitulo(cabeca, TITULOS_DESEJAVEIS)) destino = desejavel;
      else if (ehTitulo(cabeca, TITULOS_OBRIGATORIOS)) destino = obrigatoria;
      else if (ehTitulo(cabeca, TITULOS_FIM) || ehTitulo(cabeca, TITULOS_APRESENTACAO)) destino = null;
      else { if (destino) destino.push(linha); continue; }
      if (resto && destino) destino.push(resto);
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

// ---------- dados da vaga: modalidade, nível, salário, carga horária ----------

const NIVEIS = [
  ["Estágio", /\bestagi(?:o|ari[oa]s?)\b|\binternship\b|\bintern\b/],
  ["Trainee", /\btrainee\b/],
  ["Júnior", /\bjunior\b|\bjr\.?(?=\s|$|\W)/],
  ["Pleno", /\bpleno\b|\bmid[- ]level\b/],
  ["Sênior", /\bsenior\b|\bsr\.?(?=\s|$|\W)/],
  ["Especialista", /\bespecialista\b|\bstaff\b/],
];
const CONTRATOS = [
  ["CLT", /\bclt\b|carteira assinada|\befetiv[oa]\b/],
  ["PJ", /\bpj\b|pessoa juridica/],
  ["Freelance", /freelanc|\bfreela\b|\bautonom[oa]\b|por projeto/],
  ["Jovem aprendiz", /\baprendiz\b/],
  ["Estágio", /\bestagi(?:o|ari[oa]s?)\b/],
  ["Trainee", /\btrainee\b/],
  ["Temporário", /\btemporari[oa]\b/],
];
const ESCOLARIDADES = [
  ["Ensino fundamental", /ensino fundamental/],
  ["Ensino médio", /ensino medio|nivel medio|segundo grau/],
  ["Técnico", /\b(?:curso |nivel |formacao )?tecnic[oa] (?:em|de|completo|concluido)|nivel tecnico|ensino tecnico/],
  ["Superior em andamento", /(?:superior|graduacao|faculdade|bacharelado|licenciatura|tecnologo)\s*(?:em\s*)?(?:andamento|cursando|incompleto)|cursando (?:ensino superior|graduacao|o \d|a partir do|\d)|estudantes? de (?:graduacao|ensino superior)|regularmente matriculad/],
  ["Superior completo", /(?:superior|graduacao|bacharelado|licenciatura|tecnologo)\s*completo|graduad[oa] em|formacao superior|ensino superior completo|nivel superior/],
  ["Especialização", /especializacao|pos-?graduacao|\bmba\b|lato sensu/],
  ["Mestrado", /\bmestrado\b|\bmestre\b/],
  ["Doutorado", /\bdoutorado\b|\bdoutor(?:a)?\b|\bphd\b/],
];
const OPORTUNIDADES = [
  ["Concurso público", /concurso publico|edital (?:n|de abertura)|banca organizadora|\bconcurso\b.*\bedital\b|\bedital\b.*\bconcurso\b/],
  ["Processo seletivo simplificado", /processo seletivo simplificado|seletivo simplificado|\bpss\b|contratacao temporaria/],
  ["Mestrado ou doutorado", /programa de pos-?graduacao|selecao (?:de|para) (?:mestrado|doutorado)|processo seletivo (?:de|para)? ?(?:o )?(?:curso de )?(?:mestrado|doutorado)|ingresso no (?:mestrado|doutorado)|stricto sensu/],
  ["Bolsa", /bolsa (?:de|para) (?:pesquisa|estudo|iniciacao|extensao|mestrado|doutorado)|\bbolsista\b|\bdti\b|\bpibic\b/],
  ["Jovem aprendiz", /\baprendiz\b/],
  ["Estágio", /\bestagi(?:o|ari[oa]s?)\b/],
  ["Trainee", /\btrainee\b/],
];
const BENEFICIO = /\bvale\b|auxilio|alimentacao|refeicao|transporte|gympass|wellhub|plano de saude|seguro|\bplr\b|\bbonus\b|premiacao|ajuda de custo/;
const SALARIO = /salario|remuneracao|\bbolsa\b|faixa salarial|\bsalary\b|\bcompensation\b|\bpagamento\b/;

function numeroBR(texto) {
  const v = Number(texto.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(v) ? v : null;
}

/** Lê do texto da vaga a modalidade, o nível, a faixa salarial e a carga horária. */
export function extrairDados(texto) {
  const alvo = normalizar(texto);
  const remoto = /\bremot[oa]\b|home ?office|anywhere|\bremote\b|teletrabalho|100% online|(?:curso|aulas|trabalho|modalidade) online|\bead\b|a distancia/.test(alvo);
  const hibrido = /\bhibrid[oa]\b|\bhybrid\b/.test(alvo);
  const presencial = /\bpresencial\b|\bon[- ]site\b|\bin[- ]office\b/.test(alvo);
  let modalidade = null;
  let alerta = null;
  if (hibrido) modalidade = "Híbrido";
  else if (remoto && presencial) { modalidade = "Confira"; alerta = "O texto cita remoto e presencial. Confira na plataforma antes de se candidatar."; }
  else if (remoto) modalidade = "Remoto";
  else if (presencial) modalidade = "Presencial";

  const niveis = NIVEIS.filter(([, r]) => r.test(alvo)).map(([n]) => n);

  const valores = [];
  const linhas = texto.split(/\r?\n/);
  const comValor = linhas.filter((l) => /r\$\s?\d/i.test(l));
  const preferidas = comValor.filter((l) => SALARIO.test(normalizar(l)));
  const semBeneficio = comValor.filter((l) => !BENEFICIO.test(normalizar(l)));
  for (const linha of preferidas.length ? preferidas : semBeneficio) {
    for (const m of linha.matchAll(/r\$\s?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:,\d{1,2})?)/gi)) {
      const v = numeroBR(m[1]);
      if (v !== null && v >= 300) valores.push(v);
    }
  }
  const salario = valores.length ? { minimo: Math.min(...valores), maximo: Math.max(...valores) } : null;

  const horas = alvo.match(/\b(\d{2})\s?(?:h|horas)(?:\s|\/)*(?:semanais|por semana|semana|weekly)/);
  const cargaHoraria = horas ? `${horas[1]}h semanais` : null;

  const contratos = CONTRATOS.filter(([, r]) => r.test(alvo)).map(([n]) => n);
  const escolaridade = ESCOLARIDADES.filter(([, r]) => r.test(alvo)).map(([n]) => n);
  const tipo = (OPORTUNIDADES.find(([, r]) => r.test(alvo)) || ["Emprego"])[0];

  return { modalidade, alerta, niveis, salario, cargaHoraria, contratos, escolaridade, tipo };
}

/** Diferença do salário da vaga para um valor de referência (ex.: renda atual). */
export function compararSalario(salario, referencia) {
  if (!salario || !referencia) return null;
  const base = salario.minimo;
  const diferenca = Math.round(((base - referencia) / referencia) * 1000) / 10;
  return { diferenca, maior: base > referencia, igual: base === referencia };
}

// ---------- resumo profissional a partir do que já está no currículo ----------

function juntar(lista) {
  if (lista.length <= 1) return lista.join("");
  return `${lista.slice(0, -1).join(", ")} e ${lista[lista.length - 1]}`;
}

/**
 * Monta um resumo em primeira pessoa usando só competências que aparecem no currículo
 * e que a vaga pede. Não acrescenta nada que o currículo não mostre.
 */
export function montarResumo(resultado, comparador, titulo) {
  const comportamental = (n) => comparador.porNome.get(n)?.area === "Comportamentais";
  const tecObr = resultado.obrigatoriosAtendidos.filter((n) => !comportamental(n));
  const tecDes = resultado.desejaveisAtendidos.filter((n) => !comportamental(n));
  const comp = [...resultado.obrigatoriosAtendidos, ...resultado.desejaveisAtendidos].filter(comportamental);
  if (!tecObr.length && !tecDes.length && !comp.length) return null;
  const frases = [];
  if (tecObr.length) frases.push(`Atuo com ${juntar(tecObr.slice(0, 6))}.`);
  if (tecDes.length) frases.push(`${tecObr.length ? "Também tenho" : "Tenho"} conhecimento em ${juntar(tecDes.slice(0, 4))}.`);
  if (comp.length) frases.push(`No trabalho, destaco ${juntar(comp.map((c) => c.toLowerCase()))}.`);
  const tituloLimpo = titulo && titulo.length <= 60 && !/[:|]/.test(titulo) ? titulo : null;
  frases.push(tituloLimpo ? `Busco uma oportunidade como ${tituloLimpo}.` : "Busco uma oportunidade para aplicar essas competências.");
  return frases.join(" ");
}

// ---------- preparação do texto antes de enviar para a IA ----------

/** Tira e-mail, telefone, CPF e links antes de o texto sair do aparelho. */
export function anonimizar(texto) {
  return texto
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[e-mail]")
    .replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, "[cpf]")
    .replace(/(?:\+?55\s?)?\(?\d{2}\)?\s?9?\d{4}[-\s]?\d{4}\b/g, "[telefone]")
    .replace(/https?:\/\/\S+|(?:www\.|linkedin\.com|github\.com)\S*/gi, "[link]");
}
