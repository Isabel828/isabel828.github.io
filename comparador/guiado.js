// Currículo montado por partes: para quem não tem um currículo pronto, o app pergunta campo a campo
// e monta o texto com os títulos que os sistemas de recrutamento reconhecem. Os campos ficam salvos no aparelho.
import { $, el, avisar, guardar } from "./base.js";
import { montarCurriculoDeCampos } from "./candidatura.js";

const CHAVE = "vxc.camposCv";
const VAZIO = { nome: "", cidade: "", telefone: "", email: "", link: "", objetivo: "", experiencias: [{}], formacoes: [{}], cursos: "", competencias: "", idiomas: "" };

function campo(rotulo, valor, aoMudar, { area = false, exemplo = "", tipo = "text", auto = "" } = {}) {
  const c = el("label", "campo", rotulo);
  const i = el(area ? "textarea" : "input");
  if (area) i.rows = 3; else i.type = tipo;
  if (auto) i.autocomplete = auto;
  i.value = valor || "";
  i.placeholder = exemplo;
  i.addEventListener("input", () => aoMudar(i.value));
  c.append(i);
  return c;
}

/** deps.aoMontar(texto, nome): coloca o texto montado como um currículo salvo. */
export function iniciarMontagem(deps) {
  const caixa = $("montar-campos");
  if (!caixa) return;
  const dados = { ...VAZIO, ...guardar.ler(CHAVE, {}) };
  if (!dados.experiencias?.length) dados.experiencias = [{}];
  if (!dados.formacoes?.length) dados.formacoes = [{}];
  const salvar = () => guardar.gravar(CHAVE, dados);
  const mudar = (chave) => (v) => { dados[chave] = v; salvar(); };

  const desenhar = () => {
    caixa.replaceChildren();
    const linha = (...filhos) => { const d = el("div", "linha-datas"); d.append(...filhos); return d; };
    caixa.append(
      el("h3", "subtitulo", "Seus dados"),
      campo("Nome completo", dados.nome, mudar("nome"), { exemplo: "Ex.: Joana Lima", auto: "name" }),
      linha(campo("Cidade e estado", dados.cidade, mudar("cidade"), { exemplo: "Ex.: São Luís-MA", auto: "address-level2" }),
        campo("Telefone (WhatsApp)", dados.telefone, mudar("telefone"), { exemplo: "Ex.: (98) 98888-1111", tipo: "tel", auto: "tel" })),
      linha(campo("E-mail", dados.email, mudar("email"), { exemplo: "Ex.: joana@email.com", tipo: "email", auto: "email" }),
        campo("LinkedIn ou portfólio (opcional)", dados.link, mudar("link"), { exemplo: "Ex.: linkedin.com/in/joana" })),
      el("h3", "subtitulo", "Objetivo"),
      campo("Em 2 ou 3 linhas: o que você busca e o que sabe fazer", dados.objetivo, mudar("objetivo"), { area: true, exemplo: "Ex.: Atendente com experiência em caixa e vendas, em busca de vaga no comércio." }),
      el("h3", "subtitulo", "Experiência"),
      el("p", "dica", "Vale emprego, estágio, trabalho informal, voluntário ou projeto. Se nunca trabalhou, pule e capriche em cursos e competências."),
    );
    dados.experiencias.forEach((e, i) => {
      const bloco = el("div", "bloco-campos");
      const muda = (k) => (v) => { e[k] = v; salvar(); };
      bloco.append(
        linha(campo("Cargo ou função", e.cargo, muda("cargo"), { exemplo: "Ex.: Vendedora" }), campo("Empresa ou lugar", e.empresa, muda("empresa"), { exemplo: "Ex.: Loja Centro" })),
        linha(campo("Início (mês/ano)", e.inicio, muda("inicio"), { exemplo: "Ex.: 03/2024" }), campo("Fim (vazio se ainda trabalha)", e.fim, muda("fim"), { exemplo: "Ex.: 12/2025" })),
        campo("O que você fazia (uma coisa por linha)", e.atividades, muda("atividades"), { area: true, exemplo: "Ex.: Atendi clientes no caixa\nOrganizei o estoque" }),
      );
      if (dados.experiencias.length > 1) {
        const tirar = el("button", "link", "Tirar esta experiência");
        tirar.addEventListener("click", () => { dados.experiencias.splice(i, 1); salvar(); desenhar(); });
        bloco.append(tirar);
      }
      caixa.append(bloco);
    });
    const maisExp = el("button", "botao-secundario pequeno", "+ Outra experiência");
    maisExp.addEventListener("click", () => { dados.experiencias.push({}); salvar(); desenhar(); });
    caixa.append(maisExp, el("h3", "subtitulo", "Formação"));
    dados.formacoes.forEach((f, i) => {
      const bloco = el("div", "bloco-campos");
      const muda = (k) => (v) => { f[k] = v; salvar(); };
      bloco.append(
        campo("Curso ou escolaridade", f.curso, muda("curso"), { exemplo: "Ex.: Ensino médio completo, Técnico em Administração" }),
        linha(campo("Escola ou instituição", f.instituicao, muda("instituicao"), { exemplo: "Ex.: IEMA" }), campo("Conclusão (ou previsão)", f.conclusao, muda("conclusao"), { exemplo: "Ex.: 2025" })),
      );
      if (dados.formacoes.length > 1) {
        const tirar = el("button", "link", "Tirar esta formação");
        tirar.addEventListener("click", () => { dados.formacoes.splice(i, 1); salvar(); desenhar(); });
        bloco.append(tirar);
      }
      caixa.append(bloco);
    });
    const maisForm = el("button", "botao-secundario pequeno", "+ Outra formação");
    maisForm.addEventListener("click", () => { dados.formacoes.push({}); salvar(); desenhar(); });
    caixa.append(
      maisForm,
      el("h3", "subtitulo", "Cursos, competências e idiomas"),
      campo("Cursos e certificados (um por linha)", dados.cursos, mudar("cursos"), { area: true, exemplo: "Ex.: Excel básico (SENAC, 20h)" }),
      campo("Competências (separe por vírgula)", dados.competencias, mudar("competencias"), { exemplo: "Ex.: atendimento ao cliente, Excel, caixa, vendas" }),
      campo("Idiomas (um por linha)", dados.idiomas, mudar("idiomas"), { area: true, exemplo: "Ex.: Inglês básico" }),
    );
    const acoes = el("div", "acoes-painel");
    const montar = el("button", "botao-principal pequeno", "Montar o currículo");
    montar.addEventListener("click", () => {
      if (!dados.nome.trim()) { avisar("Escreva o seu nome"); caixa.querySelector("input")?.focus(); return; }
      const texto = montarCurriculoDeCampos(dados);
      deps.aoMontar(texto, `Currículo de ${dados.nome.trim().split(/\s+/)[0]}`);
    });
    const limpar = el("button", "link", "Limpar os campos");
    limpar.addEventListener("click", () => { Object.assign(dados, structuredClone(VAZIO)); salvar(); desenhar(); });
    acoes.append(montar, limpar);
    caixa.append(acoes, el("p", "dica", "O texto vai para o campo do currículo acima, como uma versão nova. Depois dá para editar à vontade."));
  };
  desenhar();
}
