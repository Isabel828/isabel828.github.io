// Lembretes, painel da busca, treino de entrevista, perfil do LinkedIn, frases de conquista e
// junção de cópias entre aparelhos. Funções puras: a tela fica em app.js e os testes em testes/.
import { normalizar } from "./motor.js";

const DIA = 86400000;

export function somarDias(iso, n) {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  return new Date(d.getTime() + n * DIA).toISOString().slice(0, 10);
}

function diasEntre(de, ate) {
  return Math.round((new Date(`${ate.slice(0, 10)}T12:00:00Z`) - new Date(`${de.slice(0, 10)}T12:00:00Z`)) / DIA);
}

const ENCERRADAS = ["aprovada", "recusada"];

/**
 * Tudo o que tem data nas candidaturas: prazo de inscrição, entrevista e dia de cobrar retorno.
 * Volta só o que está atrasado ou vence nos próximos "janela" dias, do mais urgente ao menos.
 */
export function lembretesDe(historico, hoje, janela = 7) {
  const itens = [];
  for (const h of historico) {
    const status = h.status || "salva";
    if (h.prazo && status === "salva") itens.push({ id: h.id, titulo: h.titulo, tipo: "prazo", data: h.prazo, texto: "Inscrições terminam" });
    if (h.entrevista && !ENCERRADAS.includes(status)) itens.push({ id: h.id, titulo: h.titulo, tipo: "entrevista", data: h.entrevista, texto: "Entrevista" });
    if (h.retorno && !ENCERRADAS.includes(status)) itens.push({ id: h.id, titulo: h.titulo, tipo: "retorno", data: h.retorno, texto: "Cobrar retorno" });
  }
  return itens
    .map((i) => ({ ...i, faltam: diasEntre(hoje, i.data) }))
    .filter((i) => (i.tipo === "retorno" ? i.faltam <= 0 : i.faltam >= -1 && i.faltam <= janela))
    .sort((a, b) => a.faltam - b.faltam || a.data.localeCompare(b.data));
}

export function quandoFalta(faltam) {
  if (faltam < 0) return faltam === -1 ? "ontem" : `há ${-faltam} dias`;
  if (faltam === 0) return "hoje";
  if (faltam === 1) return "amanhã";
  return `em ${faltam} dias`;
}

const escaparICS = (t) => String(t).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const dobrar = (linha) => linha.match(/.{1,73}/g).join("\r\n ");

