// Especialista em currículo: identifica o sistema de recrutamento (ATS) da vaga,
// confere se o currículo está fácil de ler por esses sistemas e liga vagas parecidas.
import { normalizar, extrairDados } from "./motor.js";
import { separarSecoes } from "./textos.js";

const DICAS_GERAIS = [
  "Use uma coluna só, sem tabelas, ícones ou imagens: o sistema lê o texto de cima para baixo.",
  "Use títulos comuns: Resumo, Experiência, Formação, Competências, Projetos.",
  "Escreva as competências com as mesmas palavras da vaga (por exemplo, \"Power BI\", e não só \"BI\").",
  "Envie em PDF com texto selecionável, não um PDF escaneado ou uma foto.",
];

const SISTEMAS = [
  { nome: "Gupy", dominios: ["gupy.io"], texto: /\bgupy\b/, dicas: [
    "Na Gupy, além do arquivo, conta o que está preenchido no seu perfil da plataforma: use as mesmas palavras do currículo nas experiências e competências do perfil.",
    "Responda as perguntas da vaga com atenção: algumas são eliminatórias.",
    "Muitas vagas têm testes depois da inscrição (como perfil comportamental ou lógica). Reserve um tempo para fazer com calma.",
  ] },
  { nome: "LinkedIn", dominios: ["linkedin.com", "lnkd.in"], texto: /candidatura simplificada|easy apply/, dicas: [
    "Na candidatura simplificada, o recrutador costuma ver o seu perfil antes do arquivo: deixe o título e as competências do perfil com as palavras da vaga.",
    "Confira as perguntas de triagem (anos de experiência, cidade, pretensão) antes de enviar.",
  ] },
  { nome: "InHire", dominios: ["inhire.app", "inhire.com.br"], texto: /\binhire\b/, dicas: [
    "Na InHire não há conta de candidato: a inscrição é pelo formulário da própria vaga, com o PDF e as perguntas de cadastro. Responda as perguntas com as mesmas palavras da vaga, porque a triagem lê currículo e respostas juntos.",
    "Depois da inscrição, muitas empresas mandam por e-mail uma entrevista por WhatsApp, respondida em áudio e conduzida pela IA da plataforma, com prazo de alguns dias úteis. Responda com exemplos reais: o que aconteceu, o que você fez e qual foi o resultado.",
    "Algumas vagas têm testes específicos depois do cadastro. Confira o e-mail (e o spam) nos dias seguintes.",
  ] },
  { nome: "Sólides", dominios: ["solides.com.br", "solides.jobs"], texto: /\bsolides\b/, dicas: [
    "Complete o cadastro na plataforma: as empresas filtram também pelos dados preenchidos lá.",
  ] },
  { nome: "Pandapé", dominios: ["pandape"], texto: /\bpandape\b/, dicas: ["Complete o cadastro na plataforma: as empresas filtram também pelos dados preenchidos lá."] },
  { nome: "InfoJobs", dominios: ["infojobs.com.br"], texto: /\binfojobs\b/, dicas: ["Mantenha o currículo do site atualizado: muitas empresas buscam direto na base do InfoJobs."] },
  { nome: "Vagas.com", dominios: ["vagas.com.br"], texto: /vagas\.com/, dicas: ["Mantenha o currículo do site atualizado: muitas empresas buscam direto na base do Vagas.com."] },
  { nome: "Catho", dominios: ["catho.com.br"], texto: /\bcatho\b/, dicas: ["Mantenha o currículo do site atualizado: muitas empresas buscam direto na base da Catho."] },
  { nome: "Indeed", dominios: ["indeed.com"], texto: null, dicas: ["Confira se o currículo do seu perfil Indeed é a versão mais recente antes de se candidatar."] },
  { nome: "Workday", dominios: ["myworkdayjobs.com", "workday.com"], texto: /\bworkday\b/, dicas: [
    "O Workday preenche os campos a partir do arquivo: confira cada campo depois do envio, principalmente datas e cargos.",
    "Se a vaga estiver em inglês, use um currículo em inglês.",
  ] },
  { nome: "Greenhouse", dominios: ["greenhouse.io"], texto: /\bgreenhouse\b/, dicas: ["Se a vaga estiver em inglês, use um currículo em inglês, com os títulos das seções em inglês."] },
  { nome: "Lever", dominios: ["lever.co"], texto: null, dicas: ["Se a vaga estiver em inglês, use um currículo em inglês, com os títulos das seções em inglês."] },
  { nome: "SAP SuccessFactors", dominios: ["successfactors", "sapsf"], texto: /successfactors/, dicas: ["O sistema preenche os campos a partir do arquivo: confira cada campo depois do envio."] },
  { nome: "Oracle Taleo", dominios: ["taleo.net", "oraclecloud.com"], texto: /\btaleo\b/, dicas: ["O sistema preenche os campos a partir do arquivo: confira cada campo depois do envio."] },
  { nome: "Recrutei", dominios: ["recrutei.com.br"], texto: /\brecrutei\b/, dicas: [] },
  { nome: "Abler", dominios: ["abler.com.br"], texto: /\babler\b/, dicas: [] },
  { nome: "99Freelas", dominios: ["99freelas.com.br"], texto: null, dicas: ["Em freelance, a proposta pesa mais que o currículo: cite um projeto parecido do seu portfólio e o prazo."] },
  { nome: "Workana", dominios: ["workana.com"], texto: null, dicas: ["Em freelance, a proposta pesa mais que o currículo: cite um projeto parecido do seu portfólio e o prazo."] },
  { nome: "CIEE", dominios: ["ciee.org.br"], texto: /\bciee\b/, dicas: ["Mantenha o cadastro do CIEE atualizado, com curso, semestre e horário disponível."] },
  { nome: "IEL", dominios: ["ielcarreiras.com.br", "carreiras.iel.org.br", "iel.org.br"], texto: /\biel\b|euvaldo lodi/, dicas: [
    "No IEL Carreiras, o cadastro do estudante (curso, período, turno e cidade) é o que a equipe usa para indicar você às empresas: mantenha atualizado.",
    "Cada vaga tem um código: use-o para se candidatar ou falar com o IEL.",
  ] },
  { nome: "Super Estágios", dominios: ["superestagios.com.br"], texto: /super ?estagios/, dicas: [
    "Na Super Estágios, cadastro incompleto costuma ser eliminado: preencha curso, semestre, horário e endereço.",
    "Em estágios de órgãos públicos, a seleção costuma ter prova online: confira o edital da vaga.",
  ] },
  { nome: "Quickin", dominios: ["quickin.io"], texto: /\bquickin\b/, dicas: ["Na Quickin, o formulário da vaga traz perguntas de triagem: responda com as palavras da vaga e anexe o PDF ajustado."] },
  { nome: "Teamtailor", dominios: ["teamtailor.com"], texto: /\bteamtailor\b/, dicas: ["Nas páginas da Teamtailor, a candidatura é feita no próprio site da empresa: anexe o PDF e preencha o LinkedIn, que o recrutador costuma abrir."] },
  { nome: "SmartRecruiters", dominios: ["smartrecruiters.com"], texto: /\bsmartrecruiters\b/, dicas: ["A SmartRecruiters lê o PDF e preenche campos sozinha: confira experiência e formação que ela puxou antes de enviar."] },
  { nome: "Workable", dominios: ["workable.com"], texto: /\bworkable\b/, dicas: ["Na Workable, o PDF é lido e vira um perfil: use títulos padrão (Experiência, Formação) para os campos saírem certos."] },
  { nome: "Breezy", dominios: ["breezy.hr"], texto: /\bbreezy\s?hr\b/, dicas: ["Na Breezy, a candidatura é curta: o PDF e as perguntas da vaga são o que o recrutador lê primeiro."] },
  { nome: "Empregare", dominios: ["empregare.com"], texto: /\bempregare\b/, dicas: ["Na Empregare (usada pelo Sicoob e outras empresas), o currículo cadastrado no portal é o que o recrutador vê: preencha experiências, formação e cidade com as mesmas palavras da vaga e anexe o PDF ajustado."] },
  { nome: "Radar Vagas SLZ", dominios: ["radarvagasslz.app"], texto: /\bradar\s*vagas\s*slz\b/, dicas: ["O Radar Vagas SLZ divulga a vaga, mas a candidatura é pelo canal da empresa que aparece na página (e-mail, WhatsApp ou link). Envie o currículo ajustado por esse canal.", "O Radar diz que nunca cobra para candidatura: desconfie de qualquer pedido de pagamento."] },
  { nome: "Agiel", dominios: ["agiel.com.br"], texto: /\bagiel\b/, dicas: ["Na Agiel, cadastre o currículo de estudante no site antes de se candidatar: a agência indica pelo cadastro."] },
  { nome: "FAPEMA", dominios: ["fapema.br"], texto: /\bfapema\b/, dicas: [
    "Editais da FAPEMA são enviados pela plataforma Patronage: crie o cadastro com antecedência e confira a lista de documentos do edital.",
    "Atualize o Currículo Lattes antes de se inscrever: a maioria das bolsas avalia o Lattes.",
  ] },
  { nome: "Senac", dominios: ["senac.br"], texto: null, dicas: ["Os processos seletivos do Senac saem em edital no site do Senac do seu estado: confira requisitos, prazos e etapas lá."] },
  // Portal de carreiras da própria empresa (o último a conferir: só quando nenhum sistema conhecido aparece).
  { nome: "página de carreiras da empresa", dominios: ["carreiras.", "careers.", "trabalheconosco", "trabalhe-conosco", "vagas.", "jobs."], texto: null, dicas: ["A vaga está no site da própria empresa: guarde este link, porque muitas empresas só anunciam aqui.", "Leia a página Sobre e os valores da empresa antes de enviar, e use as mesmas palavras no resumo do currículo."] },
];

