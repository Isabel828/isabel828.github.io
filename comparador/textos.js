// Textos para se candidatar, painel do mercado, busca de vagas e currículo ajustado.
// Tudo montado só com o que está no currículo e na vaga: nada é inventado.
import { normalizar } from "./motor.js";

function juntar(lista) {
  if (lista.length <= 1) return lista.join("");
  return `${lista.slice(0, -1).join(", ")} e ${lista[lista.length - 1]}`;
}

/** Primeira linha do currículo, se parecer um nome. */
export function nomeDoCurriculo(texto) {
  const linha = (texto.split(/\r?\n/).map((l) => l.trim()).find(Boolean) || "").split(/[|·•]/)[0].trim();
  return linha && linha.length <= 50 && !/[@\d]/.test(linha) ? linha : "";
}

function tecnicas(resultado, comparador) {
  const comp = (n) => comparador.porNome.get(n)?.area === "Comportamentais";
  return {
    tec: [...resultado.obrigatoriosAtendidos, ...resultado.desejaveisAtendidos].filter((n) => !comp(n)),
    comp: [...resultado.obrigatoriosAtendidos, ...resultado.desejaveisAtendidos].filter(comp),
  };
}

export function montarMensagem({ titulo, nome, resultado, comparador }) {
  const { tec } = tecnicas(resultado, comparador);
  const partes = [`Olá! Tudo bem? Vi a vaga de ${titulo} e me candidatei.`];
  if (tec.length) partes.push(`Tenho experiência com ${juntar(tec.slice(0, 4))}, que estão entre os requisitos da vaga.`);
  partes.push("Fico à disposição para conversar e enviar mais informações sobre os meus projetos.");
  partes.push(nome ? `Obrigada pela atenção,\n${nome}` : "Obrigada pela atenção!");
  return partes.join("\n\n").replace("me candidatei.\n\nTenho", "me candidatei. Tenho");
}

export function montarCarta({ titulo, nome, resumo, resultado, comparador, empresa = "" }) {
  const { tec, comp } = tecnicas(resultado, comparador);
  const faltando = resultado.obrigatoriosFaltando.slice(0, 2);
  const p = [];
  p.push(empresa ? `Prezada equipe de recrutamento da ${empresa},` : "Prezada equipe de recrutamento,");
  p.push(`Tenho interesse na vaga de ${titulo}${empresa ? ` na ${empresa}` : ""}.${resumo ? ` ${resumo}` : ""}`);
  if (tec.length) p.push(`Entre os requisitos da vaga, já trabalhei com ${juntar(tec.slice(0, 6))}. Posso detalhar na entrevista os projetos em que usei cada um e os resultados que alcancei.`);
  if (comp.length) p.push(`Também destaco ${juntar(comp.map((c) => c.toLowerCase()))}, que considero importantes para o dia a dia da equipe.`);
  if (faltando.length) p.push(`Estou estudando ${juntar(faltando)} para ampliar minha contribuição na função.`);
  p.push("Agradeço a atenção e fico à disposição para uma conversa.");
  p.push(nome ? `Atenciosamente,\n${nome}` : "Atenciosamente,");
  return p.join("\n\n");
}

