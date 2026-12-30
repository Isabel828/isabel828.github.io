// Teste rápido do jeito de trabalhar: a pessoa escolhe, entre duas frases, a que mais combina com ela.
// O resultado são palavras dela mesma para o resumo e para a pergunta "como você se descreve?".
// Não é um teste psicológico e não dá nota: só ajuda a pôr em palavras o que a pessoa já sabe de si.

export const TRACOS = {
  organizacao: { nome: "organizada", dica: "Conte como você planeja a semana ou controla prazos." },
  comunicacao: { nome: "comunicativa", dica: "Dê um exemplo de quando você explicou algo difícil para alguém." },
  analise: { nome: "analítica", dica: "Conte um problema que você resolveu olhando números ou causas." },
  iniciativa: { nome: "com iniciativa", dica: "Conte algo que você começou sem ninguém pedir." },
  colaboracao: { nome: "colaborativa", dica: "Conte um trabalho em equipe e qual foi a sua parte." },
  adaptacao: { nome: "adaptável", dica: "Conte uma mudança de última hora e como você lidou." },
  detalhe: { nome: "atenta aos detalhes", dica: "Conte um erro que você evitou porque conferiu." },
  lideranca: { nome: "que gosta de liderar", dica: "Conte quando você organizou outras pessoas para uma entrega." },
};

export const PERGUNTAS_PERFIL = [
  ["Antes de começar, faço uma lista do que precisa ser feito", "organizacao", "Começo logo e ajusto o caminho no meio", "adaptacao"],
  ["Prefiro conversar para resolver uma dúvida", "comunicacao", "Prefiro pesquisar e testar sozinha primeiro", "analise"],
  ["Gosto de propor melhorias no jeito de fazer", "iniciativa", "Gosto de fazer muito bem o que foi combinado", "detalhe"],
  ["Rendo mais trabalhando com outras pessoas", "colaboracao", "Rendo mais com uma tarefa só minha", "organizacao"],
  ["Num problema, quero entender a causa", "analise", "Num problema, quero achar uma saída rápida", "adaptacao"],
  ["Num grupo, costumo dividir as tarefas", "lideranca", "Num grupo, costumo ajudar quem está com dificuldade", "colaboracao"],
  ["Confiro duas vezes antes de entregar", "detalhe", "Entrego e peço retorno para melhorar", "comunicacao"],
  ["Quando vejo algo parado, vou atrás", "iniciativa", "Quando o plano muda, me adapto sem drama", "adaptacao"],
].map(([a, ta, b, tb]) => ({ a, ta, b, tb }));

/** respostas: lista com "a" ou "b" por pergunta. Devolve os três traços mais escolhidos e uma frase. */
export function resultadoPerfil(respostas = []) {
  const pontos = {};
  PERGUNTAS_PERFIL.forEach((q, i) => {
    const r = respostas[i];
    if (r === "a") pontos[q.ta] = (pontos[q.ta] || 0) + 1;
    if (r === "b") pontos[q.tb] = (pontos[q.tb] || 0) + 1;
  });
  const ordem = Object.keys(pontos).sort((x, y) => pontos[y] - pontos[x] || Object.keys(TRACOS).indexOf(x) - Object.keys(TRACOS).indexOf(y));
  const top = ordem.slice(0, 3).map((id) => ({ id, ...TRACOS[id] }));
  if (!top.length) return { tracos: [], frase: "" };
  const nomes = top.map((t) => t.nome);
  const lista = nomes.length > 1 ? `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}` : nomes[0];
  return { tracos: top, frase: `Sou uma pessoa ${lista}.` };
}
