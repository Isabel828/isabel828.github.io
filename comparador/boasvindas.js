// Primeiro acesso: quatro telas curtas (nome, área e nível, onde trabalhar, currículo) que deixam o app
// personalizado sem conta e sem servidor. Tudo fica guardado só neste aparelho, como o resto do app.
import { el, avisar, ajustes, salvarAjustes } from "./base.js";
import { AREAS, NIVEIS_PERFIL, CONTRATOS_PERFIL, buscaDoPerfil } from "./candidatura.js";

export const MODALIDADES = [["remoto", "Remoto", "de casa, para empresas de qualquer lugar"], ["presencial", "Presencial ou híbrido", "indo ao local de trabalho"], ["os-dois", "Remoto ou presencial", "as duas formas servem"]];
export const ONDE_PRESENCIAL = [["cidade", "Em uma cidade", "a sua ou outra, se quer se mudar"], ["estado", "No estado todo", "qualquer cidade do estado"], ["brasil", "Em qualquer lugar do Brasil", "topa se mudar para onde tiver vaga"]];

function grupoDeEscolha(rotulo, opcoes, atual, aoEscolher) {
  const grupo = el("div", "escolhas");
  grupo.setAttribute("role", "radiogroup");
  grupo.setAttribute("aria-label", rotulo);
  for (const [valor, nome, detalhe] of opcoes) {
    const b = el("button", `escolha ${atual === valor ? "ativa" : ""}`);
    b.setAttribute("role", "radio");
    b.setAttribute("aria-checked", String(atual === valor));
    b.append(el("strong", null, nome));
    if (detalhe) b.append(el("span", null, detalhe));
    b.addEventListener("click", () => aoEscolher(valor));
    grupo.append(b);
  }
  return grupo;
}

/**
 * deps: ufs (sigla → nome), lerArquivo(file) → texto, salvarCurriculo(texto, nome), aoTerminar(perfil).
 * Sempre dá para pular: o app funciona sem perfil.
 */
