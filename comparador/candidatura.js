// Respostas prontas para formulários, pretensão salarial, mensagens de acompanhamento,
// revisão do texto do currículo e idioma da vaga. Funções puras; a tela fica em app.js.
import { normalizar } from "./motor.js";

// ---------- respostas prontas ----------

/**
 * Perguntas que quase todo formulário de candidatura faz (Gupy, Sólides, InfoJobs...).
 * {cargo}, {empresa} e {pretensao} são trocados pelos dados da vaga na hora de copiar.
 */
export const PERGUNTAS_FORMULARIO = [
  { id: "sobre", pergunta: "Fale um pouco sobre você" },
  { id: "porque", pergunta: "Por que você quer trabalhar aqui?" },
  { id: "pretensao", pergunta: "Qual é a sua pretensão salarial?" },
  { id: "inicio", pergunta: "Quando você pode começar?" },
  { id: "horario", pergunta: "Qual é a sua disponibilidade de horário?" },
  { id: "forte", pergunta: "Qual é o seu ponto forte?" },
  { id: "melhorar", pergunta: "Qual é um ponto que você está desenvolvendo?" },
  { id: "futuro", pergunta: "Onde você se vê daqui a alguns anos?" },
];

const lista = (itens) => (itens.length <= 1 ? itens.join("") : `${itens.slice(0, -1).join(", ")} e ${itens.at(-1)}`);