/**
 * Onde a pessoa entra ou cria a conta de candidato em cada plataforma. Quando não há uma página de
 * cadastro estável, o link leva à página inicial, onde ficam os botões "Entrar" e "Cadastrar".
 * O app só abre a página: login, senha e cadastro são sempre feitos pela própria pessoa.
 */
const CONTAS = {
  Gupy: { checklist: ["Na Gupy, as perguntas da vaga podem ser eliminatórias, e muitas vagas têm teste de perfil depois: reserve uns 20 minutos."], entrar: "https://login.gupy.io/candidates/signin", criar: "https://login.gupy.io/candidates/signin", passo: "Na tela da Gupy, toque em \"Criar conta\" se for a primeira vez. Dá para entrar com Google, LinkedIn ou e-mail. Seu cadastro vale para todas as vagas da Gupy." },
  LinkedIn: { entrar: "https://www.linkedin.com/login", criar: "https://www.linkedin.com/signup", passo: "Entre na sua conta do LinkedIn. Na vaga, procure \"Candidatura simplificada\" ou \"Candidatar-se\", que pode levar ao site da empresa." },
  Indeed: { entrar: "https://secure.indeed.com/auth", criar: "https://secure.indeed.com/auth", passo: "Entre ou crie a conta com o seu e-mail. O Indeed pode usar o currículo do perfil ou o PDF que você enviar." },
  InfoJobs: { entrar: "https://www.infojobs.com.br/", criar: "https://www.infojobs.com.br/", passo: "Na página do InfoJobs, toque em \"Entrar\" ou em \"Cadastrar CV\". O cadastro é gratuito." },
  Catho: { entrar: "https://www.catho.com.br/", criar: "https://www.catho.com.br/", passo: "Na página da Catho, toque em \"Entrar\" ou crie o cadastro gratuito." },
  "Vagas.com": { entrar: "https://www.vagas.com.br/", criar: "https://www.vagas.com.br/", passo: "Na página do Vagas.com, toque em \"Entrar\" ou em \"Cadastre seu currículo\"." },
  "Sólides": { entrar: "https://vagas.solides.com.br/", criar: "https://vagas.solides.com.br/", passo: "As vagas da Sólides pedem um cadastro rápido na própria página da vaga." },
  InHire: { entrar: null, criar: null, passo: "Na InHire não precisa criar conta: abra a vaga, toque em se candidatar e preencha o formulário com o seu PDF. Fique de olho no e-mail, porque a próxima etapa costuma ser uma entrevista por WhatsApp em áudio." },
  IEL: { entrar: "https://www.ielcarreiras.com.br/", criar: "https://www.ielcarreiras.com.br/", passo: "No IEL Carreiras, entre ou faça o cadastro de estudante com curso, período, turno e cidade. Depois, candidate-se pelo código da vaga." },
  "Super Estágios": { entrar: "https://www.superestagios.com.br/", criar: "https://www.superestagios.com.br/", passo: "Na Super Estágios, entre ou faça o cadastro de estudante completo (curso, semestre, horário e endereço): cadastro incompleto é eliminado." },
  "página de carreiras da empresa": { entrar: null, criar: null, passo: "Na página de carreiras da empresa, abra a vaga e siga o botão de candidatura. Se pedir cadastro, use o mesmo e-mail do currículo." },
  Empregare: { entrar: null, criar: null, passo: "Na Empregare, abra a vaga e toque em Candidatar-se: dá para entrar, cadastrar o currículo ou continuar pelo WhatsApp com o QR Code. No Sicoob, as vagas de todas as cooperativas ficam em sicoob.empregare.com." },
  "Radar Vagas SLZ": { entrar: null, criar: null, passo: "No Radar Vagas SLZ não precisa de conta para ver a vaga: abra a página e use o contato da empresa (e-mail, WhatsApp ou link) para enviar o currículo." },
  Agiel: { entrar: "https://www.agiel.com.br/site/entrar", criar: "https://www.agiel.com.br/site/cadastro-de-curriculo", passo: "Na Agiel, entre ou cadastre o currículo de estudante. Depois, veja as vagas em Novas vagas e candidate-se." },
  FAPEMA: { entrar: "https://patronage.fapema.br/", criar: "https://patronage.fapema.br/", passo: "As inscrições da FAPEMA são pela plataforma Patronage: entre ou crie o cadastro e envie a proposta com os documentos do edital." },
  CIEE: { entrar: "https://portal.ciee.org.br/", criar: "https://portal.ciee.org.br/", passo: "No portal do CIEE, entre ou faça o cadastro de estudante com curso, semestre e horário." },
  "99Freelas": { entrar: "https://www.99freelas.com.br/login", criar: "https://www.99freelas.com.br/register", passo: "Entre como freelancer e envie a proposta pelo próprio projeto." },
  Workana: { entrar: "https://www.workana.com/login", criar: "https://www.workana.com/signup", passo: "Entre como freelancer e envie a proposta pelo próprio projeto." },
};

