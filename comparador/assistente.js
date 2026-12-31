// Candidatura passo a passo e ajuste do currículo com IA, abertos como uma folha por cima da vaga.
// As dependências que ficam em app.js (gerar PDF, abrir ferramentas, textos prontos) chegam por "deps".
import { el, avisar, copiar, ajustes, salvarRegistro, hoje, temIA, reservaIA } from "./base.js";
import { detectarATS, contaDaPlataforma } from "./ats.js";
import { restaurarContatos, competenciasNovas, comoSeCandidatar, textoDeEnvio, agruparFaltando, tirarCompetencias, linhaDeExperiencia, inserirNaSecao, adicionarCompetencia } from "./candidatura.js";
import { separarSecoes } from "./textos.js";
import { normalizar } from "./motor.js";
import { ajustarCurriculoComIA, TEMPO_LIMITE_MS } from "./ia.js";

/** Folha de tela cheia no celular e janela no computador. Fecha com Esc, com "Fechar" ou tocando fora. */
function abrirFolha(titulo, aoFechar = () => {}) {
  const fundo = el("div", "folha-fundo");
  const folha = el("div", "folha");
  folha.setAttribute("role", "dialog");
  folha.setAttribute("aria-modal", "true");
  folha.setAttribute("aria-label", titulo);
  const topo = el("div", "folha-topo");
  const fechar = el("button", "link", "Fechar");
  topo.append(el("h2", null, titulo), fechar);
  const corpo = el("div", "folha-corpo");
  folha.append(topo, corpo);
  fundo.append(folha);
  document.body.append(fundo);
  document.body.classList.add("com-folha");
  const sair = () => { fundo.remove(); document.body.classList.remove("com-folha"); aoFechar(); };
  fechar.addEventListener("click", sair);
  fundo.addEventListener("click", (e) => { if (e.target === fundo) sair(); });
  fundo.addEventListener("keydown", (e) => { if (e.key === "Escape") sair(); });
  setTimeout(() => fechar.focus(), 0);
  return { corpo, sair };
}

const link = (texto, url, classe = "botao-secundario pequeno") => {
  const a = el("a", classe, texto);
  a.href = url;
  a.target = "_blank";
  a.rel = "noopener";
  return a;
};

function buscasDaVaga(reg) {
  const termo = `${reg.titulo}${reg.empresa ? ` ${reg.empresa}` : ""}`;
  const q = encodeURIComponent(termo);
  return [
    ["Google", `https://www.google.com/search?q=${encodeURIComponent(`vaga "${reg.titulo}" ${reg.empresa || ""}`.trim())}&ibp=htl;jobs`],
    ["LinkedIn", `https://www.linkedin.com/jobs/search/?keywords=${q}`],
    ["Gupy", `https://portal.gupy.io/job-search/term=${q}`],
    ["Indeed", `https://br.indeed.com/jobs?q=${q}`],
  ];
}

/**
 * Candidatura em etapas: currículo, vaga, conta na plataforma, formulário, mensagem e concluir.
 * Cada etapa pode ser marcada como feita; o progresso fica guardado na vaga.
 */