/** Primeiras versões das respostas, montadas só com o que está no currículo. A pessoa edita e o app guarda. */
export function respostasModelo({ cvTexto = "", competencias = [] }) {
  const linhas = cvTexto.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const formacao = linhas.find((l) => /bacharel|graduac|tecnolog|engenharia|licenciatura|tecnico|técnico|curso superior|especializa/i.test(l)) || "";
  const top = competencias.slice(0, 4);
  return {
    sobre: `Sou ${formacao ? `formada em ${formacao.replace(/^[-•·]\s*/, "").replace(/\s*[|(].*$/, "")}` : "profissional da área"}${top.length ? ` e trabalho com ${lista(top)}` : ""}. [Conte em uma frase sua experiência mais ligada à vaga e um resultado.] Busco uma oportunidade como {cargo} para aplicar e ampliar esses conhecimentos.`,
    porque: "Quero trabalhar na {empresa} porque [o que te atrai na empresa: o produto, o setor, a forma de trabalhar]. A vaga de {cargo} combina com o que já fiz" + (top.length ? `, principalmente com ${lista(top.slice(0, 2))},` : "") + " e com o que quero desenvolver agora.",
    pretensao: "{pretensao}",
    inicio: "Posso começar imediatamente.",
    horario: "Tenho disponibilidade [integral / pela manhã / pela tarde], de segunda a sexta.",
    forte: top.length ? `Aprender rápido e aplicar na prática: [um exemplo real usando ${top[0]}].` : "[Um ponto forte com um exemplo real.]",
    melhorar: "[Um ponto real que você está desenvolvendo] e o que você já está fazendo para melhorar (curso, prática, projeto).",
    futuro: "Quero estar mais experiente como {cargo}, assumindo projetos maiores e ajudando a equipe com [área que você quer aprofundar].",
  };
}

/** Troca os campos da resposta pelos dados da vaga. Colchetes ficam para a pessoa completar. */
export function preencherResposta(texto, { cargo = "", empresa = "", pretensao = "" }) {
  return (texto || "")
    .replace(/\{cargo\}/g, cargo || "esta vaga")
    .replace(/\{empresa\}/g, empresa || "empresa")
    .replace(/\{pretensao\}/g, pretensao || "[sua pretensão salarial]")
    .replace(/na empresa\b/g, "nesta empresa");
}

/** Nome da empresa na vaga, quando o texto diz ("Empresa: X", "sobre a X", segunda linha "X · Cidade"). */
export function empresaDaVaga(texto) {
  const t = texto || "";
  const m = t.match(/^\s*(?:empresa|company|contratante)\s*[:\-]\s*(.{2,60})$/im) || t.match(/^[^\n]*\n\s*([^\n·|]{2,50})\s*[·|]/);
  return m ? m[1].trim().replace(/[.,;]$/, "") : "";
}

// ---------- pretensão salarial ----------

const PALAVRAS_VAZIAS = new Set(["de", "da", "do", "em", "e", "a", "o", "para", "com", "jr", "junior", "pleno", "senior", "i", "ii", "iii", "vaga", "estagio", "estagiario", "estagiaria"]);
const palavras = (t) => new Set(normalizar(t || "").split(/[^a-z0-9]+/).filter((p) => p.length > 1 && !PALAVRAS_VAZIAS.has(p)));

function parecido(a, b) {
  const x = palavras(a);
  const y = palavras(b);
  if (!x.size || !y.size) return 0;
  const comuns = [...x].filter((p) => y.has(p)).length;
  return comuns / Math.min(x.size, y.size);
}

const percentil = (ordenados, p) => {
  const i = (ordenados.length - 1) * p;
  const a = Math.floor(i);
  return Math.round(ordenados[a] + (ordenados[Math.ceil(i)] - ordenados[a]) * (i - a));
};

/**
 * Faixa de salário para um cargo, a partir das vagas com salário que a pessoa já viu.
 * Usa só vagas de título parecido; com menos de 3, usa todas e avisa.
 */
export function faixaSalarial(cargo, vagas) {
  const comSalario = vagas.filter((v) => v.salario?.minimo > 0);
  const parecidas = comSalario.filter((v) => parecido(cargo, v.titulo) >= 0.5);
  const base = parecidas.length >= 3 ? parecidas : comSalario;
  if (base.length < 2) return null;
  const valores = base.map((v) => (v.salario.minimo + (v.salario.maximo || v.salario.minimo)) / 2).sort((a, b) => a - b);
  return {
    n: base.length,
    parecidas: parecidas.length >= 3,
    minimo: percentil(valores, 0.25),
    mediana: percentil(valores, 0.5),
    maximo: percentil(valores, 0.75),
  };
}

export function textoPretensao(faixa, referencia, formatar) {
  if (faixa) return `Minha pretensão é de ${formatar(faixa.mediana)} a ${formatar(faixa.maximo)} por mês, mas estou aberta a conversar sobre o pacote completo de benefícios.`;
  if (referencia) return `Minha pretensão é a partir de ${formatar(referencia)} por mês, mas estou aberta a conversar sobre o pacote completo de benefícios.`;
  return "";
}

// ---------- mensagens ----------

/** Mensagem de acompanhamento para quem se candidatou e ainda não teve resposta. */
export function mensagemAcompanhamento({ titulo, nome = "", dias = 7 }) {
  return `Olá! Tudo bem?

Me candidatei à vaga de ${titulo} há ${dias === 1 ? "1 dia" : `${dias} dias`} e queria saber se o processo seletivo já tem novidades. Continuo muito interessada na oportunidade e fico à disposição para enviar qualquer informação ou conversar.

Obrigada pela atenção!${nome ? `\n${nome}` : ""}`;
}

/** Agradecimento depois da entrevista, para enviar no mesmo dia ou no dia seguinte. */
export function mensagemAgradecimento({ titulo, nome = "" }) {
  return `Olá! Tudo bem?

Obrigada pela conversa sobre a vaga de ${titulo}. Gostei de conhecer mais sobre a equipe e o trabalho, e fiquei ainda mais interessada na oportunidade. [Cite um ponto da conversa que chamou sua atenção.]

Fico à disposição para os próximos passos.${nome ? `\n${nome}` : ""}`;
}

// ---------- revisão do texto do currículo ----------

const REGRAS = [
  { re: /\bresponsavel (por|pelo|pela)\b/, problema: "\"Responsável por\" descreve a função, não o que você fez.", sugestao: "Comece com um verbo de ação: gerenciei, organizei, coordenei, desenvolvi." },
  { re: /\b(auxiliar|auxiliei|auxiliava|ajudava|ajudei) (no|na|em|a)\b/, problema: "\"Auxiliei\" ou \"ajudei\" esconde a sua parte no trabalho.", sugestao: "Diga exatamente o que você fez: \"conferi\", \"atualizei\", \"montei\", \"atendi\"." },
  { re: /\bparticipei (de|do|da)\b/, problema: "\"Participei de\" não mostra a sua contribuição.", sugestao: "Diga qual foi a sua parte: \"desenvolvi o módulo X\", \"apresentei os resultados\"." },
  { re: /\b(proativ[oa]|dinamic[oa]|comunicativ[oa]|esforcad[oa]|dedicad[oa]|focad[oa] em resultados?|perfeccionista|apaixonad[oa])\b/, lista: true, problema: "Adjetivo que todo currículo usa e que não prova nada.", sugestao: "Troque por um fato que mostre a qualidade: um prazo cumprido, um elogio recebido, um resultado." },
  { re: /\b(boa|otima|excelente) comunicacao\b|\btrabalho em equipe\b|\bfacilidade (de|em) aprend/, lista: true, problema: "Competência comportamental sem exemplo.", sugestao: "Mostre com um caso: \"treinei 3 colegas no sistema novo\", \"apresentei o relatório para a diretoria\"." },
  { re: /\ba nivel de\b/, problema: "\"A nível de\" é considerado erro na norma culta.", sugestao: "Use \"em nível de\", \"quanto a\" ou só tire a expressão." },
  { re: /\betc\.?\b|\bentre outr[oa]s\b/, problema: "\"Etc.\" e \"entre outros\" deixam a lista vaga.", sugestao: "Cite só o que importa para a vaga e corte o resto." },
  { re: /\b(conhecimento basico|nocoes de|nocao de)\b/, problema: "\"Noções\" ou \"conhecimento básico\" enfraquece a competência.", sugestao: "Diga o que você já fez com ela, ou deixe só o nome da ferramenta." },
  { re: /\btenho experiencia\b|\bpossuo\b/, problema: "\"Possuo\" e \"tenho experiência\" deixam a frase passiva.", sugestao: "Mostre a experiência com um verbo no passado: \"analisei\", \"desenvolvi\"." },
];

/** Aponta frases fracas do currículo, com a linha e uma sugestão. Não reescreve nada sozinho. */
export function revisarTexto(texto) {
  const achados = [];
  const linhas = (texto || "").split(/\r?\n/);
  let experiencia = false;
  let itensExperiencia = 0;
  let comNumero = 0;
  linhas.forEach((original, i) => {
    const l = original.trim();
    if (!l) return;
    const n = normalizar(l);
    if (/^(experiencia|historico profissional)/.test(n) && l.length < 40) { experiencia = true; return; }
    if (/^(formacao|educacao|projetos|idiomas|cursos|competencias|habilidades|certificac)/.test(n) && l.length < 40) { experiencia = false; return; }
    const listaDeCompetencias = (l.match(/[,;·|]/g) || []).length >= 3;
    for (const r of REGRAS) if (!(listaDeCompetencias && r.lista) && r.re.test(n)) achados.push({ linha: i + 1, trecho: l.length > 90 ? `${l.slice(0, 87)}...` : l, problema: r.problema, sugestao: r.sugestao });
    if (l.split(/\s+/).length > 40) achados.push({ linha: i + 1, trecho: `${l.slice(0, 87)}...`, problema: "Frase muito longa (mais de 40 palavras).", sugestao: "Divida em dois itens curtos, cada um com uma ação e um resultado." });
    if (experiencia && /^[-•·*]/.test(l)) {
      itensExperiencia += 1;
      if (/\d/.test(l)) comNumero += 1;
    }
  });
  if (itensExperiencia >= 3 && comNumero === 0) {
    achados.push({ linha: null, trecho: "", problema: "Nenhum item da experiência tem número.", sugestao: "Inclua números reais em pelo menos 2 itens: quantidade, tempo economizado, porcentagem, pessoas atendidas." });
  }
  return achados;
}

// ---------- idioma da vaga ----------

const EN = /\b(the|and|you|with|for|our|will|experience|skills|requirements|team|work|years|ability|strong|knowledge|we are|looking)\b/g;
const ES = /\b(el|los|las|del|para|con|experiencia|conocimientos|requisitos|equipo|trabajo|anos|buscamos|empresa|ofrecemos|habilidades|usted|tu|y)\b/g;
const PT = /\b(de|para|com|voce|experiencia|requisitos|equipe|trabalho|anos|conhecimento|vaga|empresa|nao|sao|e|ou)\b/g;
const SO_ES = /\b(el|los|las|del|buscamos|ofrecemos|conocimientos|equipo|usted|y|desarrollo|trabajar|nuestro|nuestra)\b/g;

/** "pt", "en" ou "es", contando palavras comuns de cada língua. */
export function idiomaDaVaga(texto) {
  const t = normalizar(texto || "");
  const en = (t.match(EN) || []).length;
  const pt = (t.match(PT) || []).length;
  const so = (t.match(SO_ES) || []).length;
  if (en >= 8 && en > pt * 1.5) return "en";
  if (so >= 6 && so * 2 > (t.match(/\b(nao|sao|voce|equipe|conhecimento|desenvolvimento|trabalhar|nosso|nossa)\b/g) || []).length * 3) return "es";
  return "pt";
}
export { ES as PALAVRAS_ES };

// ---------- ajuste do currículo com IA ----------

const CONTATO = /@|\(?\d{2}\)?\s?9?\d{4}[-\s]?\d{4}|linkedin|github|portf[oó]lio|https?:\/\/|www\./i;

/**
 * Antes de ir para a IA, o app tira e-mail, telefone e links do currículo. Depois, recoloca as linhas
 * de contato do original que sumiram, logo abaixo do nome.
 */
export function restaurarContatos(original, ajustado) {
  const linhasAj = ajustado.split(/\r?\n/);
  const temAj = new Set(linhasAj.map((l) => l.trim()));
  const faltam = original.split(/\r?\n/).slice(0, 12).map((l) => l.trim()).filter((l) => l && CONTATO.test(l) && !temAj.has(l));
  if (!faltam.length) return ajustado;
  const semPlaceholder = linhasAj.filter((l) => !/\[(e-?mail|telefone|link|contato)[^\]]*\]/i.test(l));
  return [semPlaceholder[0], ...faltam, ...semPlaceholder.slice(1)].join("\n");
}