/** Conta da plataforma para a candidatura: links de entrar e criar, e o que fazer lá. */
export function contaDaPlataforma(nome) {
  return CONTAS[nome] || null;
}

/** Descobre o sistema de recrutamento pelo link da vaga e, se não houver link, pelo texto. */
export function detectarATS(link = "", texto = "") {
  let host = "";
  try { host = new URL(link).hostname.toLowerCase(); } catch { /* sem link */ }
  let achado = host ? SISTEMAS.find((s) => s.dominios.some((d) => host.includes(d))) : null;
  let fonte = achado ? "link" : null;
  if (!achado) {
    const alvo = normalizar(texto);
    achado = SISTEMAS.find((s) => s.texto && s.texto.test(alvo));
    if (achado) fonte = "texto";
  }
  return {
    nome: achado?.nome || null,
    fonte,
    dicas: [...(achado?.dicas || []), ...DICAS_GERAIS],
  };
}

const EMAIL = /[\w.+-]+@[\w-]+\.[\w.]+/;
const TELEFONE = /(?:\+?55\s?)?\(?\d{2}\)?\s?9?\d{4}[-\s]?\d{4}\b/;
const PERFIL = /linkedin\.com|github\.com|portfolio|portfólio|behance|\.github\.io/i;
export const SIMBOLOS = /[\u2605\u2606\u25cf\u25aa\u25a0\u2714\u2716\u2794\u27a4\u{1F300}-\u{1FAFF}]/gu;