export function abrirCandidatura(reg, deps) {
  const { corpo, sair } = abrirFolha(`Candidatar-se: ${reg.titulo}`, deps.aoFechar);
  reg.passos = reg.passos || {};
  const marcar = (id, feito = true) => { reg.passos[id] = feito ? hoje() : null; salvarRegistro(reg); };
  const canais = comoSeCandidatar(reg.vaga);
  if (!reg.link && canais.links.length) { reg.link = canais.links[0]; salvarRegistro(reg); deps.aoMudarLink?.(reg); }
  const assunto = canais.assunto || `Currículo: ${reg.titulo}${deps.nome ? ` | ${deps.nome}` : ""}`;
  const mensagemCurta = textoDeEnvio({ titulo: reg.titulo, nome: deps.nome });
  if (reg.cartaNoEmail === undefined && deps.pedeCarta?.(reg)) reg.cartaNoEmail = true;
  // Texto que vai no e-mail: a mensagem curta ou, se a pessoa escolher, a carta de apresentação inteira.
  const corpoEmail = () => (reg.cartaNoEmail && deps.carta ? deps.carta(reg) : mensagemCurta);
  const mensagemEnvio = mensagemCurta;

  const desenhar = () => {
    corpo.replaceChildren();
    const sistema = detectarATS(reg.link || "", reg.vaga);
    const conta = sistema ? contaDaPlataforma(sistema.nome) : null;
    const etapas = [];

    // 1. Currículo
    etapas.push(["curriculo", "Currículo para esta vaga", (caixa) => {
      const ia = reg.cvIA && reg.usarCvIA && reg.cvIA.base === deps.cv;
      caixa.append(el("p", null, ia
        ? "Vai a versão ajustada com IA para esta vaga."
        : `Aderência de ${deps.nota(reg)}% aos requisitos. As competências que a vaga pede e você tem vão em destaque.`));
      const b = el("div", "acoes-painel");
      const compartilha = deps.podeEnviarArquivo();
      const baixar = el("button", `${compartilha ? "botao-secundario" : "botao-principal"} pequeno`, reg.passos.curriculo ? "Baixar de novo" : "Baixar o PDF");
      baixar.addEventListener("click", async () => {
        baixar.disabled = true; baixar.textContent = "Gerando...";
        try { await deps.baixarPdf(reg); marcar("curriculo"); desenhar(); } catch { avisar("Não consegui gerar o PDF"); baixar.disabled = false; }
      });
      if (compartilha) {
        const enviar = el("button", "botao-principal pequeno", "Enviar o PDF");
        enviar.addEventListener("click", async () => {
          enviar.disabled = true; enviar.textContent = "Gerando...";
          try { const r = await deps.enviarPdf(reg, { titulo: assunto, texto: mensagemEnvio }); if (r !== "cancelado") { marcar("curriculo"); desenhar(); } else { enviar.disabled = false; enviar.textContent = "Enviar o PDF"; } }
          catch { avisar("Não consegui gerar o PDF"); enviar.disabled = false; }
        });
        b.append(enviar);
      }
      // WhatsApp: o arquivo vai pelo compartilhar do celular, só o PDF (com texto junto, o WhatsApp às vezes larga o arquivo).
      // A mensagem fica copiada para colar como legenda. No computador, abre o WhatsApp Web e baixa o PDF para anexar.
      const zap = el("button", "botao-secundario pequeno", "Enviar no WhatsApp");
      zap.addEventListener("click", async () => {
        zap.disabled = true; zap.textContent = "Gerando...";
        try { await navigator.clipboard?.writeText(mensagemEnvio); } catch { /* sem acesso à área de transferência */ }
        try {
          if (compartilha) {
            const r = await deps.enviarPdf(reg, { titulo: assunto, texto: "" });
            if (r === "enviado") { avisar("Na conversa, cole a mensagem (já copiada) como legenda do PDF."); marcar("curriculo"); desenhar(); return; }
            if (r === "cancelado") avisar("Na lista, toque no ícone do WhatsApp. A opção Copiar não leva o arquivo.");
          } else {
            await deps.baixarPdf(reg);
            marcar("curriculo");
            window.open("https://web.whatsapp.com/", "_blank", "noopener");
            avisar("O PDF foi baixado e a mensagem copiada. No WhatsApp Web, abra a conversa, toque no clipe e anexe o PDF.");
          }
        } catch { avisar("Não consegui gerar o PDF"); }
        zap.disabled = false; zap.textContent = "Enviar no WhatsApp";
      });
      b.append(zap);
      const ajustar = el("button", "botao-secundario pequeno", ia ? "Ver o ajuste da IA" : "Ajustar com IA");
      ajustar.addEventListener("click", () => { sair(); abrirAjusteIA(reg, deps); });
      const modelo = el("button", "link", "Mudar modelo, cor ou idioma");
      modelo.addEventListener("click", () => { sair(); deps.abrirFerramenta("pdf"); });
      b.append(baixar);
      if (deps.baixarDocx) {
        const word = el("button", "botao-secundario pequeno", "Baixar em Word");
        word.addEventListener("click", () => { try { deps.baixarDocx(reg); marcar("curriculo"); desenhar(); } catch { avisar("Não consegui gerar o arquivo do Word"); } });
        b.append(word);
      }
      b.append(ajustar, modelo);
      caixa.append(b);
      if (compartilha) caixa.append(el("p", "dica", "Ao enviar, escolha o app na lista (WhatsApp, Gmail, Drive). A opção Copiar da lista não leva o arquivo."));
    }]);

    // 2. Enviar: pelo e-mail ou WhatsApp que a vaga pede, ou pelo site da vaga
    const temDireto = canais.emails.length || canais.whatsapps.length;
    etapas.push(["vaga", temDireto ? "Enviar a candidatura" : "Abrir a vaga", (caixa) => {
      if (canais.emails.length && deps.carta) {
        const opcao = el("label", "opcao-carta");
        const marcarCarta = el("input");
        marcarCarta.type = "checkbox";
        marcarCarta.checked = Boolean(reg.cartaNoEmail);
        marcarCarta.addEventListener("change", () => { reg.cartaNoEmail = marcarCarta.checked; salvarRegistro(reg); desenhar(); });
        opcao.append(marcarCarta, document.createTextNode(deps.pedeCarta?.(reg) ? " Mandar a carta de apresentação no corpo do e-mail (a vaga pede carta)" : " Mandar a carta de apresentação no corpo do e-mail"));
        caixa.append(opcao);
        if (reg.cartaNoEmail) {
          const ver = el("button", "link", "Ver ou editar a carta");
          ver.addEventListener("click", () => { sair(); deps.abrirFerramenta("carta"); });
          caixa.append(ver);
        }
      }
      for (const email of canais.emails) {
        const bloco = el("div", "canal");
        bloco.append(el("p", null, `A vaga pede o currículo por e-mail: ${email}`));
        const acoes = el("div", "acoes-painel");
        const enviar = el("button", "botao-principal pequeno", "Enviar currículo por e-mail");
        enviar.addEventListener("click", async () => {
          enviar.disabled = true; enviar.textContent = "Gerando o PDF...";
          try { await navigator.clipboard?.writeText(email); } catch { /* sem acesso à área de transferência */ }
          try {
            const r = await deps.enviarPdf(reg, { titulo: assunto, texto: corpoEmail() });
            if (r === "enviado") { avisar(`Escolha o Gmail e cole ${email} no campo Para (o endereço já foi copiado).`); marcar("vaga"); if (reg.cartaNoEmail) deps.marcarCarta?.(reg); }
            if (r === "baixado") { location.href = `mailto:${email}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(corpoEmail())}`; avisar("O e-mail abriu já escrito. Anexe o PDF que acabou de ser baixado."); marcar("vaga"); if (reg.cartaNoEmail) deps.marcarCarta?.(reg); }
          } catch { avisar("Não consegui gerar o PDF"); }
          enviar.disabled = false; enviar.textContent = "Enviar currículo por e-mail";
          desenhar();
        });
        const escrito = link("Abrir e-mail já escrito", `mailto:${email}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(corpoEmail())}`);
        acoes.append(enviar, escrito);
        bloco.append(acoes, el("p", "dica", `Assunto: ${assunto}${canais.assunto ? " (o que a vaga pediu)" : ""}.`));
        caixa.append(bloco);
      }
      for (const w of canais.whatsapps.slice(0, 2)) {
        const bloco = el("div", "canal");
        bloco.append(el("p", null, `${w.certeza ? "WhatsApp da vaga" : "Telefone da vaga"}: ${w.exibir}`));
        const acoes = el("div", "acoes-painel");
        const msg = link("Mandar mensagem no WhatsApp", `https://wa.me/${w.numero}?text=${encodeURIComponent(mensagemEnvio.replace("envio meu currículo em anexo", "posso enviar meu currículo por aqui"))}`, "botao-principal pequeno");
        msg.addEventListener("click", () => marcar("vaga"));
        acoes.append(msg);
        if (deps.podeEnviarArquivo()) {
          const pdf = el("button", "botao-secundario pequeno", "Enviar o PDF no WhatsApp");
          pdf.addEventListener("click", async () => {
            try { await navigator.clipboard?.writeText(mensagemEnvio); } catch { /* sem acesso à área de transferência */ }
            const r = await deps.enviarPdf(reg, { titulo: assunto, texto: "" });
            if (r === "enviado") { avisar("Escolha a conversa da vaga e cole a mensagem (já copiada) como legenda."); marcar("vaga"); desenhar(); }
          });
          acoes.append(pdf);
        }
        bloco.append(acoes);
        caixa.append(bloco);
      }
      if (reg.link) {
        caixa.append(el("p", null, sistema
          ? `A candidatura é feita no site da ${sistema.nome}: lá você envia o currículo ou preenche o perfil. Nenhum app de fora consegue enviar por você.`
          : temDireto ? "Também tem o link da vaga:" : "A vaga abre no site onde ela foi publicada. Anexe o PDF lá."));
        const a = link(sistema ? `Abrir a vaga na ${sistema.nome}` : "Abrir a vaga", reg.link, temDireto ? "botao-secundario pequeno" : "botao-principal pequeno");
        a.addEventListener("click", () => { marcar("vaga"); setTimeout(desenhar, 300); });
        caixa.append(a);
      } else if (!temDireto) {
        caixa.append(el("p", null, "Esta vaga não tem link, e-mail nem WhatsApp no texto. Cole o link, ou procure a vaga pelo título nos sites abaixo."));
      }
      const campo = el("label", "campo", reg.link ? "Link da vaga" : "Cole o link da vaga");
      const entrada = el("input");
      entrada.type = "url";
      entrada.placeholder = "https://...";
      entrada.value = reg.link || "";
      entrada.addEventListener("change", () => { reg.link = entrada.value.trim(); salvarRegistro(reg); deps.aoMudarLink?.(reg); desenhar(); });
      campo.append(entrada);
      caixa.append(campo);
      if (!reg.link && !temDireto) {
        const buscas = el("div", "acoes-painel");
        for (const [nome, url] of buscasDaVaga(reg)) buscas.append(link(`Procurar no ${nome}`, url));
        caixa.append(buscas);
      }
    }]);

    // 3. Conta na plataforma (não precisa quando a vaga pede só e-mail ou WhatsApp)
    if (conta || reg.link || !temDireto) etapas.push(["conta", conta ? (conta.entrar ? `Entrar ou criar conta na ${sistema.nome}` : `Inscrição na ${sistema.nome} (sem conta)`) : "Entrar ou criar conta no site", (caixa) => {
      if (conta) {
        caixa.append(el("p", null, conta.passo));
        const b = el("div", "acoes-painel");
        if (conta.entrar) b.append(link(`Entrar na ${sistema.nome}`, conta.entrar, "botao-principal pequeno"));
        if (conta.criar && conta.criar !== conta.entrar) b.append(link("Criar conta", conta.criar));
        if (!conta.entrar && reg.link) b.append(link("Abrir a vaga para se candidatar", reg.link, "botao-principal pequeno"));
        if (b.children.length) caixa.append(b);
        // Nas plataformas com perfil, o recrutador filtra pelo que está preenchido lá, não só pelo PDF.
        if (conta.entrar && deps.textoPerfil) {
          const texto = deps.textoPerfil(reg);
          const lista = el("ul", "passos-chave");
          for (const item of [
            "Cargo ou título do perfil com o nome da vaga (ou o mais parecido que você já exerceu).",
            "Experiências e formação preenchidas com as mesmas palavras do currículo.",
            "Competências e resumo: cole o texto abaixo, que já usa as palavras da vaga.",
            ...(conta.checklist || []),
          ]) lista.append(el("li", null, item));
          caixa.append(el("p", "dica", `Antes de enviar, confira o seu perfil na ${sistema.nome}:`), lista);
          if (texto) {
            const copiarPerfil = el("button", "botao-secundario pequeno", "Copiar texto para o perfil");
            copiarPerfil.addEventListener("click", () => copiar(texto, "Texto copiado. Cole no resumo e nas competências do perfil."));
            caixa.append(copiarPerfil);
          }
        }
        if (sistema.dicas?.length) caixa.append(el("p", "dica", sistema.dicas[0]));
      } else {
        caixa.append(el("p", null, reg.link
          ? "Se o site pedir, entre ou crie a sua conta com o mesmo e-mail do currículo. Muitas empresas usam um sistema próprio, com cadastro rápido na página da vaga."
          : "Quando você colar o link, o app reconhece a plataforma (Gupy, LinkedIn, Indeed, InfoJobs, Catho, Vagas.com e outras) e mostra onde entrar ou criar a conta."));
      }
      caixa.append(el("p", "dica", "O login e a senha são seus: o app só abre a página e não guarda nem digita senha."));
    }]);

    // 4. Formulário
    etapas.push(["formulario", "Preencher o formulário", (caixa) => {
      caixa.append(el("p", null, "Respostas prontas para as perguntas mais comuns. Toque para copiar e cole no formulário."));
      const lista = el("div", "respostas-rapidas");
      for (const r of deps.respostas(reg)) {
        const b = el("button", "resposta-rapida");
        b.append(el("strong", null, r.pergunta), el("span", null, r.texto.length > 110 ? `${r.texto.slice(0, 107)}...` : r.texto));
        b.addEventListener("click", () => {
          copiar(r.texto, /\[[^\]]+\]/.test(r.texto) ? "Copiada. Complete o que está entre colchetes." : "Resposta copiada");
          marcar("formulario");
        });
        lista.append(b);
      }
      const todas = el("button", "link", "Ver e editar todas as respostas");
      todas.addEventListener("click", () => { sair(); deps.abrirFerramenta("formulario"); });
      caixa.append(lista, todas);
    }]);

    // 5. Mensagem
    etapas.push(["mensagem", "Mensagem ou carta de apresentação", (caixa) => {
      caixa.append(el("p", null, deps.pedeCarta?.(reg)
        ? "Esta vaga pede carta de apresentação. A carta já vem montada com o que você tem e a vaga pede."
        : "Opcional, mas aumenta a chance de ser visto: mande a mensagem pelo LinkedIn ou a carta junto com o currículo."));
      const b = el("div", "acoes-painel");
      const c = el("button", "botao-secundario pequeno", "Copiar mensagem");
      c.addEventListener("click", () => { copiar(deps.mensagem(reg), "Mensagem copiada"); marcar("mensagem"); desenhar(); });
      b.append(c);
      if (deps.carta) {
        const cc = el("button", "botao-secundario pequeno", "Copiar carta");
        cc.addEventListener("click", () => { copiar(deps.carta(reg), "Carta copiada"); deps.marcarCarta?.(reg); marcar("mensagem"); desenhar(); });
        b.append(cc);
        if (deps.podeEnviarArquivo()) {
          const ec = el("button", "botao-secundario pequeno", "Enviar a carta");
          ec.addEventListener("click", async () => { const r = await deps.enviarCarta(reg); if (r !== "cancelado") { marcar("mensagem"); desenhar(); } });
          b.append(ec);
        } else {
          const wc = el("button", "botao-secundario pequeno", "Baixar a carta em Word");
          wc.addEventListener("click", () => { deps.baixarCarta(reg); marcar("mensagem"); desenhar(); });
          b.append(wc);
        }
      }
      const editar = el("button", "link", "Editar a mensagem");
      editar.addEventListener("click", () => { sair(); deps.abrirFerramenta("mensagem"); });
      b.append(editar);
      if (deps.carta) {
        const editarC = el("button", "link", "Editar a carta");
        editarC.addEventListener("click", () => { sair(); deps.abrirFerramenta("carta"); });
        b.append(editarC);
      }
      caixa.append(b);
    }]);

    // 6. Concluir
    etapas.push(["enviada", "Marcar como enviada", (caixa) => {
      const ja = reg.status && reg.status !== "salva";
      caixa.append(el("p", null, ja
        ? "Candidatura registrada. O app lembra de cobrar retorno em 7 dias."
        : "Depois de enviar no site, marque aqui: o app guarda a data e lembra de cobrar retorno em 7 dias."));
      if (!ja) {
        const b = el("button", "botao-principal", "Já enviei a candidatura");
        b.addEventListener("click", () => { deps.marcarCandidatei(reg); marcar("enviada"); avisar("Candidatura registrada"); desenhar(); });
        caixa.append(b);
      }
    }]);

    const feitos = etapas.filter(([id]) => reg.passos[id] || (id === "enviada" && reg.status && reg.status !== "salva")).length;
    const progresso = el("div", "progresso-candidatura");
    const barra = el("div", "barra");
    const cheia = el("span");
    cheia.style.width = `${(100 * feitos) / etapas.length}%`;
    barra.append(cheia);
    progresso.append(el("span", null, `${feitos} de ${etapas.length} etapas`), barra);
    corpo.append(progresso);

    const ol = el("ol", "etapas");
    etapas.forEach(([id, titulo, montar]) => {
      const feito = Boolean(reg.passos[id]) || (id === "enviada" && reg.status && reg.status !== "salva");
      const li = el("li", `etapa ${feito ? "feita" : ""}`);
      const cab = el("div", "etapa-topo");
      const check = el("button", "etapa-check");
      check.setAttribute("aria-pressed", String(feito));
      check.setAttribute("aria-label", feito ? `${titulo}: feito. Toque para desmarcar` : `Marcar ${titulo} como feito`);
      check.textContent = feito ? "✓" : "";
      check.addEventListener("click", () => { if (id === "enviada" && !feito) deps.marcarCandidatei(reg); marcar(id, !feito); desenhar(); });
      cab.append(check, el("h3", null, titulo));
      const caixa = el("div", "etapa-corpo");
      montar(caixa);
      li.append(cab, caixa);
      ol.append(li);
    });
    corpo.append(ol);
  };
  desenhar();
}