/** Competências do catálogo que aparecem no texto da IA e não estavam no currículo: sinal de invenção. */
export function competenciasNovas(original, ajustado, comparador) {
  const antes = comparador.encontrar(original);
  return [...comparador.encontrar(ajustado)].filter((n) => !antes.has(n));
}

/** Coloca uma frase como item no fim da seção escolhida do currículo (ou cria a seção, se não existir). */
export function inserirNaSecao(texto, secao, frase) {
  const linhas = texto.replace(/\s+$/, "").split(/\r?\n/);
  const alvo = normalizar(secao);
  const ehTitulo = (l) => l.trim().length > 2 && l.trim().length < 40 && !/^[-•·*]/.test(l.trim()) && !/[.:;,]$/.test(l.trim()) && /^[A-ZÀ-Ú]/.test(l.trim());
  const inicio = linhas.findIndex((l) => ehTitulo(l) && normalizar(l.trim()).startsWith(alvo));
  const item = `- ${frase.replace(/^[-•·*]\s*/, "")}`;
  if (inicio < 0) return `${linhas.join("\n")}\n\n${secao}\n${item}`;
  let fim = linhas.length;
  for (let i = inicio + 1; i < linhas.length; i += 1) {
    if (ehTitulo(linhas[i]) && /^(experiencia|formacao|educacao|projetos|competencias|habilidades|conhecimentos|idiomas|cursos|certificac|resumo|perfil|objetivo|atividades|voluntariado|premios|publicac)/.test(normalizar(linhas[i].trim()))) { fim = i; break; }
  }
  let pos = fim;
  while (pos > inicio + 1 && !linhas[pos - 1].trim()) pos -= 1;
  linhas.splice(pos, 0, item);
  return linhas.join("\n");
}