/**
 * Checagem do currículo para sistemas de recrutamento: cada item diz o que está certo
 * ou o que ajustar. A nota é a parte dos itens que passaram.
 */
export function verificarCurriculoATS(texto, resultado = null) {
  const { secoes } = separarSecoes(texto);
  const titulos = secoes.map((s) => normalizar(s.titulo));
  const tem = (re) => titulos.some((t) => re.test(t));
  const palavras = texto.split(/\s+/).filter(Boolean).length;
  const itens = [];
  const item = (ok, titulo, detalhe, id = "") => itens.push({ ok, titulo, detalhe, id });

  item(texto.trim().length >= 300, "Texto legível", texto.trim().length >= 300
    ? "O app conseguiu ler o texto do currículo, como um sistema de recrutamento faria."
    : "Pouco texto encontrado. Se o PDF for uma imagem ou foto, o sistema não lê: gere o PDF a partir do Word ou do Google Docs.", "legivel");
  item(EMAIL.test(texto) && TELEFONE.test(texto), "E-mail e telefone", EMAIL.test(texto) && TELEFONE.test(texto)
    ? "Os dois estão no texto."
    : `Falta ${!EMAIL.test(texto) ? "o e-mail" : ""}${!EMAIL.test(texto) && !TELEFONE.test(texto) ? " e " : ""}${!TELEFONE.test(texto) ? "o telefone" : ""} no texto. Coloque no topo, como texto (não dentro de ícone ou imagem).`, "contatos");
  item(PERFIL.test(texto), "LinkedIn, GitHub ou portfólio", PERFIL.test(texto)
    ? "Tem link para o seu perfil ou portfólio."
    : "Coloque o link do LinkedIn e, se tiver, do GitHub ou portfólio, para o recrutador ver seus projetos.", "perfil");
  item(tem(/^(resumo|perfil|objetivo|sobre)/), "Resumo profissional", tem(/^(resumo|perfil|objetivo|sobre)/)
    ? "Tem um resumo no começo."
    : "Comece com 3 ou 4 linhas de resumo, com o cargo que você busca e as principais competências da vaga.", "resumo");
  const secoesPadrao = [["Experiência", /(^|\s)experiencia|^historico profissional|^atuacao profissional|^trajetoria|experience/], ["Formação", /^(formacao|educacao|escolaridade|education)/], ["Competências", /^(competencias|habilidades|conhecimentos|ferramentas|tecnologias|skills)/]];
  const faltando = secoesPadrao.filter(([, re]) => !tem(re)).map(([n]) => n);
  const achados = secoes.map((s) => s.titulo).slice(0, 8);
  item(faltando.length === 0, "Títulos das seções", faltando.length === 0
    ? "Experiência, Formação e Competências estão com títulos que os sistemas reconhecem."
    : `Não encontrei ${faltando.join(", ")}. ${achados.length ? `Títulos que o app leu: ${achados.join(", ")}.` : "O app não achou nenhum título de seção."} Use esses nomes, cada um em uma linha própria.`, "secoes");
  const anos = texto.match(/\b(19|20)\d{2}\b/g) || [];
  item(anos.length >= 2, "Datas das experiências", anos.length >= 2
    ? "As experiências têm datas."
    : "Coloque mês e ano de início e fim em cada experiência (por exemplo, 01/2026 a 07/2026).", "datas");
  const numeros = (texto.match(/\b\d+(?:[.,]\d+)?\s?(?:%|mil|h\b|horas|pessoas|mulheres|homens|alun[oa]s|participantes|usu[aá]ri[oa]s|clientes|empresas|projetos|registros|relat[oó]rios|pain[eé]is|dashboards?|vezes)|r\$\s?\d/gi) || []).length;
  item(numeros >= 2, "Resultados com números", numeros >= 2
    ? `Encontrei ${numeros} resultados com números. Isso chama a atenção de quem lê.`
    : "Mostre resultados com números: quantas pessoas, quanto tempo economizou, quantos painéis, qual porcentagem.", "numeros");
  const tamanhoOk = palavras >= 250 && palavras <= 1100;
  item(tamanhoOk, "Tamanho", tamanhoOk
    ? `${palavras} palavras, um bom tamanho (1 a 2 páginas).`
    : palavras < 250 ? `${palavras} palavras: está curto. Detalhe experiências e projetos.` : `${palavras} palavras: está longo. Corte o que não tem relação com as vagas que você busca.`, "tamanho");
  const simbolos = (texto.match(SIMBOLOS) || []).length;
  const barras = (texto.match(/\|/g) || []).length;
  const limpo = simbolos <= 3 && barras <= 8;
  item(limpo, "Formatação simples", limpo
    ? "Sem ícones nem tabelas que atrapalhem a leitura."
    : "Encontrei ícones ou divisões em colunas. Troque por texto simples, em uma coluna.", "formato");
  if (resultado && resultado.coberturaObrigatoria !== null) {
    const ok = resultado.coberturaObrigatoria >= 70;
    item(ok, "Palavras-chave da vaga", ok
      ? `O currículo tem ${String(resultado.coberturaObrigatoria).replace(".", ",")}% das competências obrigatórias da vaga.`
      : `Só ${String(resultado.coberturaObrigatoria).replace(".", ",")}% das competências obrigatórias aparecem. Se você tem as que faltam (${resultado.obrigatoriosFaltando.slice(0, 3).join(", ")}), escreva com essas palavras.`, "palavras");
  }
  const nota = Math.round((100 * itens.filter((i) => i.ok).length) / itens.length);
  return { nota, itens };
}