export function abrirBoasVindas(deps) {
  const perfil = { nome: "", area: "", areaOutra: "", nivel: "", modalidade: "", ondePresencial: "cidade", contrato: "", uf: "MA", cidade: "", ...(ajustes().perfil || {}) };
  let passo = 0;
  let curriculoPronto = false;
  const fundo = el("div", "boas-vindas");
  fundo.setAttribute("role", "dialog");
  fundo.setAttribute("aria-modal", "true");
  fundo.setAttribute("aria-label", "Boas-vindas");
  const caixa = el("div", "bv-caixa");
  fundo.append(caixa);
  document.body.append(fundo);
  document.body.classList.add("com-folha");

  const terminar = (salvar) => {
    if (salvar) {
      salvarAjustes({ perfil: { ...perfil, quando: new Date().toISOString() }, busca: { ...(ajustes().busca || {}), ...buscaDoPerfil(perfil) } });
    } else if (!ajustes().perfil) salvarAjustes({ perfil: { pulou: true } });
    fundo.remove();
    document.body.classList.remove("com-folha");
    deps.aoTerminar(perfil);
  };

  const desenhar = () => {
    caixa.replaceChildren();
    const topo = el("div", "bv-topo");
    const pontos = el("div", "bv-pontos");
    pontos.setAttribute("role", "img");
    pontos.setAttribute("aria-label", `Passo ${passo + 1} de 4`);
    for (let i = 0; i < 4; i += 1) pontos.append(el("span", i <= passo ? "feito" : ""));
    const pular = el("button", "link", "Pular");
    pular.addEventListener("click", () => terminar(passo > 0));
    topo.append(pontos, pular);
    caixa.append(topo);
    const corpo = el("div", "bv-corpo");
    const rodape = el("div", "bv-rodape");
    const voltar = el("button", "link", "Voltar");
    voltar.hidden = passo === 0;
    voltar.addEventListener("click", () => { passo -= 1; desenhar(); });
    const seguir = el("button", "botao-principal", passo === 3 ? "Começar" : "Continuar");
    rodape.append(voltar, seguir);

    if (passo === 0) {
      corpo.append(el("h1", null, "Vamos deixar o app com a sua cara"), el("p", null, "Quatro perguntas rápidas. Com elas, o app já abre com as vagas, a busca e as respostas certas para você."));
      const campo = el("label", "campo", "Como você se chama?");
      const nome = el("input");
      nome.autocomplete = "given-name";
      nome.value = perfil.nome;
      nome.placeholder = "Seu nome";
      nome.addEventListener("input", () => { perfil.nome = nome.value.trim(); });
      campo.append(nome);
      corpo.append(campo, el("p", "dica", "Sem cadastro e sem senha: o que você responder fica só neste aparelho."));
      setTimeout(() => nome.focus(), 0);
      seguir.addEventListener("click", () => { passo = 1; desenhar(); });
    }

    if (passo === 1) {
      corpo.append(el("h1", null, perfil.nome ? `${perfil.nome}, em que área você procura vaga?` : "Em que área você procura vaga?"));
      corpo.append(grupoDeEscolha("Área", [...Object.keys(AREAS).map((a) => [a, a]), ["Outra", "Outra área"]], perfil.area, (v) => { perfil.area = v; desenhar(); }));
      if (perfil.area === "Outra") {
        const campo = el("label", "campo", "Qual?");
        const outra = el("input");
        outra.value = perfil.areaOutra;
        outra.placeholder = "Ex.: recepcionista, motorista, cuidador de idosos";
        outra.addEventListener("input", () => { perfil.areaOutra = outra.value; });
        campo.append(outra);
        corpo.append(campo);
      }
      corpo.append(el("h2", "bv-sub", "E o seu momento?"));
      corpo.append(grupoDeEscolha("Nível", NIVEIS_PERFIL.map((n) => [n, n]), perfil.nivel, (v) => { perfil.nivel = v; desenhar(); }));
      seguir.addEventListener("click", () => { passo = 2; desenhar(); });
    }

    if (passo === 2) {
      corpo.append(el("h1", null, "Onde você quer trabalhar?"));
      corpo.append(grupoDeEscolha("Onde trabalhar", MODALIDADES, perfil.modalidade, (v) => { perfil.modalidade = v; desenhar(); }));
      if (perfil.modalidade !== "remoto") {
        corpo.append(el("h2", "bv-sub", "Onde, no presencial?"));
        corpo.append(grupoDeEscolha("Onde no presencial", ONDE_PRESENCIAL, perfil.ondePresencial, (v) => { perfil.ondePresencial = v; desenhar(); }));
        if (perfil.ondePresencial !== "brasil") {
          const linha = el("div", "linha-datas");
          const cUf = el("label", "campo", "Estado");
          const uf = el("select");
          for (const [sigla, nome] of Object.entries(deps.ufs)) uf.append(new Option(nome, sigla));
          uf.value = perfil.uf || "MA";
          uf.addEventListener("change", () => { perfil.uf = uf.value; });
          cUf.append(uf);
          linha.append(cUf);
          if (perfil.ondePresencial === "cidade") {
            const cCidade = el("label", "campo", "Cidade onde quer trabalhar");
            const cidade = el("input");
            cidade.autocomplete = "address-level2";
            cidade.value = perfil.cidade;
            cidade.placeholder = "Ex.: São Luís";
            cidade.addEventListener("input", () => { perfil.cidade = cidade.value.trim(); });
            cCidade.append(cidade);
            linha.append(cCidade);
          }
          corpo.append(linha);
        }
      }
      corpo.append(el("h2", "bv-sub", "E o tipo de contrato?"));
      corpo.append(grupoDeEscolha("Tipo de contrato", CONTRATOS_PERFIL.map((c) => [c, c === "Qualquer" ? "Qualquer um" : c]), perfil.contrato || "Qualquer", (v) => { perfil.contrato = v; desenhar(); }));
      corpo.append(el("p", null, "Dá para mudar tudo isso depois, em Ajustes."));
      seguir.addEventListener("click", () => { passo = 3; desenhar(); });
    }

    if (passo === 3) {
      corpo.append(el("h1", null, "Agora, o seu currículo"), el("p", null, "Envie o PDF (ou uma foto do currículo) ou cole o texto. É com ele que o app compara as vagas e monta o currículo ajustado para cada uma."));
      const estado = el("p", "dica", curriculoPronto ? "Currículo salvo." : "");
      const rotulo = el("label", "botao-secundario bv-arquivo", "Enviar o PDF do currículo");
      const arquivo = el("input");
      arquivo.type = "file";
      arquivo.accept = ".pdf,.txt,.png,.jpg,.jpeg,.webp,application/pdf,text/plain,image/*";
      arquivo.className = "so-leitor";
      rotulo.append(arquivo);
      arquivo.addEventListener("change", async () => {
        const f = arquivo.files[0];
        if (!f) return;
        estado.textContent = `Lendo ${f.name}...`;
        try {
          const texto = await deps.lerArquivo(f, (_v, frase) => { estado.textContent = frase; });
          if (texto.trim().length < 50) { estado.textContent = "Não consegui ler texto nesse arquivo. Tente uma foto mais nítida ou cole o texto abaixo."; return; }
          deps.salvarCurriculo(texto, perfil.area === "Outra" ? perfil.areaOutra : perfil.area || f.name.replace(/\.(pdf|txt|png|jpe?g|webp)$/i, ""));
          curriculoPronto = true;
          area.value = texto;
          estado.textContent = `${f.name} lido e salvo.`;
        } catch {
          estado.textContent = "Não consegui ler esse arquivo. Cole o texto do currículo abaixo.";
        }
      });
      const campo = el("label", "campo", "Ou cole o texto");
      const area = el("textarea");
      area.rows = 6;
      area.placeholder = "Cole aqui o texto do seu currículo";
      area.addEventListener("change", () => {
        if (area.value.trim().length < 50) return;
        deps.salvarCurriculo(area.value, perfil.area === "Outra" ? perfil.areaOutra : perfil.area || "Meu currículo");
        curriculoPronto = true;
        estado.textContent = "Currículo salvo.";
      });
      campo.append(area);
      corpo.append(rotulo, estado, campo, el("p", "dica", "Não tem um pronto agora? Toque em Começar e envie depois, na tela Comparar."));
      seguir.addEventListener("click", () => {
        if (!curriculoPronto && area.value.trim().length >= 50) deps.salvarCurriculo(area.value, perfil.area || "Meu currículo");
        terminar(true);
        avisar(perfil.nome ? `Tudo pronto, ${perfil.nome}!` : "Tudo pronto!");
      });
    }
    caixa.append(corpo, rodape);
  };
  fundo.addEventListener("keydown", (e) => { if (e.key === "Escape") terminar(passo > 0); });
  desenhar();
}