// ---------- correções do currículo, a partir da checagem para sistemas de recrutamento ----------

const PADRAO_TITULOS = [
  ["Experiência profissional", /^(experiencias?( profissiona(l|is))?|experiencias? de trabalho|historico profissional|atuacao profissional|trajetoria profissional|professional experience|work experience|experience)$/],
  ["Formação", /^(escolaridade|formacao academica|formacao escolar|educacao|academico|education)$/],
  ["Competências", /^(habilidades|habilidades tecnicas|conhecimentos|conhecimentos tecnicos|competencias tecnicas|ferramentas|tecnologias|skills|hard skills)$/],
];
const pareceTitulo = (l) => {
  const t = l.trim().replace(/[:\s]+$/, "");
  return t.length > 2 && t.length <= 40 && !/^[-•·*]/.test(t) && !/[.;,@]$/.test(t);
};

/**
 * Troca títulos de seção por nomes que os sistemas de recrutamento reconhecem
 * ("Histórico profissional" → "Experiência profissional", "Habilidades" → "Competências").
 * Se não houver seção de competências, cria uma com as competências que o currículo já mostra.
 */
export function padronizarTitulos(texto, comparador = null) {
  const trocas = [];
  const linhas = texto.split(/\r?\n/).map((l) => {
    if (!pareceTitulo(l)) return l;
    const n = normalizar(l.trim().replace(/[:\s]+$/, ""));
    for (const [nome, re] of PADRAO_TITULOS) {
      if (re.test(n) && normalizar(nome) !== n) { trocas.push([l.trim().replace(/[:\s]+$/, ""), nome]); return nome; }
    }
    return l;
  });
  let saida = linhas.join("\n");
  const temComp = linhas.some((l) => pareceTitulo(l) && /^(competencias|habilidades|conhecimentos)/.test(normalizar(l.trim())));
  if (!temComp && comparador) {
    const achadas = [...comparador.encontrar(texto)];
    if (achadas.length) { saida = `${saida.replace(/\s+$/, "")}\n\nCompetências\n${achadas.join(" · ")}`; trocas.push(["(nova seção)", "Competências"]); }
  }
  return { texto: saida, trocas };
}

/** Tira ícones e emojis e troca as barras verticais por pontos, que os sistemas leem como texto comum. */
export function limparFormatacao(texto, simbolos) {
  return texto
    .split(/\r?\n/)
    .map((l) => l.replace(simbolos, "").replace(/\s*\|\s*/g, " · ").replace(/\t+/g, " ").replace(/^\s*·\s*|\s*·\s*$/g, "").replace(/ {2,}/g, " ").trim())
    .join("\n");
}