// ---------- vagas parecidas ----------

const VAZIAS = new Set(["de", "da", "do", "das", "dos", "e", "em", "para", "com", "a", "o", "jr", "junior", "pleno", "senior", "sr", "vaga", "i", "ii", "iii", "remoto", "hibrido", "presencial"]);
const palavrasDoTitulo = (t) => new Set(normalizar(t).split(/[^a-z0-9]+/).filter((p) => p.length > 1 && !VAZIAS.has(p)));
function jaccard(a, b) {
  if (!a.size && !b.size) return 0;
  let comum = 0;
  for (const x of a) if (b.has(x)) comum += 1;
  return comum / (a.size + b.size - comum);
}
const requisitos = (r) => new Set([...r.obrigatoriosAtendidos, ...r.obrigatoriosFaltando, ...r.desejaveisAtendidos, ...r.desejaveisFaltando]);

/** Semelhança entre duas vagas (0 a 1): 70% pelos requisitos, 30% pelo título. */
export function semelhanca(a, b) {
  return Math.round((0.7 * jaccard(requisitos(a.resultado), requisitos(b.resultado)) + 0.3 * jaccard(palavrasDoTitulo(a.titulo), palavrasDoTitulo(b.titulo))) * 100) / 100;
}

export function vagasSemelhantes(registro, historico, minimo = 0.45) {
  return historico
    .filter((h) => h.id !== registro.id && h.vaga !== registro.vaga)
    .map((h) => ({ registro: h, semelhanca: semelhanca(registro, h) }))
    .filter((x) => x.semelhanca >= minimo)
    .sort((x, y) => y.semelhanca - x.semelhanca);
}

