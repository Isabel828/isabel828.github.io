// "Por que não me chamaram": compara as candidaturas que tiveram resposta positiva com as que ficaram
// sem resposta e aponta os padrões que mais separam os dois grupos. Mostra padrões, não certezas:
// o app não sabe o motivo real de cada recusa.

const CHAMADA = ["entrevista", "proposta", "aprovada"];
export const DIAS_SEM_RESPOSTA = 14;
export const MINIMO = 10;

const dias = (de, ate) => Math.round((new Date(`${ate.slice(0, 10)}T12:00:00Z`) - new Date(`${de.slice(0, 10)}T12:00:00Z`)) / 86400000);
const notaDe = (h) => h.resultado?.coberturaObrigatoria ?? h.resultado?.coberturaDesejavel ?? null;
const media = (xs) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);

/**
 * Separa as candidaturas em chamadas (entrevista, proposta, aprovada, ou recusada depois de entrevista),
 * sem resposta (recusada sem entrevista, ou 14 dias ou mais em "Me candidatei") e em análise (ainda cedo).
 */
export function separarCandidaturas(historico, hoje) {
  const chamadas = [];
  const semResposta = [];
  const emAnalise = [];
  for (const h of historico) {
    const st = h.status || "salva";
    if (st === "salva") continue;
    const desde = h.candidatouEm || h.statusData || h.data?.slice(0, 10) || hoje;
    if (CHAMADA.includes(st) || (st === "recusada" && h.entrevista)) chamadas.push(h);
    else if (st === "recusada" || (st === "candidatei" && dias(desde, hoje) >= DIAS_SEM_RESPOSTA)) semResposta.push(h);
    else emAnalise.push(h);
  }
  return { chamadas, semResposta, emAnalise };
}

/** Taxa de chamada para cada valor de um atributo (só grupos com pelo menos "minimo" candidaturas). */
function taxaPor(chamadas, semResposta, chave, minimo = 3) {
  const grupos = new Map();
  const somar = (h, chamou) => {
    const k = chave(h);
    if (k === null || k === undefined || k === "") return;
    const g = grupos.get(k) || { nome: k, total: 0, chamadas: 0 };
    g.total += 1;
    if (chamou) g.chamadas += 1;
    grupos.set(k, g);
  };
  chamadas.forEach((h) => somar(h, true));
  semResposta.forEach((h) => somar(h, false));
  return [...grupos.values()].filter((g) => g.total >= minimo).map((g) => ({ ...g, taxa: pct(g.chamadas, g.total) })).sort((a, b) => b.taxa - a.taxa || b.total - a.total);
}

/** Diferença de taxa entre o melhor e o pior grupo de um fator, para ordenar as conclusões. */
const peso = (grupos) => (grupos.length >= 2 ? grupos[0].taxa - grupos.at(-1).taxa : 0);

function nivelDaVaga(h) {
  const n = h.dados?.niveis || [];
  if (n.some((x) => ["Sênior", "Especialista"].includes(x))) return "Sênior ou especialista";
  if (n.includes("Pleno")) return "Pleno";
  if (n.some((x) => ["Júnior", "Estágio", "Trainee"].includes(x))) return "Júnior, estágio ou trainee";
  return "Nível não informado";
}

function faixaNota(h) {
  const n = notaDe(h);
  if (n === null) return null;
  return n >= 70 ? "70% ou mais" : n >= 40 ? "40% a 69%" : "Menos de 40%";
}

/**
 * Análise completa. "extras" recebe funções que dependem do resto do app:
 * notaATS(h) → 0 a 100 do currículo usado; idioma(h) → "pt" | "en" | "es"; fonte(h) → nome do site.
 */