/** Coloca a seção "Resumo profissional" logo depois do nome e dos contatos. */
export function inserirResumo(texto, resumo) {
  if (!resumo?.trim()) return texto;
  const linhas = texto.replace(/\s+$/, "").split(/\r?\n/);
  let i = 0;
  while (i < linhas.length && i < 8 && !(pareceTitulo(linhas[i]) && i > 0 && /^[A-ZÀ-Ú]/.test(linhas[i].trim()) && linhas[i].trim().split(/\s+/).length <= 4 && !/[@\d|]/.test(linhas[i]))) i += 1;
  if (i >= linhas.length || i >= 8) i = Math.min(linhas.length, Math.max(1, linhas.findIndex((l, k) => k > 0 && !l.trim())));
  if (i < 1) i = 1;
  linhas.splice(i, 0, ...(linhas[i - 1]?.trim() ? [""] : []), "Resumo profissional", resumo.trim(), "");
  return linhas.join("\n").replace(/\n{3,}/g, "\n\n");
}

/**
 * Linha de experiência que a pessoa contou para uma competência que a vaga pede.
 * termo: a palavra da vaga (ex.: Django); oQueFez: o que ela fez; onde: empresa, projeto ou curso.
 */
export function linhaDeExperiencia({ termo, oQueFez, onde = "", resultado = "" }) {
  let frase = (oQueFez || "").trim().replace(/[.;\s]+$/, "");
  if (!frase) return "";
  frase = frase[0].toUpperCase() + frase.slice(1);
  if (termo && !normalizar(frase).includes(normalizar(termo))) frase += `, com ${termo}`;
  if (onde.trim()) frase += ` (${onde.trim().replace(/[.;\s]+$/, "")})`;
  const r = resultado.trim().replace(/[.;\s]+$/, "");
  if (r) frase += `. Resultado: ${r[0].toLowerCase()}${r.slice(1)}`;
  return `${frase}.`;
}

/**
 * Tira do texto ajustado as competências que a pessoa disse que não tem: numa lista (separada por · ou vírgula)
 * sai só o item; numa frase, sai a linha inteira.
 */
export function tirarCompetencias(texto, nomes, comparador) {
  const fora = new Set(nomes);
  if (!fora.size) return texto;
  const temFora = (t) => [...comparador.encontrar(t)].some((n) => fora.has(n));
  return texto.split(/\r?\n/).flatMap((linha) => {
    if (!temFora(linha)) return [linha];
    const sep = linha.includes("·") ? "·" : linha.includes(",") ? "," : null;
    if (sep) {
      const [rotulo, resto] = /^[^·,]{1,30}:\s/.test(linha) ? [linha.slice(0, linha.indexOf(":") + 2), linha.slice(linha.indexOf(":") + 2)] : ["", linha];
      const itens = resto.split(sep).map((x) => x.trim()).filter((x) => x && !temFora(x));
      return itens.length ? [rotulo + itens.join(sep === "·" ? " · " : ", ")] : [];
    }
    return [];
  }).join("\n");
}

/** Requisitos que faltam, agrupados pela área do catálogo, com as comportamentais por último. */
export function agruparFaltando(nomes, comparador) {
  const grupos = new Map();
  for (const n of [...new Set(nomes)]) {
    const area = comparador.porNome.get(n)?.area || "Outras";
    if (!grupos.has(area)) grupos.set(area, []);
    grupos.get(area).push(n);
  }
  const ultimo = (a) => (/comportament|requisitos gerais/i.test(a) ? 1 : 0);
  return [...grupos.entries()].sort((a, b) => ultimo(a[0]) - ultimo(b[0])).map(([area, itens]) => ({ area, itens }));
}

/** Coloca a palavra no fim da seção de competências (na mesma linha, se ela for uma lista). */
export function adicionarCompetencia(texto, termo) {
  const linhas = texto.replace(/\s+$/, "").split(/\r?\n/);
  const inicio = linhas.findIndex((l) => pareceTitulo(l) && /^(competencias|habilidades|conhecimentos)/.test(normalizar(l.trim())));
  if (inicio < 0) return `${linhas.join("\n")}\n\nCompetências\n${termo}`;
  let ultima = inicio;
  for (let i = inicio + 1; i < linhas.length; i += 1) {
    const l = linhas[i].trim();
    if (!l) { if (ultima > inicio) break; continue; }
    if (pareceTitulo(l) && /^[A-ZÀ-Ú]/.test(l) && !/[·,]/.test(l) && i > inicio + 1) break;
    ultima = i;
  }
  if (ultima === inicio) { linhas.splice(inicio + 1, 0, termo); return linhas.join("\n"); }
  const l = linhas[ultima];
  if (normalizar(l).includes(normalizar(termo))) return texto;
  if (/·/.test(l)) linhas[ultima] = `${l.replace(/[\s.]+$/, "")} · ${termo}`;
  else if (/,/.test(l)) linhas[ultima] = `${l.replace(/[\s.]+$/, "")}, ${termo}`;
  else linhas.splice(ultima + 1, 0, /^[-•·*]/.test(l.trim()) ? `- ${termo}` : termo);
  return linhas.join("\n");
}