/** Perguntas prováveis de entrevista, tiradas dos requisitos da vaga. */
export function perguntasEntrevista({ titulo, resultado, comparador, iniciante = false }) {
  const { tec, comp } = tecnicas(resultado, comparador);
  const q = [
    { pergunta: "Fale um pouco sobre você e a sua trajetória.", dica: "Em 1 a 2 minutos: formação, experiência mais ligada à vaga e o que você busca agora." },
    { pergunta: `Por que você quer a vaga de ${titulo}?`, dica: "Ligue o que a vaga pede com o que você já fez e com o que você quer aprender." },
  ];
  for (const n of tec.slice(0, 4)) {
    q.push({ pergunta: `Conte uma situação em que você usou ${n}.`, dica: "Responda com Situação, Tarefa, Ação e Resultado: o problema, o que você fez e o que mudou, com número se tiver." });
  }
  for (const n of comp.slice(0, 2)) {
    q.push({ pergunta: `Dê um exemplo de ${n.toLowerCase()} no seu trabalho ou nos estudos.`, dica: "Escolha um caso real e curto, e diga o que você aprendeu com ele." });
  }
  for (const n of resultado.obrigatoriosFaltando.slice(0, 2)) {
    q.push({ pergunta: `A vaga pede ${n}. Qual é a sua experiência com isso?`, dica: "Seja honesta: diga o que já sabe de algo parecido e como está estudando, com um exemplo do que já fez." });
  }
  if (iniciante) {
    q.splice(2, 0,
      { pergunta: "Você ainda não tem experiência. Por que deveríamos escolher você?", dica: "Fale de um projeto, trabalho da faculdade ou curso em que você entregou algo, e de como aprende rápido. Dê um exemplo." },
      { pergunta: "Conte um trabalho de escola, faculdade ou curso de que você se orgulha.", dica: "Diga qual era o problema, o que você fez e o que ficou pronto no fim." },
      { pergunta: "Como você concilia os estudos com o trabalho?", dica: "Mostre organização: seus horários de aula, como planeja a semana e um exemplo de prazo que você cumpriu." });
  }
  q.push({ pergunta: "Você tem alguma pergunta para nós?", dica: "Tenha duas prontas: como é o dia a dia da equipe e como será a avaliação no início." });
  return q;
}

/** Une as vagas comparadas e mostra o que mais aparece e o que mais falta. */
export function agregarMercado(historico) {
  const vistas = new Map();
  for (const h of historico) if (!vistas.has(h.vaga)) vistas.set(h.vaga, h);
  const vagas = [...vistas.values()];
  const contagem = new Map();
  for (const h of vagas) {
    const r = h.resultado;
    const marcar = (nome, obrigatorio, atendido) => {
      const c = contagem.get(nome) || { nome, vagas: 0, obrigatorio: 0, atendido: 0 };
      c.vagas += 1;
      if (obrigatorio) c.obrigatorio += 1;
      if (atendido) c.atendido += 1;
      contagem.set(nome, c);
    };
    r.obrigatoriosAtendidos.forEach((n) => marcar(n, true, true));
    r.obrigatoriosFaltando.forEach((n) => marcar(n, true, false));
    r.desejaveisAtendidos.forEach((n) => marcar(n, false, true));
    r.desejaveisFaltando.forEach((n) => marcar(n, false, false));
  }
  const total = vagas.length;
  const itens = [...contagem.values()]
    .map((c) => ({ ...c, faltaEm: c.vagas - c.atendido, pctVagas: total ? Math.round((100 * c.vagas) / total) : 0 }))
    .sort((a, b) => b.vagas - a.vagas || b.obrigatorio - a.obrigatorio || a.nome.localeCompare(b.nome));
  const prioridades = itens.filter((c) => c.faltaEm > 0)
    .sort((a, b) => b.faltaEm - a.faltaEm || b.obrigatorio - a.obrigatorio || a.nome.localeCompare(b.nome));
  const notas = vagas.map((h) => h.resultado.coberturaObrigatoria).filter((v) => v !== null);
  const media = notas.length ? Math.round(notas.reduce((a, b) => a + b, 0) / notas.length) : null;
  return { total, itens, prioridades, media };
}