export function diagnosticar(historico, hoje, extras = {}) {
  const { chamadas, semResposta, emAnalise } = separarCandidaturas(historico, hoje);
  const total = chamadas.length + semResposta.length;
  const base = { total, chamadas: chamadas.length, semResposta: semResposta.length, emAnalise: emAnalise.length, taxa: pct(chamadas.length, total) };
  if (total < MINIMO || !semResposta.length) return { ...base, pronto: false, faltam: Math.max(0, MINIMO - total) };

  const fatores = [];
  const adicionar = (id, titulo, grupos, explicar) => {
    if (grupos.length >= 2) fatores.push({ id, titulo, grupos, peso: peso(grupos), conclusao: explicar(grupos) });
  };

  // 1. Aderência ao currículo
  const notaCham = media(chamadas.map(notaDe).filter((n) => n !== null));
  const notaSem = media(semResposta.map(notaDe).filter((n) => n !== null));
  adicionar("aderencia", "Aderência da vaga ao currículo", taxaPor(chamadas, semResposta, faixaNota), (g) => {
    const alta = g.find((x) => x.nome === "70% ou mais");
    const baixa = g.find((x) => x.nome === "Menos de 40%");
    if (alta && baixa && alta.taxa > baixa.taxa) return `Vagas com 70% ou mais de aderência te chamaram em ${alta.taxa}% das vezes (${alta.chamadas} de ${alta.total}); abaixo de 40%, em ${baixa.taxa}% (${baixa.chamadas} de ${baixa.total}). Priorize as vagas mais compatíveis.`;
    return `A taxa de chamada vai de ${g.at(-1).taxa}% (${g.at(-1).nome.toLowerCase()}) a ${g[0].taxa}% (${g[0].nome.toLowerCase()}).`;
  });

  // 2. Competências que faltavam
  const contarFaltas = (lista) => {
    const c = new Map();
    for (const h of lista) for (const n of new Set(h.resultado?.obrigatoriosFaltando || [])) c.set(n, (c.get(n) || 0) + 1);
    return c;
  };
  const faltaSem = contarFaltas(semResposta);
  const faltaCham = contarFaltas(chamadas);
  const lacunas = [...faltaSem.entries()]
    .map(([nome, n]) => ({ nome, semResposta: n, pctSem: pct(n, semResposta.length), chamadas: faltaCham.get(nome) || 0, pctCham: pct(faltaCham.get(nome) || 0, chamadas.length || 1) }))
    .filter((l) => l.semResposta >= 2 && l.pctSem - l.pctCham >= 20)
    .sort((a, b) => b.pctSem - b.pctCham - (a.pctSem - a.pctCham) || b.semResposta - a.semResposta)
    .slice(0, 5);
  if (lacunas.length) {
    const l = lacunas[0];
    fatores.push({
      id: "lacunas",
      titulo: "O que faltava no currículo",
      lacunas,
      peso: l.pctSem - l.pctCham,
      conclusao: `${l.nome} faltava em ${l.semResposta} das ${semResposta.length} vagas sem resposta (${l.pctSem}%), contra ${l.pctCham}% das que te chamaram. É a competência que mais separa os dois grupos: estude ou mostre melhor no currículo, se já tiver.`,
    });
  }

  // 3. Nível da vaga
  adicionar("nivel", "Nível da vaga", taxaPor(chamadas, semResposta, nivelDaVaga), (g) => {
    const alto = g.find((x) => x.nome === "Sênior ou especialista");
    if (alto && alto.taxa < g[0].taxa) return `Em vagas sênior ou de especialista você foi chamada em ${alto.taxa}% (${alto.chamadas} de ${alto.total}), contra ${g[0].taxa}% em vagas de nível ${g[0].nome.toLowerCase()}. Concentre-se no nível em que você é chamada.`;
    return `Você é mais chamada em vagas de nível ${g[0].nome.toLowerCase()} (${g[0].taxa}%).`;
  });

  // 4. Currículo ajustado e mensagens
  adicionar("ajustado", "Currículo ajustado para a vaga", taxaPor(chamadas, semResposta, (h) => (h.docs?.curriculo ? "Com currículo ajustado no app" : "Sem currículo ajustado")), (g) => {
    const com = g.find((x) => x.nome.startsWith("Com"));
    const sem = g.find((x) => x.nome.startsWith("Sem"));
    if (com && sem && com.taxa > sem.taxa) return `Com o currículo ajustado no app: ${com.chamadas} chamadas em ${com.total} (${com.taxa}%). Sem ajustar: ${sem.chamadas} em ${sem.total} (${sem.taxa}%). Ajustar para cada vaga está fazendo diferença.`;
    if (com && sem) return `Ajustar o currículo ainda não mudou sua taxa (${com.taxa}% com, ${sem.taxa}% sem). Revise o resumo e as competências em destaque.`;
    return "";
  });
  adicionar("contato", "Carta ou mensagem ao recrutador", taxaPor(chamadas, semResposta, (h) => (h.docs?.carta || h.docs?.mensagem ? "Mandou carta ou mensagem" : "Sem carta nem mensagem")), (g) => {
    const com = g.find((x) => x.nome.startsWith("Mandou"));
    const sem = g.find((x) => x.nome.startsWith("Sem"));
    if (com && sem && com.taxa > sem.taxa) return `Quando você mandou carta ou mensagem, foi chamada em ${com.taxa}% das vezes, contra ${sem.taxa}% sem. Vale mandar sempre.`;
    if (com && sem) return `Carta ou mensagem ainda não mudaram sua taxa (${com.taxa}% com, ${sem.taxa}% sem).`;
    return "";
  });

  // 5. Nota do currículo para ATS
  if (extras.notaATS) {
    adicionar("ats", "Nota do currículo para sistemas de recrutamento", taxaPor(chamadas, semResposta, (h) => {
      const n = extras.notaATS(h);
      return n === null || n === undefined ? null : n >= 80 ? "Nota 80 ou mais" : "Nota abaixo de 80";
    }), (g) => {
      const boa = g.find((x) => x.nome === "Nota 80 ou mais");
      const ruim = g.find((x) => x.nome === "Nota abaixo de 80");
      return boa && ruim && boa.taxa > ruim.taxa ? `Com o currículo nota 80 ou mais para ATS você foi chamada em ${boa.taxa}%; abaixo disso, em ${ruim.taxa}%. Corrija os itens da checagem para ATS.` : "";
    });
  }

  // 6. Modelo de PDF
  adicionar("modelo", "Modelo do PDF", taxaPor(chamadas, semResposta, (h) => h.docs?.modelo || null), (g) => `O modelo ${g[0].nome} teve a maior taxa de chamada (${g[0].taxa}%, ${g[0].chamadas} de ${g[0].total}); o ${g.at(-1).nome}, a menor (${g.at(-1).taxa}%).`);

  // 7. Rapidez
  const atraso = (h) => (h.publicada && h.candidatouEm ? Math.max(0, dias(h.publicada, h.candidatouEm)) : null);
  adicionar("rapidez", "Rapidez para se candidatar", taxaPor(chamadas, semResposta, (h) => {
    const d = atraso(h);
    return d === null ? null : d <= 3 ? "Até 3 dias depois de publicada" : "4 dias ou mais depois";
  }), (g) => {
    const cedo = g.find((x) => x.nome.startsWith("Até"));
    const tarde = g.find((x) => x.nome.startsWith("4"));
    return cedo && tarde && cedo.taxa > tarde.taxa ? `Candidaturas feitas até 3 dias depois da publicação te chamaram em ${cedo.taxa}%, contra ${tarde.taxa}% depois disso. Ative os avisos de vagas novas e candidate-se cedo.` : "";
  });

  // 8. Site, modalidade e idioma
  if (extras.fonte) adicionar("site", "Site da vaga", taxaPor(chamadas, semResposta, extras.fonte), (g) => `${g[0].nome} é onde você mais é chamada (${g[0].taxa}%, ${g[0].chamadas} de ${g[0].total}); ${g.at(-1).nome}, onde menos (${g.at(-1).taxa}%).`);
  adicionar("modalidade", "Modalidade", taxaPor(chamadas, semResposta, (h) => h.dados?.modalidade || null), (g) => `Vagas ${g[0].nome.toLowerCase()} te chamaram em ${g[0].taxa}%; ${g.at(-1).nome.toLowerCase()}, em ${g.at(-1).taxa}%.${/remot/i.test(g.at(-1).nome) ? " Vagas remotas recebem muito mais candidatos: equilibre com vagas da sua cidade." : ""}`);
  if (extras.idioma) {
    const nomes = { pt: "Vagas em português", en: "Vagas em inglês", es: "Vagas em espanhol" };
    adicionar("idioma", "Idioma da vaga", taxaPor(chamadas, semResposta, (h) => nomes[extras.idioma(h)] || null), (g) => {
      const estrangeira = g.find((x) => x.nome !== "Vagas em português");
      return estrangeira && estrangeira.taxa < g[0].taxa ? `${estrangeira.nome}: ${estrangeira.taxa}% de chamada. Mande o currículo no idioma da vaga (o app traduz).` : "";
    });
  }

  fatores.sort((a, b) => b.peso - a.peso);
  const conclusoes = fatores.filter((f) => f.conclusao && f.peso >= 10).slice(0, 3).map((f) => ({ titulo: f.titulo, texto: f.conclusao }));
  return { ...base, pronto: true, notaChamadas: notaCham, notaSemResposta: notaSem, fatores, conclusoes };
}