/** Ajuste do currículo com IA para a vaga: mostra o que mudou e a nova aderência antes de usar no PDF. */
export function abrirAjusteIA(reg, deps) {
  const { corpo, sair } = abrirFolha("Ajustar o currículo com IA", deps.aoFechar);
  const cv = deps.cv;
  let erroAnterior = "";
  reg.confirmadas = reg.confirmadas || {};
  const confirmadasDaVaga = () => Object.entries(reg.confirmadas).filter(([, c]) => c.tem).map(([nome, c]) => ({ nome, termo: (c.termo || nome).trim() || nome, onde: c.onde || "", fez: c.fez || "", resultado: c.resultado || "" }));
  const secaoDeExperiencia = (texto) => {
    const t = separarSecoes(texto).secoes.map((x) => x.titulo).find((x) => /^(experiencia|historico|atuacao|projetos)/.test(normalizar(x)));
    return t || "Experiência profissional";
  };

  /** Lista do que a vaga pede e o currículo não mostra, por tipo, para a pessoa marcar o que tem. */
  const desenharFaltando = () => {
    const faltando = [...reg.resultado.obrigatoriosFaltando, ...reg.resultado.desejaveisFaltando];
    if (!faltando.length) { corpo.append(el("p", "dica", "Seu currículo já mostra tudo o que o app reconheceu na vaga.")); return; }
    const bloco = el("div", "adicionar-habilidades");
    bloco.append(el("h3", "subtitulo", "Adicionar habilidades"), el("p", "dica", "A vaga pede e não achei no seu currículo. Marque o que você tem: só entra o que você marcar. Se quiser, conte onde fez e o resultado, que a IA usa na experiência."));
    for (const { area, itens } of agruparFaltando(faltando, deps.comparador)) {
      const topo = el("div", "grupo-topo");
      topo.append(el("h4", null, `${area} (${itens.length})`));
      const todas = el("button", "link", "Marcar todas");
      todas.addEventListener("click", () => { for (const n of itens) reg.confirmadas[n] = { ...(reg.confirmadas[n] || {}), tem: true }; salvarRegistro(reg); desenhar(); });
      topo.append(todas);
      bloco.append(topo);
      for (const nome of itens) {
        const c = reg.confirmadas[nome] || {};
        const item = el("div", `item-habilidade ${c.tem ? "marcado" : ""}`);
        const rotulo = el("label", "linha-check");
        const caixa = el("input");
        caixa.type = "checkbox";
        caixa.checked = Boolean(c.tem);
        caixa.addEventListener("change", () => { reg.confirmadas[nome] = { ...(reg.confirmadas[nome] || {}), tem: caixa.checked }; salvarRegistro(reg); desenhar(); });
        rotulo.append(caixa, el("span", null, nome), reg.resultado.obrigatoriosFaltando.includes(nome) ? el("span", "selo obr", "obrigatória") : el("span", "selo des", "diferencial"));
        item.append(rotulo);
        if (c.tem) {
          const detalhes = el("details", "contar-mais");
          detalhes.open = Boolean(c.fez || c.onde || c.resultado);
          detalhes.append(el("summary", null, "Contar onde usou e o resultado (opcional)"));
          const campo = (rot, chave, exemplo) => {
            const l = el("label", "campo", rot);
            const i = el("input");
            i.value = c[chave] || ""; i.placeholder = exemplo;
            i.addEventListener("change", () => { reg.confirmadas[nome] = { ...(reg.confirmadas[nome] || {}), [chave]: i.value.trim() }; salvarRegistro(reg); });
            l.append(i);
            detalhes.append(l);
          };
          // Sugestão do app (do catálogo): só entra se a pessoa confirmar tocando em "Usar esta frase".
          const exemplo = deps.comparador.porNome.get(nome)?.exemplo;
          if (exemplo && !c.fez) {
            const sugestao = el("div", "sugestao-frase");
            sugestao.append(el("p", null, `Sugestão para o currículo: "${exemplo}"`));
            const usar = el("button", "botao-secundario pequeno", "Usar esta frase");
            usar.addEventListener("click", () => { reg.confirmadas[nome] = { ...(reg.confirmadas[nome] || {}), fez: exemplo.replace(/\.$/, "") }; salvarRegistro(reg); desenhar(); });
            sugestao.append(usar, el("span", "dica", " Só use se for verdade; dá para editar depois."));
            detalhes.open = true;
            detalhes.append(sugestao);
          }
          campo("Palavra que vai no currículo", "termo", nome.includes(" e ") ? nome.split(" e ")[0] : nome);
          campo("Onde (empresa, projeto, curso)", "onde", "Ex.: projeto da faculdade");
          campo("O que você fez", "fez", deps.comparador.porNome.get(nome)?.exemplo ? `Ex.: ${deps.comparador.porNome.get(nome).exemplo.replace(/\.$/, "")}` : "Ex.: desenvolvi o cadastro de clientes");
          campo("Qual foi o resultado (com número, se tiver)", "resultado", "Ex.: reduziu o tempo do relatório de 3 dias para 2 horas");
          item.append(detalhes);
        }
        bloco.append(item);
      }
    }
    corpo.append(bloco);
  };

  /** A IA colocou competências que não estavam no currículo: a pessoa decide quais ficam. */
  const pedirPermissao = (pendente) => {
    corpo.append(el("p", null, "A IA terminou o ajuste e colocou estas competências, que não estavam no seu currículo. Você tem?"));
    const escolhas = new Map(pendente.novas.map((n) => [n, false]));
    const lista = el("div", "adicionar-habilidades");
    for (const nome of pendente.novas) {
      const rotulo = el("label", "linha-check item-habilidade");
      const caixa = el("input");
      caixa.type = "checkbox";
      caixa.addEventListener("change", () => escolhas.set(nome, caixa.checked));
      rotulo.append(caixa, el("span", null, `Tenho ${nome}`));
      lista.append(rotulo);
    }
    corpo.append(lista, el("p", "dica", "O que você não marcar sai do currículo ajustado. Depois dá para revisar o texto inteiro."));
    const acoes = el("div", "acoes-painel");
    const confirmar = el("button", "botao-principal", "Confirmar e ver o currículo");
    confirmar.addEventListener("click", () => {
      const tirar = [...escolhas].filter(([, tem]) => !tem).map(([n]) => n);
      for (const [n, tem] of escolhas) if (tem) reg.confirmadas[n] = { ...(reg.confirmadas[n] || {}), tem: true };
      const { novas, ...ajuste } = pendente;
      reg.cvIA = { ...ajuste, texto: tirarCompetencias(ajuste.texto, tirar, deps.comparador), mudancas: [...(ajuste.mudancas || []), ...(tirar.length ? [`Tirei ${tirar.join(", ")}, que você disse não ter.`] : [])] };
      reg.usarCvIA = true;
      delete reg.cvIAPendente;
      salvarRegistro(reg);
      desenhar();
    });
    const descartar = el("button", "link", "Descartar este ajuste");
    descartar.addEventListener("click", () => { delete reg.cvIAPendente; salvarRegistro(reg); desenhar(); });
    acoes.append(confirmar, descartar);
    corpo.append(acoes);
  };
  const desenhar = () => {
    corpo.replaceChildren();
    const pronto = reg.cvIA && reg.cvIA.base === cv ? reg.cvIA : null;
    const pendente = reg.cvIAPendente && reg.cvIAPendente.base === cv ? reg.cvIAPendente : null;
    if (pendente) { pedirPermissao(pendente); return; }
    if (!pronto) {
      corpo.append(el("p", null, "A IA reescreve o seu currículo para esta vaga: destaca o que a vaga pede e você já tem, usa as palavras da vaga e deixa os itens mais diretos."));
      desenharFaltando();
      if (erroAnterior) corpo.append(el("p", "aviso", erroAnterior));
      const acoes = el("div", "acoes-painel");
      if (!temIA()) {
        corpo.append(el("p", "dica", "Sem IA, o app coloca no currículo o que você marcou acima. Com a IA ligada em Ajustes (chave grátis, leva uns 2 minutos e não pede cartão), ela também reescreve os itens com as palavras da vaga."));
        const semIA = el("button", "botao-principal", "Colocar no currículo");
        semIA.addEventListener("click", () => {
          const lista = confirmadasDaVaga();
          if (!lista.length) { avisar("Marque o que você tem na lista acima"); return; }
          let texto = cv;
          for (const c of lista) {
            const linha = linhaDeExperiencia({ termo: c.termo, oQueFez: c.fez, onde: c.onde, resultado: c.resultado });
            if (linha) texto = inserirNaSecao(texto, secaoDeExperiencia(texto), linha);
            texto = adicionarCompetencia(texto, c.termo);
          }
          sair();
          deps.atualizarCv(reg, texto, `${lista.map((c) => c.termo).join(", ")} ${lista.length > 1 ? "entraram" : "entrou"} no seu currículo.`);
        });
        const ir = el("button", "link", "Ligar a IA em Ajustes");
        ir.addEventListener("click", () => { sair(); deps.irParaAjustes(); });
        acoes.append(semIA, ir);
        corpo.append(acoes);
        return;
      }
      corpo.append(el("p", "dica", "A IA não acrescenta nada além do seu currículo e do que você marcou. Se ela colocar outra competência, o app pergunta se você tem antes de usar."));
      const ir = el("button", "botao-principal", erroAnterior ? "Tentar de novo" : "Ajustar agora");
      ir.addEventListener("click", async () => {
        const a = ajustes();
        const controle = new AbortController();
        const inicio = Date.now();
        const progresso = el("div", "ajustando");
        const contador = el("p", null, "Ajustando... 0 s");
        contador.setAttribute("role", "status");
        const barra = el("progress");
        barra.max = TEMPO_LIMITE_MS / 1000; barra.value = 0;
        barra.setAttribute("aria-label", "Tempo do ajuste");
        const cancelar = el("button", "botao-secundario pequeno", "Cancelar");
        cancelar.addEventListener("click", () => controle.abort());
        progresso.append(contador, barra, el("p", "dica", `Costuma levar de 10 a 40 segundos. Se passar de ${TEMPO_LIMITE_MS / 1000}, o app para sozinho e você pode tentar de novo.`), cancelar);
        ir.replaceWith(progresso);
        const relogio = setInterval(() => {
          const seg = Math.round((Date.now() - inicio) / 1000);
          contador.textContent = `Ajustando... ${seg} s`;
          barra.value = Math.min(seg, barra.max);
        }, 1000);
        try {
          const confirmadas = confirmadasDaVaga();
          const r = await ajustarCurriculoComIA({
            provedor: a.provedor, reserva: reservaIA(a), chave: a.chave, modelo: a.modelo, curriculo: cv, vaga: reg.vaga, sinal: controle.signal,
            atendidos: [...reg.resultado.obrigatoriosAtendidos, ...reg.resultado.desejaveisAtendidos],
            faltando: [...reg.resultado.obrigatoriosFaltando, ...reg.resultado.desejaveisFaltando],
            confirmadas,
          });
          const texto = restaurarContatos(cv, r.texto);
          const jaConfirmadas = new Set(confirmadas.map((c) => c.nome));
          const novas = competenciasNovas(cv, texto, deps.comparador).filter((n) => !jaConfirmadas.has(n));
          const ajuste = { base: cv, texto, resumo: r.resumo, mudancas: r.mudancas, quando: hoje() };
          // Em vez de recusar, pergunta: pode ser algo que a pessoa sabe e não tinha escrito.
          if (novas.length) reg.cvIAPendente = { ...ajuste, novas };
          else { reg.cvIA = ajuste; reg.usarCvIA = true; }
          salvarRegistro(reg);
          erroAnterior = "";
        } catch (erro) {
          erroAnterior = erro.name === "Cancelado" ? "" : erro instanceof TypeError ? "Sem conexão com a IA. Confira a internet e tente de novo." : erro.message;
          if (erro.name === "Cancelado") avisar("Ajuste cancelado");
        } finally {
          clearInterval(relogio);
          desenhar();
        }
      });
      const voltar = el("button", "link", "Voltar para a candidatura");
      voltar.addEventListener("click", () => { sair(); abrirCandidatura(reg, deps); });
      acoes.append(ir, voltar);
      corpo.append(acoes);
      return;
    }
    const antes = deps.nota(reg);
    const depois = deps.notaCom(reg, pronto.texto);
    const placar = el("div", "antes-depois");
    for (const [rot, n] of [["Antes", antes], ["Depois do ajuste", depois]]) {
      const b = el("div", "numero");
      b.append(el("strong", null, `${n}%`), el("span", null, rot));
      placar.append(b);
    }
    corpo.append(placar, el("p", "dica", "Aderência aos requisitos obrigatórios. Sobe quando a IA passa a usar as palavras da vaga para o que você já tem."));
    if (pronto.mudancas.length) {
      corpo.append(el("h3", "subtitulo", "O que a IA mudou"));
      const ul = el("ul", "checklist");
      for (const m of pronto.mudancas) ul.append(el("li", "ok", m));
      corpo.append(ul);
    }
    if (pronto.resumo) corpo.append(el("h3", "subtitulo", "Resumo para esta vaga"), el("p", "texto-sugestao", pronto.resumo));
    const campo = el("label", "campo", "Currículo ajustado (revise e edite se quiser)");
    const area = el("textarea");
    area.rows = 14;
    area.value = pronto.texto;
    area.addEventListener("change", () => { reg.cvIA.texto = area.value; salvarRegistro(reg); });
    campo.append(area);
    corpo.append(campo);
    const usar = el("label", "lembrar");
    const caixa = el("input");
    caixa.type = "checkbox";
    caixa.checked = reg.usarCvIA !== false;
    caixa.addEventListener("change", () => { reg.usarCvIA = caixa.checked; salvarRegistro(reg); });
    usar.append(caixa, " Usar esta versão no PDF desta vaga");
    const b = el("div", "acoes-painel");
    const baixar = el("button", "botao-principal pequeno", "Baixar o PDF ajustado");
    baixar.addEventListener("click", async () => { reg.usarCvIA = true; caixa.checked = true; salvarRegistro(reg); await deps.baixarPdf(reg); });
    const seguir = el("button", "botao-secundario pequeno", "Continuar a candidatura");
    seguir.addEventListener("click", () => { sair(); abrirCandidatura(reg, deps); });
    const refazer = el("button", "link", "Ajustar de novo");
    refazer.addEventListener("click", () => { reg.cvIA = null; salvarRegistro(reg); desenhar(); });
    b.append(baixar, seguir, refazer);
    corpo.append(usar, b);
  };
  desenhar();
}