export const UFS = {
  AC: "Acre", AL: "Alagoas", AP: "Amapá", AM: "Amazonas", BA: "Bahia", CE: "Ceará", DF: "Distrito Federal",
  ES: "Espírito Santo", GO: "Goiás", MA: "Maranhão", MT: "Mato Grosso", MS: "Mato Grosso do Sul", MG: "Minas Gerais",
  PA: "Pará", PB: "Paraíba", PR: "Paraná", PE: "Pernambuco", PI: "Piauí", RJ: "Rio de Janeiro", RN: "Rio Grande do Norte",
  RS: "Rio Grande do Sul", RO: "Rondônia", RR: "Roraima", SC: "Santa Catarina", SP: "São Paulo", SE: "Sergipe", TO: "Tocantins",
};
export const TIPOS_CONTRATO = ["CLT", "PJ", "Freelance", "Temporário", "Jovem aprendiz", "Estágio", "Trainee"];
export const TIPOS_OPORTUNIDADE = ["CLT", "PJ", "Freelance", "Temporário", "Estágio", "Trainee", "Jovem aprendiz", "Concurso público", "Processo seletivo", "Mestrado ou doutorado", "Bolsa"];
export const ESCOLARIDADES_BUSCA = { "": "Qualquer", medio: "Ensino médio", tecnico: "Técnico", superior: "Superior", especializacao: "Especialização" };
const TERMO_ESCOLARIDADE = { medio: "nível médio", tecnico: "nível técnico", superior: "nível superior", especializacao: "especialização" };
const EDITAIS = ["Concurso público", "Processo seletivo", "Mestrado ou doutorado", "Bolsa"];
const google = (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}`;
const noticias = (q) => `https://news.google.com/search?q=${encodeURIComponent(q)}&hl=pt-BR&gl=BR&ceid=BR:pt-419`;
// Filtro de tipo de vaga do LinkedIn (f_JT): F tempo integral, C contrato, I estágio, T temporário.
const LINKEDIN_JT = { CLT: "F", PJ: "C", Freelance: "C", "Temporário": "T", "Estágio": "I" };

/**
 * Endereços de busca já preenchidos nos sites de vagas.
 * onde: "remoto", "brasil" ou "local" (com uf e, se quiser, cidade). contrato: um de TIPOS_CONTRATO ou vazio.
 */