// ---------- perfil do primeiro acesso ----------

export const AREAS = {
  "Dados e BI": "analista de dados",
  Desenvolvimento: "desenvolvedor",
  "Suporte e TI": "suporte técnico",
  Administrativo: "assistente administrativo",
  "Financeiro e contábil": "assistente financeiro",
  "Recursos humanos": "assistente de RH",
  "Atendimento e vendas": "atendente",
  Comércio: "vendedor",
  Saúde: "técnico de enfermagem",
  Educação: "professor",
  Logística: "auxiliar de logística",
  Indústria: "operador de produção",
  "Construção e manutenção": "auxiliar de manutenção",
  Alimentação: "auxiliar de cozinha",
  "Serviços gerais": "auxiliar de serviços gerais",
  "Beleza e estética": "esteticista",
  Jurídico: "assistente jurídico",
  Engenharia: "engenheiro",
  Marketing: "marketing",
  Design: "designer",
};
export const NIVEIS_PERFIL = ["Jovem aprendiz", "Estágio", "Trainee", "Primeiro emprego", "Júnior", "Pleno", "Sênior"];
export const CONTRATOS_PERFIL = ["Qualquer", "CLT", "PJ", "Freelance", "Temporário"];
const CONTRATO_DO_NIVEL = { "Jovem aprendiz": "Jovem aprendiz", Estágio: "Estágio", Trainee: "Trainee" };

/** Busca inicial a partir do perfil: termo, onde procurar e tipo de oportunidade. */
export function buscaDoPerfil(perfil) {
  const base = (perfil.areaOutra?.trim() || AREAS[perfil.area] || "").toLowerCase();
  const nivel = perfil.nivel || "";
  let termo = base;
  if (nivel === "Estágio") termo = base ? `estágio ${base.replace(/^(analista|assistente|desenvolvedor|engenheiro|professor|atendente) (de |em )?/, "")}` : "estágio";
  else if (nivel === "Jovem aprendiz") termo = base ? `jovem aprendiz ${base.replace(/^(analista|assistente|desenvolvedor|engenheiro|professor|atendente) (de |em )?/, "")}`.trim() : "jovem aprendiz";
  else if (nivel === "Trainee") termo = base ? `trainee ${base}` : "trainee";
  else if (["Júnior", "Pleno", "Sênior"].includes(nivel) && base) termo = `${base} ${nivel.toLowerCase()}`;
  else if (nivel === "Primeiro emprego" && base) termo = `${base} sem experiência`;
  // Presencial: na cidade escolhida, no estado todo ou em qualquer lugar do Brasil (para quem quer se mudar).
  const presencial = perfil.ondePresencial || "cidade";
  const contrato = perfil.contrato && perfil.contrato !== "Qualquer" ? perfil.contrato : "";
  return {
    termo: termo.replace(/\s+/g, " ").trim(),
    onde: perfil.modalidade === "remoto" ? "remoto" : presencial === "brasil" ? "brasil" : "local",
    uf: presencial === "brasil" ? "" : perfil.uf || "",
    cidade: presencial === "cidade" ? perfil.cidade || "" : "",
    contrato: CONTRATO_DO_NIVEL[nivel] || contrato,
  };
}