/** Arquivo .ics que abre na agenda do celular ou do computador (Google Agenda, Outlook, Calendário). */
export function gerarICS(eventos, agora = new Date()) {
  const carimbo = agora.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const linhas = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Vaga x Curriculo//PT-BR", "CALSCALE:GREGORIAN"];
  for (const e of eventos) {
    const comHora = e.data.length > 10;
    linhas.push("BEGIN:VEVENT", `UID:${e.uid}@vaga-x-curriculo`, `DTSTAMP:${carimbo}`);
    if (comHora) {
      const inicio = e.data.replace(/[-:]/g, "").slice(0, 13) + "00";
      const fim = new Date(new Date(e.data).getTime() + (e.minutos || 60) * 60000);
      const p = (n) => String(n).padStart(2, "0");
      linhas.push(`DTSTART:${inicio}`, `DTEND:${fim.getFullYear()}${p(fim.getMonth() + 1)}${p(fim.getDate())}T${p(fim.getHours())}${p(fim.getMinutes())}00`);
    } else {
      linhas.push(`DTSTART;VALUE=DATE:${e.data.replace(/-/g, "")}`, `DTEND;VALUE=DATE:${somarDias(e.data, 1).replace(/-/g, "")}`);
    }
    linhas.push(dobrar(`SUMMARY:${escaparICS(e.titulo)}`));
    if (e.descricao) linhas.push(dobrar(`DESCRIPTION:${escaparICS(e.descricao)}`));
    if (e.link) linhas.push(dobrar(`URL:${e.link}`));
    linhas.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${escaparICS(e.titulo)}`, `TRIGGER:${comHora ? "-PT2H" : "-PT15H"}`, "END:VALARM", "END:VEVENT");
  }
  linhas.push("END:VCALENDAR");
  return linhas.join("\r\n") + "\r\n";
}

/** Eventos de agenda de uma candidatura. */
export function eventosDe(h) {
  const base = { link: h.link || "", descricao: `Vaga: ${h.titulo}${h.link ? `\n${h.link}` : ""}` };
  const ev = [];
  if (h.prazo) ev.push({ ...base, uid: `${h.id}-prazo`, data: h.prazo, titulo: `Último dia para se inscrever: ${h.titulo}` });
  if (h.entrevista) ev.push({ ...base, uid: `${h.id}-entrevista`, data: h.entrevista, titulo: `Entrevista: ${h.titulo}` });
  if (h.retorno) ev.push({ ...base, uid: `${h.id}-retorno`, data: h.retorno, titulo: `Cobrar retorno: ${h.titulo}` });
  return ev;
}

// ---------- painel da busca ----------

const SITES = [
  [/gupy\.io/, "Gupy"], [/linkedin\./, "LinkedIn"], [/indeed\./, "Indeed"], [/infojobs\./, "InfoJobs"], [/vagas\.com/, "Vagas.com"],
  [/catho\./, "Catho"], [/solides|vagas\.solides/, "Sólides"], [/pandape/, "Pandapé"], [/jooble\./, "Jooble"], [/remotive\./, "Remotive"],
  [/jobicy\./, "Jobicy"], [/getonbrd\./, "Get on Board"], [/github\.com/, "GitHub"], [/99freelas/, "99Freelas"], [/workana/, "Workana"],
  [/ciee\./, "CIEE"], [/remotar\./, "Remotar"], [/glassdoor\./, "Glassdoor"],
];

export function fonteDe(h) {
  if (h.fonte) return h.fonte.replace(/^GitHub .*/, "GitHub");
  if (!h.link) return "Sem link";
  let host = "";
  try { host = new URL(h.link).hostname.replace(/^www\./, ""); } catch { return "Sem link"; }
  return SITES.find(([r]) => r.test(host))?.[1] || host;
}

const CANDIDATOU = ["candidatei", "entrevista", "proposta", "aprovada", "recusada"];
const RESPONDEU = ["entrevista", "proposta", "aprovada", "recusada"];
const ENTREVISTOU = ["entrevista", "proposta", "aprovada"];

function agrupar(lista, chave) {
  const grupos = new Map();
  for (const h of lista) {
    const k = chave(h);
    if (!k) continue;
    const g = grupos.get(k) || { nome: k, candidaturas: 0, respostas: 0, entrevistas: 0 };
    g.candidaturas += 1;
    if (RESPONDEU.includes(h.status)) g.respostas += 1;
    if (ENTREVISTOU.includes(h.status)) g.entrevistas += 1;
    grupos.set(k, g);
  }
  return [...grupos.values()]
    .map((g) => ({ ...g, taxa: Math.round((100 * g.entrevistas) / g.candidaturas) }))
    .sort((a, b) => b.candidaturas - a.candidaturas || b.taxa - a.taxa || a.nome.localeCompare(b.nome));
}

/** Números da busca: funil, taxa de resposta, o que mais dá entrevista e o ritmo das últimas semanas. */
export function painelDaBusca(historico, hoje, semanas = 6) {
  const cand = historico.filter((h) => CANDIDATOU.includes(h.status));
  const contar = (lista) => historico.filter((h) => lista.includes(h.status)).length;
  const funil = [
    { nome: "Comparadas", valor: historico.length },
    { nome: "Candidaturas", valor: cand.length },
    { nome: "Respostas", valor: contar(RESPONDEU) },
    { nome: "Entrevistas", valor: contar(ENTREVISTOU) },
    { nome: "Propostas", valor: contar(["proposta", "aprovada"]) },
  ];
  const taxaResposta = cand.length ? Math.round((100 * contar(RESPONDEU)) / cand.length) : null;
  const taxaEntrevista = cand.length ? Math.round((100 * contar(ENTREVISTOU)) / cand.length) : null;
  const dataCand = (h) => h.candidatouEm || h.statusData || h.data?.slice(0, 10);
  const ritmo = [];
  for (let s = semanas - 1; s >= 0; s -= 1) {
    const fim = somarDias(hoje, -7 * s);
    const inicio = somarDias(fim, -6);
    const n = cand.filter((h) => { const d = dataCand(h); return d && d >= inicio && d <= fim; }).length;
    ritmo.push({ inicio, fim, valor: n });
  }
  const semResposta = cand.filter((h) => h.status === "candidatei" && diasEntre(dataCand(h) || hoje, hoje) >= 14).length;
  const porNota = agrupar(cand, (h) => {
    const n = h.resultado?.coberturaObrigatoria ?? h.resultado?.coberturaDesejavel;
    if (n === null || n === undefined) return null;
    return n >= 70 ? "70% ou mais" : n >= 40 ? "40% a 69%" : "Menos de 40%";
  });
  return {
    funil, taxaResposta, taxaEntrevista, ritmo, semResposta,
    porFonte: agrupar(cand, fonteDe),
    porCurriculo: agrupar(cand, (h) => h.cvNome),
    porModelo: agrupar(cand, (h) => h.docs?.modelo),
    porNota,
    conclusoes: conclusoes({ cand, taxaResposta, semResposta, porFonte: agrupar(cand, fonteDe), porNota }),
  };
}

function conclusoes({ cand, taxaResposta, semResposta, porFonte, porNota }) {
  const c = [];
  if (!cand.length) return ["Marque \"Me candidatei\" nas vagas para o painel começar a mostrar o que funciona."];
  if (cand.length < 5) c.push(`Com ${cand.length} candidatura${cand.length > 1 ? "s" : ""} ainda é cedo para conclusões; o painel fica mais útil a partir de 10.`);
  const fontesBoas = porFonte.filter((f) => f.candidaturas >= 3 && f.entrevistas > 0);
  if (fontesBoas.length) {
    const melhor = [...fontesBoas].sort((a, b) => b.taxa - a.taxa)[0];
    c.push(`${melhor.nome} é onde você mais consegue entrevista: ${melhor.entrevistas} de ${melhor.candidaturas} candidaturas.`);
  }
  const alta = porNota.find((g) => g.nome === "70% ou mais");
  const baixa = porNota.find((g) => g.nome === "Menos de 40%");
  if (alta && baixa && alta.candidaturas >= 3 && baixa.candidaturas >= 3 && alta.taxa > baixa.taxa) {
    c.push(`Vagas com 70% ou mais de aderência dão ${alta.taxa}% de entrevista, contra ${baixa.taxa}% nas abaixo de 40%: vale priorizar as mais compatíveis.`);
  }
  if (taxaResposta !== null && cand.length >= 10 && taxaResposta < 10) c.push("Menos de 1 em cada 10 candidaturas teve resposta. Experimente ajustar o resumo e o modelo do currículo para cada vaga e mandar mensagem ao recrutador.");
  if (semResposta) c.push(`${semResposta} candidatura${semResposta > 1 ? "s estão" : " está"} há 2 semanas ou mais sem resposta: mande uma mensagem de acompanhamento ou marque como encerrada.`);
  return c;
}

// ---------- treino de entrevista ----------

const ACOES = /\b(eu\s+)?(fiz|criei|desenvolvi|implementei|organizei|liderei|coordenei|analisei|automatizei|resolvi|montei|participei|ajudei|treinei|conduzi|propus|elaborei|apresentei|atendi|configurei|programei|testei|reduzi|aumentei|melhorei|entreguei|consegui|aprendi|estudei|decidi|sugeri|ensinei|construi|construí|planejei|acompanhei)\b/;
const RESULTADO = /\b(resultado|reduzi|reduziu|aumentei|aumentou|melhorei|melhorou|economi|consegui|entreguei|aprovad|ganh|diminu|cresc|record|premi|reconhec|passou a|ficou|evitou|resolveu|deu certo|aprendi)/;
const SITUACAO = /\b(quando|na empresa|no projeto|no estagio|na bolsa|na faculdade|no curso|na equipe|o problema|o desafio|precisava|havia|tinha um|durante)\b/;

/** Avaliação da resposta sem IA, no próprio aparelho: método STAR, tamanho, número e primeira pessoa. */
export function avaliarResposta(texto) {
  const t = normalizar(texto || "");
  const palavras = t.split(/\s+/).filter(Boolean).length;
  const checar = (ok, bom, ruim) => ({ ok, texto: ok ? bom : ruim });
  const itens = [
    checar(palavras >= 60 && palavras <= 260, "Tamanho bom para falar em 1 a 2 minutos.", palavras < 60 ? `Resposta curta (${palavras} palavras). Conte a situação, o que você fez e o resultado.` : `Resposta longa (${palavras} palavras). Corte detalhes e fique no essencial.`),
    checar(SITUACAO.test(t), "Mostra a situação ou o problema.", "Comece dizendo onde foi e qual era o problema (Situação)."),
    checar(ACOES.test(t), "Mostra o que você fez, em primeira pessoa.", "Diga o que VOCÊ fez, com verbos como \"eu analisei\", \"eu criei\", \"eu organizei\" (Ação)."),
    checar(RESULTADO.test(t), "Fala do resultado.", "Termine com o resultado: o que mudou depois da sua ação (Resultado)."),
    checar(/\d/.test(t), "Tem número, o que deixa a resposta mais concreta.", "Se tiver, inclua um número real: tempo, quantidade, porcentagem, nota."),
  ];
  if (/\bnos\b|\ba gente\b/.test(t) && !ACOES.test(t)) itens.push({ ok: false, texto: "Você usou \"nós\" ou \"a gente\": deixe claro qual foi a sua parte." });
  const nota = Math.round((100 * itens.filter((i) => i.ok).length) / itens.length);
  return { nota, palavras, itens };
}

// ---------- perfil do LinkedIn ----------

export const LIMITES_LINKEDIN = { titulo: 220, sobre: 2600 };

/**
 * Compara o texto que a pessoa colou do próprio perfil com as competências mais pedidas nas vagas
 * que ela comparou. Nada é lido nem alterado no LinkedIn: ela cola e ela mesma edita lá.
 */
export function analisarLinkedin(perfil, mercado, comparador) {
  const titulo = (perfil.titulo || "").trim();
  const sobre = (perfil.sobre || "").trim();
  const competencias = (perfil.competencias || "").trim();
  const tudo = [titulo, sobre, competencias].join("\n");
  const noPerfil = comparador.encontrar(tudo);
  const noTitulo = comparador.encontrar(titulo);
  const pedidas = mercado.itens.slice(0, 15);
  const presentes = pedidas.filter((i) => noPerfil.has(i.nome)).map((i) => i.nome);
  const faltando = pedidas.filter((i) => !noPerfil.has(i.nome)).map((i) => ({ nome: i.nome, vagas: i.vagas, temNoCv: i.atendido > 0 }));
  const alertas = [];
  if (!titulo) alertas.push("Cole o título (a frase embaixo do seu nome).");
  else {
    if (titulo.length > LIMITES_LINKEDIN.titulo) alertas.push(`O título tem ${titulo.length} caracteres; o LinkedIn aceita até ${LIMITES_LINKEDIN.titulo}.`);
    if (!noTitulo.size) alertas.push("O título não cita nenhuma competência. Recrutadores buscam por palavras: inclua o cargo que você quer e 2 ou 3 ferramentas.");
    if (/^(estudante|procurando|em busca|aberta? a)/i.test(titulo)) alertas.push("Comece o título pelo cargo que você quer (ex.: Analista de Dados Júnior), não por \"estudante\" ou \"em busca de oportunidade\".");
  }
  if (!sobre) alertas.push("Cole o texto do \"Sobre\".");
  else {
    if (sobre.length < 400) alertas.push(`O "Sobre" tem ${sobre.length} caracteres. Use pelo menos 3 parágrafos curtos: quem você é, o que já fez com resultados e o que busca.`);
    if (sobre.length > LIMITES_LINKEDIN.sobre) alertas.push(`O "Sobre" tem ${sobre.length} caracteres; o LinkedIn aceita até ${LIMITES_LINKEDIN.sobre}.`);
    if (!/\d/.test(sobre)) alertas.push("O \"Sobre\" não tem nenhum número. Inclua um resultado real (projetos, horas, pessoas atendidas, melhoria).");
  }
  if (!competencias) alertas.push("Cole a lista de competências do perfil.");
  const nota = pedidas.length ? Math.round((100 * presentes.length) / pedidas.length) : null;
  return { nota, presentes, faltando, alertas, vagas: mercado.total };
}

// ---------- frases de conquista ----------

const INFINITIVO = /^(criar|desenvolver|fazer|organizar|analisar|automatizar|implementar|montar|liderar|coordenar|atender|configurar|programar|testar|treinar|apresentar|elaborar|planejar|reduzir|aumentar|melhorar|entregar|construir|ensinar|resolver|acompanhar|gerenciar|documentar|migrar|manter|integrar|ajudar|participar)\b/i;
const PASSADO = {
  criar: "Criei", desenvolver: "Desenvolvi", fazer: "Fiz", organizar: "Organizei", analisar: "Analisei", automatizar: "Automatizei",
  implementar: "Implementei", montar: "Montei", liderar: "Liderei", coordenar: "Coordenei", atender: "Atendi", configurar: "Configurei",
  programar: "Programei", testar: "Testei", treinar: "Treinei", apresentar: "Apresentei", elaborar: "Elaborei", planejar: "Planejei",
  reduzir: "Reduzi", aumentar: "Aumentei", melhorar: "Melhorei", entregar: "Entreguei", construir: "Construí", ensinar: "Ensinei",
  resolver: "Resolvi", acompanhar: "Acompanhei", gerenciar: "Gerenciei", documentar: "Documentei", migrar: "Migrei", manter: "Mantive",
  integrar: "Integrei", ajudar: "Ajudei", participar: "Participei",
};

const primeiraMaiuscula = (t) => t.charAt(0).toUpperCase() + t.slice(1);

/**
 * Monta a frase no formato ação + ferramenta + contexto + resultado, só com o que a pessoa escreveu.
 * Ex.: "Desenvolvi um painel de vendas em Power BI para a equipe comercial, o que reduziu em 30% o tempo do relatório."
 */
export function montarFrase({ acao = "", ferramentas = "", contexto = "", resultado = "" }) {
  let a = acao.trim().replace(/[.;]+$/, "");
  if (!a) return "";
  const inf = a.match(INFINITIVO);
  if (inf) a = PASSADO[inf[1].toLowerCase()] + a.slice(inf[1].length);
  a = a.replace(/^eu\s+/i, "");
  let frase = primeiraMaiuscula(a);
  const f = ferramentas.trim().replace(/[.;]+$/, "");
  if (f && !normalizar(frase).includes(normalizar(f))) frase += /\b(em|com|usando)\s*$/i.test(frase) ? ` ${f}` : ` usando ${f}`;
  const c = contexto.trim().replace(/[.;]+$/, "");
  if (c) frase += /^(para|na|no|em|com|junto)\b/i.test(c) ? ` ${c}` : ` para ${c}`;
  const r = resultado.trim().replace(/[.;]+$/, "");
  if (r) frase += /^(o que|e |reduzindo|aumentando|melhorando|resultando|gerando|com )/i.test(r) ? `, ${r}` : `, o que ${r.charAt(0).toLowerCase()}${r.slice(1)}`;
  return `${frase}.`;
}

/** Números que aparecem na saída da IA e não estão no que a pessoa escreveu: sinal de dado inventado. */
export function numerosInventados(saida, entrada) {
  const nums = (t) => (String(t).match(/\d+(?:[.,]\d+)?/g) || []).map((n) => n.replace(",", "."));
  const permitidos = new Set(nums(entrada));
  return [...new Set(nums(saida).filter((n) => !permitidos.has(n)))];
}

// ---------- cópia entre aparelhos ----------

const momento = (x) => x.atualizado || x.statusData || x.data || "";

/** Junta duas listas por id, ficando com a versão mais recente de cada item. */
export function juntarListas(locais, vindos) {
  const mapa = new Map(locais.map((x) => [x.id, x]));
  let novos = 0;
  let atualizados = 0;
  for (const v of vindos) {
    const l = mapa.get(v.id);
    if (!l) { mapa.set(v.id, v); novos += 1; } else if (momento(v) > momento(l)) { mapa.set(v.id, v); atualizados += 1; }
  }
  return { lista: [...mapa.values()], novos, atualizados };
}

// ---------- currículo em inglês ----------

const PALAVRAS_EN = /\b(the|and|you|with|for|our|will|experience|skills|requirements|team|work|years|ability|strong|knowledge|we are|looking)\b/g;
const PALAVRAS_PT = /\b(de|para|com|voce|experiencia|requisitos|equipe|trabalho|anos|conhecimento|vaga|empresa|nao|sao)\b/g;

/** A vaga está em inglês? Conta palavras comuns de cada língua. */
export function pareceIngles(texto) {
  const t = normalizar(texto || "");
  const en = (t.match(PALAVRAS_EN) || []).length;
  const pt = (t.match(PALAVRAS_PT) || []).length;
  return en >= 8 && en > pt * 1.5;
}

/** Troca os nomes das competências (do catálogo, em português) pelos nomes em inglês no currículo montado. */
export function competenciasEmIngles(estrutura, mapa) {
  const trocar = (n) => mapa[n] || n;
  return {
    ...estrutura,
    secoes: estrutura.secoes.map((s) => (s.destaque
      ? { ...s, linhas: s.linhas.map((l) => l.split(" · ").map(trocar).join(" · ")), destaque: s.destaque.map(trocar) }
      : s)),
  };
}

// ---------- termos de busca do robô ----------

/** Cargo limpo do título da vaga: sem empresa, cidade, código ou modalidade. */
export function cargoDoTitulo(titulo) {
  return (titulo || "")
    .split(/\s[|–—-]\s|\s@\s|\(|\[|:/)[0]
    .replace(/\b(remoto|remote|h[ií]brido|presencial|vaga|urgente|pcd|home office)\b/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim()
    .toLowerCase();
}

/**
 * Termos novos para o robô, tirados das vagas em que a pessoa se candidatou ou que combinaram (70% ou mais).
 * Volta os mais frequentes que o robô ainda não busca.
 */
export function sugerirTermos(historico, atuais = [], maximo = 6) {
  const jaBusca = new Set(atuais.map((t) => normalizar(t).trim()));
  const contagem = new Map();
  for (const h of historico) {
    const nota = h.resultado?.coberturaObrigatoria ?? h.resultado?.coberturaDesejavel ?? 0;
    const interessou = ["candidatei", "entrevista", "proposta", "aprovada"].includes(h.status) || nota >= 70;
    if (!interessou) continue;
    const cargo = cargoDoTitulo(h.titulo);
    if (cargo.length < 4 || cargo.split(" ").length > 6 || jaBusca.has(normalizar(cargo))) continue;
    contagem.set(cargo, (contagem.get(cargo) || 0) + 1);
  }
  return [...contagem.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, maximo).map(([termo, vezes]) => ({ termo, vezes }));
}

// ---------- tendência do mercado (histórico do robô) ----------

/** Compara o mês atual com o anterior: requisitos que mais cresceram e o total de vagas por mês. */
export function tendenciaMercado(mercado, quantos = 10) {
  const meses = Object.keys(mercado?.meses || {}).sort();
  if (!meses.length) return null;
  const atual = mercado.meses[meses.at(-1)];
  const anterior = meses.length > 1 ? mercado.meses[meses.at(-2)] : null;
  const fatia = (m, n) => (m?.total ? (100 * n) / m.total : 0);
  const requisitos = Object.entries(atual.requisitos || {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, quantos)
    .map(([nome, n]) => {
      const pct = Math.round(fatia(atual, n));
      const antes = anterior ? Math.round(fatia(anterior, anterior.requisitos?.[nome] || 0)) : null;
      return { nome, vagas: n, pct, variacao: antes === null ? null : pct - antes };
    });
  return {
    mes: meses.at(-1),
    total: atual.total,
    remotas: atual.total ? Math.round((100 * (atual.remotas || 0)) / atual.total) : 0,
    porMes: meses.map((m) => ({ mes: m, total: mercado.meses[m].total })),
    requisitos,
    fontes: Object.entries(atual.fontes || {}).sort((a, b) => b[1] - a[1]),
  };
}

/** Dias desde a última atualização da lista do robô. */
export function diasSemAtualizar(atualizado, agora = new Date()) {
  if (!atualizado) return null;
  return Math.floor((agora - new Date(atualizado)) / 86400000);
}