export function linksBusca(termo, { onde = "remoto", uf = "", cidade = "", contrato = "", escolaridade = "", ano = new Date().getFullYear() } = {}) {
  if (EDITAIS.includes(contrato)) return linksEditais(termo, { onde, uf, cidade, contrato, escolaridade, ano });
  if (TERMO_ESCOLARIDADE[escolaridade]) termo = `${termo} ${TERMO_ESCOLARIDADE[escolaridade]}`;
  const extra = contrato && !(contrato === "CLT" || contrato === "PJ") ? ` ${contrato.toLowerCase()}` : contrato ? ` ${contrato}` : "";
  const t = `${termo.trim()}${extra}`;
  const q = encodeURIComponent(t);
  const estado = UFS[uf] || "";
  const lugar = onde === "local" ? [cidade.trim(), cidade.trim() ? uf : estado].filter(Boolean).join(", ") : "";
  const jt = LINKEDIN_JT[contrato] ? `&f_JT=${LINKEDIN_JT[contrato]}` : "";
  const textoLugar = onde === "remoto" ? " remoto" : onde === "brasil" ? " Brasil" : lugar ? ` ${lugar}` : "";
  const links = [
    { site: "Gupy", url: `https://portal.gupy.io/job-search/term=${encodeURIComponent(`${t}${onde === "local" && (cidade.trim() || estado) ? ` ${cidade.trim() || estado}` : ""}`)}` },
    { site: "LinkedIn", url: `https://www.linkedin.com/jobs/search/?keywords=${q}&location=${encodeURIComponent(lugar || "Brasil")}${onde === "remoto" ? "&f_WT=2" : ""}${jt}` },
    { site: "Indeed", url: `https://br.indeed.com/jobs?q=${q}&l=${encodeURIComponent(onde === "remoto" ? "Remoto" : lugar)}` },
    { site: "Google Vagas", url: `https://www.google.com/search?q=${encodeURIComponent(`vagas ${t}${textoLugar}`)}&ibp=htl;jobs` },
  ];
  // Sites sem API pública: abre a busca do próprio site ou a busca do Google só dentro dele.
  const slug = t.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const noSite = (dominio) => google(`site:${dominio} ${t}${textoLugar}`);
  links.push({ site: "InfoJobs", url: noSite("infojobs.com.br") });
  links.push({ site: "Vagas.com", url: `https://www.vagas.com.br/vagas-de-${slug}` });
  links.push({ site: "Catho", url: noSite("catho.com.br") });
  // Empregare: portal de vagas de várias empresas, entre elas o Sicoob (sicoob.empregare.com).
  links.push({ site: "Empregare (Sicoob e outras)", url: noSite("empregare.com") });
  if (onde === "remoto") links.push({ site: "Remotar", url: google(`site:remotar.com.br ${t}`) });
  // Sites fortes em vagas locais (lojas, comércio, serviços), úteis para quem procura na própria cidade.
  // No Maranhão, as vagas do SINE são divulgadas pela SETRES (Secretaria do Trabalho).
  // Radar Vagas SLZ: vagas, estágio e jovem aprendiz da Grande São Luís, cada uma com o canal da empresa.
  if (onde === "local" && uf === "MA") links.push({ site: "Radar Vagas SLZ", url: noSite("radarvagasslz.app/vagas") });
  if (onde === "local" && uf === "MA") links.push({ site: "SINE-MA (SETRES)", url: google(`SETRES SINE Maranhão vagas de emprego ${cidade.trim() || "São Luís"} esta semana`) });
  if (onde === "local" && (cidade.trim() || estado)) {
    links.push({ site: "Empregos.com.br", url: noSite(`empregos.com.br ${cidade.trim() || estado}`) });
    links.push({ site: "OLX Vagas", url: uf ? `https://www.olx.com.br/vagas-de-emprego/estado-${uf.toLowerCase()}?q=${encodeURIComponent(termo.trim())}` : noSite("olx.com.br/vagas-de-emprego") });
  }
  if (contrato === "Freelance") {
    links.push({ site: "99Freelas", url: `https://www.99freelas.com.br/projects?q=${encodeURIComponent(termo.trim())}` });
    links.push({ site: "Workana", url: `https://www.workana.com/jobs?query=${encodeURIComponent(termo.trim())}&language=pt` });
  }
  // Agentes de estágio e aprendizagem: cada um tem a própria base de vagas e o cadastro do estudante vale para todas.
  if (contrato === "Estágio" || contrato === "Jovem aprendiz") {
    links.push({ site: "CIEE", url: "https://portal.ciee.org.br/quero-uma-vaga/" });
  }
  if (contrato === "Estágio") {
    links.push({ site: "IEL Carreiras", url: "https://www.ielcarreiras.com.br/" });
    links.push({ site: "Super Estágios", url: "https://www.superestagios.com.br/" });
    links.push({ site: "Nube", url: "https://www.nube.com.br/" });
    links.push({ site: "Agiel", url: "https://www.agiel.com.br/site/vagas" });
  }
  // Programas de trainee e de estágio de grandes empresas abrem em datas fixas: vale olhar o calendário.
  if (contrato === "Estágio" || contrato === "Trainee") {
    links.push({ site: "Programas de trainee e estágio", url: google(`programa de ${contrato === "Trainee" ? "trainee" : "estágio"} inscrições abertas ${new Date().getFullYear()}`) });
    links.push({ site: "Cia de Estágios", url: "https://www.ciadeestagios.com.br/" });
  }
  if (contrato === "Jovem aprendiz") {
    const regiao = estado || "";
    links.push({ site: "Senac", url: google(`jovem aprendiz Senac ${regiao} inscrições`.trim()) });
    links.push({ site: "Senai e Sesc", url: google(`jovem aprendiz (Senai OR Sesc OR Sesi) ${regiao} inscrições`.trim()) });
  }
  // Os sites próprios do tipo escolhido (freelance, estágio, aprendiz, trainee) vêm primeiro.
  const proprios = { Freelance: ["99Freelas", "Workana"], Estágio: ["CIEE", "IEL Carreiras", "Super Estágios", "Nube", "Agiel", "Programas de trainee e estágio", "Cia de Estágios"], "Jovem aprendiz": ["CIEE", "Senac", "Senai e Sesc"], Trainee: ["Programas de trainee e estágio", "Cia de Estágios"] }[contrato];
  if (proprios) links.sort((a, b) => Number(proprios.includes(b.site)) - Number(proprios.includes(a.site)));
  return links;
}

