// Revisão linha a linha: cada item do currículo ganha uma sugestão concreta (verbo de ação no passado,
// resultado com número, tamanho), e a pessoa aceita ou ignora. Nada muda sem o toque dela.

const NOMINAIS = {
  desenvolvimento: "Desenvolvi", elaboracao: "Elaborei", criacao: "Criei", implementacao: "Implementei", implantacao: "Implantei",
  analise: "Analisei", organizacao: "Organizei", controle: "Controlei", acompanhamento: "Acompanhei", monitoramento: "Monitorei",
  gestao: "Gerenciei", gerenciamento: "Gerenciei", manutencao: "Fiz a manutenção", atendimento: "Atendi", suporte: "Dei suporte",
  apoio: "Apoiei", auxilio: "Auxiliei", participacao: "Participei", treinamento: "Treinei", planejamento: "Planejei",
  execucao: "Executei", realizacao: "Realizei", coordenacao: "Coordenei", levantamento: "Levantei", producao: "Produzi",
  construcao: "Construí", automacao: "Automatizei", atualizacao: "Atualizei", configuracao: "Configurei", instalacao: "Instalei",
  montagem: "Montei", emissao: "Emiti", lancamento: "Lancei", conferencia: "Conferi", separacao: "Separei", reposicao: "Repus",
  venda: "Vendi", vendas: "Vendi", responsavel: "Fui responsável", elaboracoes: "Elaborei", digitacao: "Digitei", cadastro: "Cadastrei",
};
// Verbos que continuam com a preposição ("Dei suporte a", "Auxiliei na", "Fui responsável por").
const MANTEM_PREPOSICAO = new Set(["Dei suporte", "Auxiliei", "Fiz a manutenção", "Fui responsável"]);
const IRREGULARES = {
  fazer: "Fiz", ter: "Tive", dar: "Dei", ser: "Fui", estar: "Estive", trazer: "Trouxe", manter: "Mantive", obter: "Obtive",
  propor: "Propus", compor: "Compus", ver: "Vi", ir: "Fui", por: "Pus", conduzir: "Conduzi", produzir: "Produzi", traduzir: "Traduzi",
  construir: "Construí", distribuir: "Distribuí", contribuir: "Contribuí", incluir: "Incluí", concluir: "Concluí",
};
const PREPOSICAO_PARA_ARTIGO = { de: "", do: "o", da: "a", dos: "os", das: "as", a: "", ao: "o", "à": "a", aos: "os", "às": "as" };
const PARA_PARTICIPEI = { em: "de", no: "do", na: "da", nos: "dos", nas: "das", de: "de", do: "do", da: "da", dos: "dos", das: "das" };
const ITEM = /^\s*[-•·*▪●]\s*/;

const semAcento = (t) => t.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const maiuscula = (t) => (t ? t[0].toUpperCase() + t.slice(1) : t);

/** Passa do infinitivo ou gerúndio para o passado em primeira pessoa (desenvolver → desenvolvi). */
function passado(palavra) {
  const p = palavra.toLowerCase();
  if (IRREGULARES[semAcento(p)]) return IRREGULARES[semAcento(p)];
  let raiz;
  let fim;
  if (/(ando)$/.test(p)) { raiz = p.slice(0, -4); fim = "ar"; } else if (/(endo)$/.test(p)) { raiz = p.slice(0, -4); fim = "er"; } else if (/(indo)$/.test(p)) { raiz = p.slice(0, -4); fim = "ir"; } else if (/(ar|er|ir)$/.test(p)) { raiz = p.slice(0, -2); fim = p.slice(-2); } else return null;
  if (raiz.length < 3) return null;
  if (fim === "ar") {
    if (raiz.endsWith("c")) return maiuscula(`${raiz.slice(0, -1)}quei`);
    if (raiz.endsWith("g")) return maiuscula(`${raiz}uei`);
    if (raiz.endsWith("ç")) return maiuscula(`${raiz.slice(0, -1)}cei`);
    return maiuscula(`${raiz}ei`);
  }
  return maiuscula(`${raiz}i`);
}