/** Resumo já ajustado numa vaga parecida, para não escrever de novo. */
export function resumoReaproveitado(registro, historico) {
  const parecida = vagasSemelhantes(registro, historico, 0.5).find((x) => x.registro.textos?.resumoPdf?.trim());
  return parecida ? { texto: parecida.registro.textos.resumoPdf, de: parecida.registro.titulo, semelhanca: parecida.semelhanca } : null;
}

/** Separa várias vagas coladas juntas, divididas por uma linha com --- (ou ===). */
export function separarVagas(texto) {
  return texto.split(/^\s*(?:-{3,}|={3,}|_{3,})\s*$/m).map((v) => v.trim()).filter((v) => v.length >= 40);
}

/**
 * Vagas do dia: compara cada vaga com todos os currículos salvos e ordena pela melhor aderência.
 * A descrição que vem das fontes costuma ser um trecho, então a nota é uma estimativa.
 */
/** Vaga remota que aceita gente do Brasil: o robô marca, ou o local diz que vale para o mundo ou a América Latina. */
export function aceitaBrasil(v) {
  if (!v?.remoto) return true;
  if (typeof v.aceitaBrasil === "boolean") return v.aceitaBrasil;
  return /brasil|brazil|latam|latin america|am[eé]rica latina|south america|americas|anywhere|worldwide|qualquer lugar|global/i.test(`${v.local || ""}`);
}