/** Concursos, seletivos, mestrado e bolsas saem em editais: busca no Google, no Google Notícias e em sites de editais. */
export function linksEditais(termo, { onde = "brasil", uf = "", cidade = "", contrato, escolaridade = "", ano = new Date().getFullYear() } = {}) {
  const lugar = onde === "local" ? (cidade.trim() || UFS[uf] || "") : "";
  const nivel = TERMO_ESCOLARIDADE[escolaridade] ? ` ${TERMO_ESCOLARIDADE[escolaridade]}` : "";
  const online = onde === "remoto" ? " online" : "";
  const base = {
    "Concurso público": `concurso público ${termo}${nivel} ${lugar} inscrições abertas ${ano}`,
    "Processo seletivo": `processo seletivo simplificado ${termo}${nivel} ${lugar} inscrições abertas ${ano}`,
    "Mestrado ou doutorado": `seleção mestrado ${termo}${online} ${lugar} edital inscrições abertas ${ano}`,
    Bolsa: `chamada bolsa ${termo}${online} ${lugar} inscrições abertas ${ano}`,
  }[contrato].replace(/\s+/g, " ").trim();
  const links = [
    { site: "Google", url: google(base) },
    { site: "Google Notícias", url: noticias(base) },
  ];
  if (contrato === "Concurso público" || contrato === "Processo seletivo") links.push({ site: "PCI Concursos", url: "https://www.pciconcursos.com.br/" });
  // Senac, Senai, Sesc, Sesi e IEL (o Sistema S) contratam por processo seletivo próprio, com edital no site de cada um.
  if (contrato === "Processo seletivo") links.push({ site: "Senac, Senai, Sesc e IEL", url: google(`processo seletivo (Senac OR Senai OR Sesc OR Sesi OR IEL) ${lugar} ${ano}`.replace(/\s+/g, " ")) });
  if (contrato === "Mestrado ou doutorado") links.push({ site: "Editais em PDF", url: google(`${base} filetype:pdf`) });
  if (contrato === "Bolsa") links.push({ site: "Chamadas CNPq", url: google(`chamada pública CNPq bolsa ${termo} ${ano}`) });
  // Fundação de amparo e secretaria de ciência do Maranhão: bolsas de pesquisa, inovação e apoio técnico por edital.
  if ((contrato === "Bolsa" || contrato === "Processo seletivo") && (uf === "MA" || /maranh|s[aã]o lu[ií]s/i.test(lugar))) {
    links.push({ site: "FAPEMA", url: google(`FAPEMA edital bolsa ${termo} ${ano}`) });
    links.push({ site: "SECTI-MA", url: google(`SECTI Maranhão edital bolsa seleção ${ano}`) });
  }
  // Concursos e cursos gratuitos do Maranhão reunidos na página de avisos do Radar Vagas SLZ.
  if ((contrato === "Concurso público" || contrato === "Processo seletivo") && (uf === "MA" || /maranh|s[aã]o lu[ií]s/i.test(lugar))) {
    links.push({ site: "Radar Vagas SLZ (avisos)", url: "https://radarvagasslz.app/avisos" });
  }
  return links;
}

// ---------- currículo ajustado ----------

const TITULOS = /^(resumo|resumo profissional|perfil|perfil profissional|objetivo|objetivo profissional|sobre mim|experiencias?|experiencias? profissiona(?:l|is)|experiencias? (?:profissiona(?:l|is) )?e projetos|projetos e experiencias?|experiencias? academicas?|historico profissional|atuacao profissional|trajetoria profissional|professional experience|work experience|experience|formacao|formacao academica|formacao e cursos|formacao complementar|escolaridade|educacao|education|projetos?|projetos? em destaque|projetos? academicos|competencias|competencias tecnicas|habilidades|habilidades tecnicas|conhecimentos|conhecimentos tecnicos|ferramentas|tecnologias|skills|cursos|cursos e certificacoes|certificacoes|idiomas|atividades complementares|voluntariado|premios|contato)$/;
const SECAO_RESUMO = /^(resumo|perfil|objetivo|sobre mim)/;
const SECAO_COMPETENCIAS = /^(competencias|habilidades|conhecimentos)/;