/** Reescreve o começo do item com verbo de ação no passado. Devolve null quando não há o que mudar. */
export function comVerboDeAcao(item) {
  const texto = item.replace(ITEM, "").trim();
  if (!texto) return null;
  const m = texto.match(/^([A-Za-zÀ-ú]+)\s+(de|da|do|das|dos|em|no|na|nos|nas|a|ao|aos|à|às|pela|pelo|pelas|pelos|por)\s+(.+)$/);
  if (m) {
    const verbo = NOMINAIS[semAcento(m[1])];
    if (verbo) {
      const [, , prep, resto] = m;
      if (MANTEM_PREPOSICAO.has(verbo)) return `${verbo} ${prep} ${resto}`;
      if (verbo === "Participei") return `Participei ${PARA_PARTICIPEI[prep] || prep} ${resto}`;
      if (prep in PREPOSICAO_PARA_ARTIGO) return `${verbo} ${[PREPOSICAO_PARA_ARTIGO[prep], resto].filter(Boolean).join(" ")}`;
      return `${verbo} ${prep} ${resto}`;
    }
  }
  const v = texto.match(/^([A-Za-zÀ-ú]+)(\s+.+)$/);
  if (v && /(ar|er|ir|ando|endo|indo)$/i.test(v[1]) && !/^(familiar|regular|similar|particular|popular|lugar|celular|escolar|militar|exemplar|titular|mulher|poder|dever|prazer|lazer|qualquer|outubro)$/i.test(v[1])) {
    const pass = passado(v[1]);
    if (pass) return `${pass}${v[2]}`;
  }
  return null;
}

const TEM_NUMERO = /\d|\b(um|uma|dois|duas|tr[eê]s|quatro|cinco|dez|cem|mil)\b/i;
const SECAO_ITENS = /^(experiencia|historico|atuacao|trajetoria|projetos?|atividades|voluntariado)/;
const TITULO = (l) => l.trim().length > 2 && l.trim().length <= 40 && !ITEM.test(l) && !/[.;,]$/.test(l.trim()) && /^[A-ZÀ-Ú]/.test(l.trim());

/**
 * Sugestões item por item nas seções de experiência e projetos.
 * Cada uma: { indice (linha no texto), original, sugerida (ou null), motivos, pedeNumero }.
 */
export function revisarLinhas(texto) {
  const linhas = (texto || "").split(/\r?\n/);
  let naSecao = false;
  const saida = [];
  linhas.forEach((linha, indice) => {
    if (TITULO(linha)) { naSecao = SECAO_ITENS.test(semAcento(linha.trim())); return; }
    if (!naSecao || !ITEM.test(linha)) return;
    const corpo = linha.replace(ITEM, "").trim();
    if (corpo.length < 12) return;
    const motivos = [];
    const nova = comVerboDeAcao(linha);
    if (nova && nova !== corpo) motivos.push("Comece com verbo de ação no passado: mostra o que você fez.");
    const pedeNumero = !TEM_NUMERO.test(corpo);
    if (pedeNumero) motivos.push("Sem número: quantos, quanto tempo ou qual porcentagem?");
    if (corpo.length > 220) motivos.push("Item longo: divida em dois, cada um com uma entrega.");
    if (motivos.length) saida.push({ indice, original: linha, sugerida: nova && nova !== corpo ? `- ${nova}` : null, motivos, pedeNumero });
  });
  return saida;
}

/** Troca a linha do currículo pela sugerida (ou acrescenta o resultado que a pessoa escreveu). */
export function aplicarNaLinha(texto, indice, { nova = null, resultado = "" } = {}) {
  const linhas = texto.split(/\r?\n/);
  if (indice < 0 || indice >= linhas.length) return texto;
  let linha = nova ?? linhas[indice];
  const r = resultado.trim().replace(/[.;\s]+$/, "");
  if (r) linha = `${linha.replace(/[.;\s]+$/, "")}. Resultado: ${r[0].toLowerCase()}${r.slice(1)}.`;
  linhas[indice] = linha;
  return linhas.join("\n");
}