// ---------- como se candidatar (e-mail, WhatsApp, link) ----------

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const URL_VAGA = /https?:\/\/[^\s<>"')\]]+/g;
const TELEFONE = /(?:\+?55\s?)?\(?\b(\d{2})\)?\s?(9\s?\d{4})[-.\s]?(\d{4})\b/g;

/**
 * Lê no texto da vaga como ela recebe candidaturas: e-mail, WhatsApp, link do formulário,
 * e o assunto pedido para o e-mail, quando a vaga diz ("assunto: Vaga Auxiliar").
 */
export function comoSeCandidatar(texto) {
  const t = texto || "";
  const emails = [...new Set((t.match(EMAIL) || []).map((e) => e.replace(/[.,;]+$/, "").toLowerCase()))]
    .filter((e) => !/\.(png|jpe?g|gif|webp)$/.test(e));
  const links = [...new Set((t.match(URL_VAGA) || []).map((u) => u.replace(/[.,;:!?]+$/, "")))]
    .filter((u) => !/\.(png|jpe?g|gif|webp|svg)(\?|$)/i.test(u));
  const whatsapps = [];
  for (const linha of t.split(/\r?\n/)) {
    const zap = /whats|zap|wpp|wa\.me/i.test(linha);
    for (const m of linha.matchAll(TELEFONE)) {
      if (!zap && !/telefone|contato|ligar|currículo|curriculo|envie|enviar/i.test(linha)) continue;
      const numero = `55${m[1]}${m[2].replace(/\s/g, "")}${m[3]}`;
      if (!whatsapps.some((w) => w.numero === numero)) whatsapps.push({ numero, exibir: `(${m[1]}) ${m[2].replace(/\s/g, "")}-${m[3]}`, certeza: zap });
    }
  }
  for (const m of t.matchAll(/wa\.me\/(\d{12,13})/g)) if (!whatsapps.some((w) => w.numero === m[1])) whatsapps.push({ numero: m[1], exibir: m[1], certeza: true });
  const assunto = (t.match(/assunto\s*(?:do e-?mail)?\s*[:\-–]?\s*["“']?([^"”'\n]{3,80})/i) || [])[1]?.trim().replace(/[.;]+$/, "") || "";
  return { emails, links, whatsapps: whatsapps.sort((a, b) => b.certeza - a.certeza), assunto };
}

/** Texto curto que acompanha o currículo no e-mail ou no WhatsApp. */
export function textoDeEnvio({ titulo, nome = "", resumo = "" }) {
  return `Olá! Tudo bem?

Tenho interesse na vaga de ${titulo} e envio meu currículo em anexo.${resumo ? ` ${resumo}` : ""}

Fico à disposição para uma conversa.${nome ? `\n\n${nome}` : ""}`;
}

/** A vaga pede carta de apresentação? Então ela vai no corpo do e-mail por padrão. */
export function pedeCarta(texto) {
  return /carta de apresenta|cover letter|carta de motiva/i.test(texto || "");
}

// ---------- currículo montado por partes, para quem não tem um pronto ----------

/**
 * Monta o texto do currículo a partir dos campos, já com os títulos que os sistemas de recrutamento reconhecem.
 * experiencias: [{ cargo, empresa, inicio, fim, atividades }]; formacoes: [{ curso, instituicao, conclusao }].
 */
export function montarCurriculoDeCampos(d) {
  const limpa = (t) => String(t ?? "").trim();
  const linhas = (t) => limpa(t).split(/\r?\n/).map((l) => l.trim().replace(/^[-•·*]\s*/, "")).filter(Boolean);
  const partes = [];
  partes.push(limpa(d.nome) || "Seu nome");
  const contatos = [d.cidade, d.telefone, d.email, d.link].map(limpa).filter(Boolean);
  if (contatos.length) partes.push(contatos.join(" · "));
  if (limpa(d.objetivo)) partes.push("", "Resumo profissional", limpa(d.objetivo));
  const exps = (d.experiencias || []).filter((e) => limpa(e.cargo) || limpa(e.empresa));
  if (exps.length) {
    partes.push("", "Experiência profissional");
    for (const e of exps) {
      const periodo = [limpa(e.inicio), limpa(e.fim) || (limpa(e.inicio) ? "atual" : "")].filter(Boolean).join(" a ");
      partes.push([limpa(e.cargo), limpa(e.empresa)].filter(Boolean).join(" · ") + (periodo ? ` (${periodo})` : ""));
      for (const a of linhas(e.atividades)) partes.push(`- ${a[0].toUpperCase()}${a.slice(1)}`);
    }
  }
  const forms = (d.formacoes || []).filter((f) => limpa(f.curso));
  if (forms.length) {
    partes.push("", "Formação");
    for (const f of forms) partes.push([limpa(f.curso), limpa(f.instituicao)].filter(Boolean).join(" · ") + (limpa(f.conclusao) ? ` (${limpa(f.conclusao)})` : ""));
  }
  if (linhas(d.cursos).length) partes.push("", "Cursos e certificações", ...linhas(d.cursos).map((c) => `- ${c}`));
  const comps = limpa(d.competencias).split(/[,;\n]/).map((c) => c.trim()).filter(Boolean);
  if (comps.length) partes.push("", "Competências", comps.join(" · "));
  if (linhas(d.idiomas).length) partes.push("", "Idiomas", ...linhas(d.idiomas));
  return partes.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

// ---------- retorno das candidaturas ----------

/** Candidaturas enviadas há 15 dias ou mais, sem resposta registrada e sem pergunta recente. */
export function retornosPendentes(historico, hoje = new Date(), dias = 15) {
  const limite = (d) => (hoje - new Date(`${d}T12:00:00`)) / 86400000;
  return historico.filter((h) => h.status === "candidatei" && h.candidatouEm && limite(h.candidatouEm) >= dias
    && (!h.perguntouRetorno || limite(h.perguntouRetorno) >= dias));
}

/** Texto para colar no perfil das plataformas (Gupy, LinkedIn, Indeed): resumo e competências com as palavras da vaga. */
export function textoParaPerfil({ resumo = "", pedidas = [], outras = [] }) {
  const comps = [...new Set([...pedidas, ...outras])];
  return [resumo.trim(), comps.length ? `Competências: ${comps.join(", ")}` : ""].filter(Boolean).join("\n\n");
}

// ---------- linha do tempo da candidatura ----------
const NOME_ETAPA = { salva: "Vaga salva", candidatei: "Candidatura enviada", entrevista: "Chamada para entrevista", proposta: "Proposta recebida", aprovada: "Aprovada", recusada: "Recusada" };

/**
 * Linha do tempo: o que já aconteceu (com data) e o próximo passo esperado.
 * Cada item: { data, texto, feito }.
 */
export function linhaDoTempo(reg, dia) {
  const itens = [];
  const add = (data, texto, feito = true) => { if (data) itens.push({ data: String(data).slice(0, 10), texto, feito }); };
  add(reg.data, "Vaga salva no app");
  if (reg.docs?.curriculo) add(reg.docs.curriculo, `Currículo ajustado gerado${reg.docs.modelo ? ` (${reg.docs.modelo})` : ""}`);
  if (reg.docs?.carta) add(reg.docs.carta, "Carta de apresentação pronta");
  if (reg.candidatouEm) add(reg.candidatouEm, "Candidatura enviada");
  for (const e of reg.etapas || []) if (!["salva", "candidatei"].includes(e.status)) add(e.data, NOME_ETAPA[e.status] || e.status);
  if (reg.entrevista) add(reg.entrevista, "Entrevista marcada", reg.entrevista.slice(0, 10) <= dia);
  if (reg.perguntouRetorno) add(reg.perguntouRetorno, "Você conferiu se a empresa respondeu");
  const fim = ["aprovada", "recusada"].includes(reg.status);
  if (!fim) {
    if (!reg.candidatouEm) add(dia, "Próximo passo: enviar a candidatura", false);
    else if (reg.retorno && reg.retorno >= dia) add(reg.retorno, "Conferir se a empresa respondeu", false);
    else if (reg.prazo && reg.prazo >= dia) add(reg.prazo, "Fim das inscrições", false);
  }
  // Ordem por data; no mesmo dia, o que já aconteceu vem antes do que falta.
  const vistos = new Set();
  return itens
    .filter((i) => { const k = `${i.data}|${i.texto}`; if (vistos.has(k)) return false; vistos.add(k); return true; })
    .sort((a, b) => a.data.localeCompare(b.data) || Number(b.feito) - Number(a.feito));
}

// ---------- dados rápidos para formulários ----------
/** Tira do currículo os dados que todo formulário pede, para copiar com um toque. */
export function dadosDeContato(cvTexto = "") {
  const t = cvTexto || "";
  const primeira = (t.split(/\r?\n/).map((l) => l.trim()).find(Boolean) || "").split(/\s[·|–-]\s/)[0].trim();
  const achar = (re) => (t.match(re) || [])[0] || "";
  const dados = [
    ["Nome", /@|\d{4}|http/i.test(primeira) || primeira.length > 60 ? "" : primeira],
    ["E-mail", achar(/[\w.+-]+@[\w-]+\.[\w.]+/)],
    ["Telefone", achar(/\(?\d{2}\)?\s?9?\d{4}[-\s]?\d{4}/)],
    ["Cidade", (t.match(/\b([A-ZÀ-Ú][a-zà-ú]+(?:\s(?:de|do|da|dos|das|[A-ZÀ-Ú][a-zà-ú]+))*)\s?[-,/]\s?(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)\b/) || [])[0] || ""],
    ["LinkedIn", achar(/(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/[\w-]+\/?/i)],
    ["GitHub", achar(/(?:https?:\/\/)?(?:www\.)?github\.com\/[\w-]+\/?/i)],
    ["Portfólio", achar(/(?:https?:\/\/)?(?:[\w-]+\.)+(?:github\.io|behance\.net|dribbble\.com|vercel\.app|netlify\.app)[\w/.-]*/i)],
  ];
  return dados.filter(([, v]) => v).map(([rotulo, valor]) => ({ rotulo, valor: valor.trim() }));
}