function ehTitulo(linha) {
  const limpa = linha.trim().replace(/[:\s]+$/, "");
  if (!limpa || limpa.length > 40) return false;
  const n = normalizar(limpa);
  if (TITULOS.test(n)) return true;
  return limpa === limpa.toUpperCase() && /[A-ZÀ-Ú]{3}/.test(limpa) && !/[.,;@\d]/.test(limpa) && limpa.split(/\s+/).length <= 4;
}

/** Separa o currículo em cabeçalho (nome e contatos) e seções pelos títulos. */
export function separarSecoes(texto) {
  const linhas = texto.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const cabecalho = [];
  const secoes = [];
  for (const l of linhas) {
    if (ehTitulo(l)) secoes.push({ titulo: l.replace(/[:\s]+$/, ""), linhas: [] });
    else if (secoes.length) secoes[secoes.length - 1].linhas.push(l);
    else cabecalho.push(l);
  }
  return { cabecalho, secoes };
}

/**
 * Monta a estrutura do currículo para a vaga: resumo novo (escrito pela pessoa ou pelo app),
 * competências pedidas pela vaga primeiro, e as outras seções como estão no original.
 */
const NIVEIS_INICIANTE = new Set(["Jovem aprendiz", "Estágio", "Primeiro emprego"]);
export const VAGA_INICIANTE = /\b(sem experi[eê]ncia|primeiro emprego|est[aá]gio|estagi[aá]ri[oa]|jovem aprendiz|aprendiz|trainee)\b/i;
const SECAO_EXPERIENCIA = /^(experiencia|historico profissional|atuacao profissional|trajetoria profissional)/;

/** Quem está começando: nível do perfil, vaga de estágio ou aprendiz, ou currículo sem seção de experiência. */
export function modoIniciante({ nivel = "", texto = "", vaga = "" } = {}) {
  if (NIVEIS_INICIANTE.has(nivel)) return true;
  if (vaga && /\b(est[aá]gio|estagi[aá]ri[oa]|jovem aprendiz|aprendiz)\b/i.test(tituloOuInicio(vaga))) return true;
  const { secoes } = separarSecoes(texto);
  return secoes.length > 0 && !secoes.some((sec) => SECAO_EXPERIENCIA.test(normalizar(sec.titulo)));
}
const tituloOuInicio = (vaga) => vaga.split(/\r?\n/).slice(0, 3).join(" ");

// Para quem está começando, o que mais conta vem antes: formação, projetos e cursos.
function ordemIniciante(titulo) {
  const t = normalizar(titulo);
  if (/^(formacao|escolaridade|educacao)/.test(t)) return 0;
  if (/^projetos?/.test(t)) return 1;
  if (/^(cursos|certifica|qualifica)/.test(t)) return 2;
  if (/^(voluntariado|atividades|extensao|eventos)/.test(t)) return 3;
  if (SECAO_EXPERIENCIA.test(t)) return 5;
  return 4;
}

export function montarCurriculoAjustado({ texto, resumo, resultado, comparador, iniciante = false }) {
  const { cabecalho, secoes } = separarSecoes(texto);
  const pedidas = [...resultado.obrigatoriosAtendidos, ...resultado.desejaveisAtendidos];
  const outras = resultado.outrasDoCurriculo;
  const competencias = [...pedidas, ...outras];
  const resto = secoes.filter((s) => !SECAO_RESUMO.test(normalizar(s.titulo)) && !SECAO_COMPETENCIAS.test(normalizar(s.titulo)));
  if (iniciante) resto.sort((a, b) => ordemIniciante(a.titulo) - ordemIniciante(b.titulo));
  const originalComp = secoes.find((s) => SECAO_COMPETENCIAS.test(normalizar(s.titulo)));
  const saida = [];
  if (resumo?.trim()) saida.push({ titulo: "Resumo profissional", linhas: [resumo.trim()] });
  if (competencias.length) {
    saida.push({ titulo: "Competências", linhas: [competencias.join(" · ")], destaque: pedidas });
  } else if (originalComp) saida.push(originalComp);
  saida.push(...resto);
  const primeira = cabecalho[0] || "";
  const partes = primeira.split(/\s[|·•–-]\s/);
  return {
    nome: partes[0] || "Currículo",
    subtitulo: partes.slice(1).join(" · "),
    contatos: cabecalho.slice(1),
    secoes: saida,
    semTitulos: secoes.length === 0,
  };
}