/** Salário que o robô trouxe ou que aparece no texto da vaga. */
export function salarioDaVaga(v) {
  if (v?.salario?.minimo || v?.salario?.maximo) {
    const minimo = Math.round(v.salario.minimo || v.salario.maximo);
    const maximo = Math.round(v.salario.maximo || v.salario.minimo);
    return { minimo, maximo, estimado: Boolean(v.salario.estimado) };
  }
  return extrairDados(`${v?.titulo || ""}\n${v?.descricao || ""}`).salario;
}

export function ranquearVagas(vagas, curriculos, comparador, { ocultas = [], jaComparadas = [] } = {}) {
  const esconder = new Set(ocultas);
  const links = new Set(jaComparadas.filter(Boolean));
  return vagas
    .filter((v) => !esconder.has(v.id))
    .map((v) => {
      // Quando o robô usou IA, os requisitos que ela listou entram na comparação (a descrição costuma vir cortada).
      const extra = v.ia?.requisitos?.length ? `\nRequisitos: ${v.ia.requisitos.join(", ")}` : "";
      const texto = `${v.titulo}\n${v.descricao || ""}${extra}`;
      // Requisitos da IA que o catálogo não conhece (ex.: "licença médica") também contam como não atendidos,
      // para uma vaga de outra área não aparecer com 100% só porque pediu "comunicação".
      const desconhecidos = (v.ia?.requisitos || []).filter((q) => !comparador.encontrar(q).size).length;
      let melhor = null;
      for (const cv of curriculos) {
        const r = comparador.comparar(texto, cv.texto);
        const usaObrigatorios = r.coberturaObrigatoria !== null && r.coberturaObrigatoria !== undefined;
        const reconhecidos = usaObrigatorios ? r.obrigatoriosAtendidos.length + r.obrigatoriosFaltando.length : r.desejaveisAtendidos.length + r.desejaveisFaltando.length;
        const bruta = r.coberturaObrigatoria ?? r.coberturaDesejavel;
        // Com menos de 2 competências reconhecidas não dá para dizer se combina.
        const nota = bruta === null || bruta === undefined || reconhecidos < 2 ? null : Math.round((bruta * reconhecidos) / (reconhecidos + desconhecidos));
        if (melhor === null || (nota ?? -1) > (melhor.nota ?? -1)) melhor = { nota, cvId: cv.id, cvNome: cv.nome, faltando: r.obrigatoriosFaltando };
      }
      return { ...v, texto, nota: melhor?.nota ?? null, cvId: melhor?.cvId, cvNome: melhor?.cvNome, faltando: melhor?.faltando || [], comparada: links.has(v.link) };
    })
    .sort((a, b) => (b.nota ?? -1) - (a.nota ?? -1) || (b.publicada || "").localeCompare(a.publicada || ""));
}
