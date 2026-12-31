// Lógica do comunicador, sem tela: pedidos, tópico e o aviso enviado ao ntfy.
// É a mesma ideia do Comunicador Assistivo com BitDogLab, agora no celular ou tablet de quem está acamada.

export const NTFY = "https://ntfy.sh";

// Prioridades do ntfy: 5 urgente (toca mesmo no silencioso, se o cuidador permitir), 4 alta, 3 padrão, 2 sem som.
export const PEDIDOS_PADRAO = [
  { id: "agua", rotulo: "Água", mensagem: "Quero água", prioridade: 3, icone: "💧", tag: "droplet" },
  { id: "remedio", rotulo: "Remédio", mensagem: "Está na hora do remédio ou preciso de remédio", prioridade: 4, icone: "💊", tag: "pill" },
  { id: "dor", rotulo: "Dor", mensagem: "Estou com dor", prioridade: 4, icone: "🤕", tag: "face_with_head_bandage" },
  { id: "banheiro", rotulo: "Banheiro", mensagem: "Preciso ir ao banheiro", prioridade: 4, icone: "🚻", tag: "restroom" },
  { id: "posicao", rotulo: "Mudar de posição", mensagem: "Quero mudar de posição", prioridade: 3, icone: "🛏️", tag: "bed" },
  { id: "fome", rotulo: "Fome", mensagem: "Estou com fome", prioridade: 3, icone: "🍲", tag: "stew" },
  { id: "frio", rotulo: "Frio", mensagem: "Estou com frio", prioridade: 3, icone: "🥶", tag: "cold_face" },
  { id: "calor", rotulo: "Calor", mensagem: "Estou com calor", prioridade: 3, icone: "🥵", tag: "hot_face" },
  { id: "companhia", rotulo: "Venha aqui", mensagem: "Pode vir aqui, por favor?", prioridade: 3, icone: "🙋", tag: "raising_hand" },
  { id: "bem", rotulo: "Estou bem", mensagem: "Estou bem, obrigada", prioridade: 2, icone: "🙂", tag: "slightly_smiling_face" },
  { id: "urgente", rotulo: "Ajuda urgente", mensagem: "AJUDA URGENTE! Venha agora.", prioridade: 5, icone: "🚨", tag: "rotating_light", urgente: true },
];

const LETRAS = "abcdefghijkmnpqrstuvwxyz23456789";

/** Tópico difícil de adivinhar: no ntfy, quem souber o nome do tópico pode ler os avisos. */
export function gerarTopico(nome = "", aleatorio = (n) => crypto.getRandomValues(new Uint8Array(n))) {
  const base = nome.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 12) || "cuidado";
  const bytes = aleatorio(12);
  const sufixo = Array.from(bytes, (b) => LETRAS[b % LETRAS.length]).join("");
  return `${base}-${sufixo}`;
}

export const topicoValido = (t = "") => /^[A-Za-z0-9_-]{8,64}$/.test(t);
export const topicoResposta = (topico) => `${topico}-volta`;

/**
 * Corpo JSON publicado no ntfy. O botão "Estou indo" do aviso publica a resposta
 * no tópico de volta, que o app da pessoa acamada escuta.
 */
export function montarAviso(pedido, { topico, nome = "", cuidadorNome = "" } = {}) {
  const volta = `${NTFY}/${topicoResposta(topico)}`;
  return {
    topic: topico,
    title: nome ? `${nome} chamou` : "Pedido de ajuda",
    message: pedido.mensagem,
    priority: pedido.prioridade,
    tags: [pedido.tag],
    actions: [
      { action: "http", label: "Estou indo", url: volta, method: "POST", body: `${cuidadorNome || "Alguém"} está indo`, clear: true },
      { action: "http", label: "Em 5 minutos", url: volta, method: "POST", body: `${cuidadorNome || "Alguém"} vai em 5 minutos`, clear: true },
    ],
  };
}

/**
 * Envio pelo endereço de publicação do canal (GET /publish), com tudo no endereço:
 * é o caminho que o ntfy aceita direto do navegador, sem bloqueio.
 */
export function montarEnvio(pedido, opcoes = {}) {
  const a = montarAviso(pedido, opcoes);
  const limpar = (t) => String(t).replace(/[,;=]/g, " ").replace(/\s+/g, " ").trim();
  const botoes = a.actions.map((b) => `http, ${limpar(b.label)}, ${b.url}, method=POST, body=${limpar(b.body)}, clear=true`).join("; ");
  const q = new URLSearchParams({ message: a.message, title: a.title, priority: String(a.priority), tags: a.tags.join(","), actions: botoes });
  return { url: `${NTFY}/${encodeURIComponent(a.topic)}/publish?${q.toString().replace(/\+/g, "%20")}` };
}

/** Resposta de quem atende ("Estou indo"), publicada no canal de volta. */
export function montarResposta(topico, texto) {
  const q = new URLSearchParams({ message: texto, tags: "white_check_mark" });
  return `${NTFY}/${encodeURIComponent(topicoResposta(topico))}/publish?${q.toString().replace(/\+/g, "%20")}`;
}

/** Link que abre o comunicador já no modo de quem atende, com o canal. */
export function linkAtender(base, topico) {
  return `${base.replace(/[#?].*$/, "")}#atender=${encodeURIComponent(topico)}`;
}

/** Link para o cuidador assinar o tópico no app ntfy (Android abre o app direto). */
export function linksDoCuidador(topico) {
  return { web: `${NTFY}/${topico}`, app: `ntfy://ntfy.sh/${topico}` };
}

/** Guarda o histórico do dia: hora e pedido, para quem cuida ver o que foi pedido e quando. */
export function registrar(historico, pedido, quando = new Date(), maximo = 200) {
  return [{ id: pedido.id, rotulo: pedido.rotulo, hora: quando.toISOString() }, ...historico].slice(0, maximo);
}

/** Resumo para o médico ou a enfermagem: quantas vezes cada pedido apareceu nas últimas horas. */
export function resumoDoHistorico(historico, { horas = 24, agora = new Date() } = {}) {
  const desde = agora.getTime() - horas * 3600 * 1000;
  const conta = {};
  for (const h of historico) if (new Date(h.hora).getTime() >= desde) conta[h.rotulo] = (conta[h.rotulo] || 0) + 1;
  return Object.entries(conta).sort((a, b) => b[1] - a[1]);
}

/** WhatsApp com DDD: devolve só os dígitos com 55 na frente, ou "" se não parecer um celular do Brasil. */
export function normalizarTelefone(t = "") {
  let d = String(t).replace(/\D/g, "");
  if (d.startsWith("55") && (d.length === 12 || d.length === 13)) d = d.slice(2);
  if (d.startsWith("0")) d = d.slice(1);
  return d.length === 10 || d.length === 11 ? `55${d}` : "";
}

export function linkWhatsApp(telefone, texto) {
  return `https://wa.me/${normalizarTelefone(telefone)}?text=${encodeURIComponent(texto)}`;
}