// ---------- antes da entrevista ----------
/** O que pesquisar sobre a empresa, o que deixar pronto e o que perguntar ao recrutador. */
export function preparoEntrevista({ empresa = "", cargo = "" } = {}) {
  const e = empresa.trim();
  const g = (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}`;
  const links = e ? [
    { site: "Site da empresa", url: g(`${e} site oficial`), para: "O que vendem, para quem e onde atuam." },
    { site: "LinkedIn da empresa", url: g(`site:linkedin.com/company ${e}`), para: "Tamanho da equipe, vagas abertas e quem trabalha lá." },
    { site: "Glassdoor", url: g(`site:glassdoor.com.br ${e} entrevista`), para: "Perguntas que já fizeram em entrevistas e avaliação de quem trabalhou lá." },
    { site: "Reclame Aqui", url: g(`site:reclameaqui.com.br ${e}`), para: "Como os clientes veem a empresa: bom para mostrar que você pesquisou." },
    { site: "Notícias recentes", url: `https://news.google.com/search?q=${encodeURIComponent(e)}&hl=pt-BR&gl=BR&ceid=BR:pt-419`, para: "Uma novidade recente para comentar na conversa." },
  ] : [];
  const checklist = [
    "Li a vaga de novo e marquei os 3 requisitos que mais aparecem",
    "Separei 2 exemplos meus no formato situação, o que eu fiz e resultado",
    e ? `Sei explicar em uma frase o que a ${e} faz` : "Sei explicar em uma frase o que a empresa faz",
    "Tenho minha pretensão salarial pronta (veja a ferramenta Proposta)",
    "Testei câmera, microfone e internet, ou sei o endereço e o horário, se for presencial",
    "Preparei 2 perguntas para fazer no fim",
  ];
  const perguntas = [
    `Como é um dia normal de quem trabalha como ${cargo.trim() || "esse cargo"}?`,
    "O que vocês esperam que eu entregue nos primeiros três meses?",
    "Com quem eu vou trabalhar no dia a dia e quantas pessoas tem a equipe?",
    "Qual é o maior desafio da área hoje?",
    "Quais são as próximas etapas do processo e quando devo ter retorno?",
  ];
  return { links, checklist, perguntas };
}

// ---------- cultura e benefícios da vaga ----------
const TITULO_CULTURA = /^(nossa cultura|cultura|nossos valores|valores|sobre (?:a empresa|nos|o time)|quem somos|missao|nosso proposito|proposito|about us|our culture|our values)\b/;
const TITULO_BENEFICIOS = /^(beneficios|o que oferecemos|oferecemos|vantagens|benefits|perks|what we offer)\b/;
const PARECE_TITULO = /^[^.!?]{2,60}:?\s*$/;

/** Junta o que a vaga conta da empresa (cultura, valores) e os benefícios, para ler antes de se candidatar. */
export function culturaDaVaga(texto = "") {
  const saida = { cultura: [], beneficios: [] };
  let alvo = null;
  for (const bruta of (texto || "").split(/\r?\n/)) {
    const linha = bruta.trim();
    if (!linha) continue;
    const limpa = normalizar(linha.replace(/[:#*]/g, "").trim());
    if (PARECE_TITULO.test(linha) && TITULO_CULTURA.test(limpa)) { alvo = "cultura"; continue; }
    if (PARECE_TITULO.test(linha) && TITULO_BENEFICIOS.test(limpa)) { alvo = "beneficios"; continue; }
    if (alvo && PARECE_TITULO.test(linha) && !/^[-•*]/.test(linha) && linha.length < 40 && /:$|^[A-ZÀ-Ú][^a-z]*$|^[A-ZÀ-Ú][a-zà-ú]+(?:\s[a-zà-ú]+){0,3}$/.test(linha)) { alvo = null; continue; }
    if (alvo && saida[alvo].length < 6) saida[alvo].push(linha.replace(/^[-•*]\s*/, ""));
  }
  return saida;
}
