// Simulado de entrevista: o app lê a pergunta em voz alta, conta 2 minutos, ouve a resposta e dá a nota.
import { el, salvarRegistro } from "./base.js";
import { avaliarResposta } from "./extras.js";

// ---------- simulado de entrevista ----------
function falar(texto) {
  return new Promise((resolver) => {
    if (!("speechSynthesis" in window)) { resolver(); return; }
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(texto);
    u.lang = "pt-BR"; u.rate = 1;
    const voz = speechSynthesis.getVoices().find((v) => v.lang?.startsWith("pt"));
    if (voz) u.voice = voz;
    u.onend = resolver; u.onerror = resolver;
    // Alguns aparelhos não avisam quando a fala termina: segue mesmo assim depois de um tempo.
    setTimeout(resolver, Math.min(15000, 2500 + texto.length * 70));
    speechSynthesis.speak(u);
  });
}
export function abrirSimulado(reg, perguntas, aoTerminar = () => {}) {
  const fundo = el("div", "simulado");
  fundo.setAttribute("role", "dialog");
  fundo.setAttribute("aria-modal", "true");
  fundo.setAttribute("aria-label", "Simulado de entrevista");
  const caixa = el("div", "simulado-caixa");
  fundo.append(caixa);
  document.body.append(fundo);
  const Reconhecer = window.SpeechRecognition || window.webkitSpeechRecognition;
  const notas = [];
  let i = 0;
  let rec = null;
  let relogio = null;
  const fechar = () => { clearInterval(relogio); try { rec?.stop(); } catch { /* ignore */ } if ("speechSynthesis" in window) speechSynthesis.cancel(); fundo.remove(); };
  const final = () => {
    clearInterval(relogio);
    caixa.replaceChildren(el("h2", null, "Simulado concluído"));
    const media = notas.length ? Math.round(notas.reduce((a, b) => a + b.nota, 0) / notas.length) : 0;
    caixa.append(el("p", "nota-treino", `Nota média: ${media} de 100 em ${notas.length} ${notas.length === 1 ? "resposta" : "respostas"}`));
    const ul = el("ul", "checklist");
    for (const n of notas) ul.append(el("li", n.nota >= 80 ? "ok" : "falta", `${n.nota} · ${n.pergunta}`));
    caixa.append(ul, el("p", "dica", "As respostas ficaram salvas na vaga. Abra cada pergunta para ver o que melhorar."));
    const ok = el("button", "botao-principal", "Fechar");
    ok.addEventListener("click", () => { fechar(); aoTerminar(); });
    caixa.append(ok);
    ok.focus();
  };
  const proxima = async () => {
    clearInterval(relogio);
    if (i >= perguntas.length) { final(); return; }
    const q = perguntas[i];
    caixa.replaceChildren();
    const topo = el("div", "cartao-topo");
    topo.append(el("span", "selo-ats fraco", `Pergunta ${i + 1} de ${perguntas.length}`));
    const sair = el("button", "link", "Sair");
    sair.addEventListener("click", fechar);
    topo.append(sair);
    const tempo = el("div", "cronometro", "2:00");
    tempo.setAttribute("aria-live", "off");
    const area = el("textarea");
    area.rows = 6;
    area.setAttribute("aria-label", `Sua resposta: ${q.pergunta}`);
    area.placeholder = Reconhecer ? "Fale depois que a pergunta terminar. O que você falar aparece aqui." : "Escreva sua resposta. Neste navegador não dá para responder falando.";
    area.value = reg.respostas?.[q.pergunta] || "";
    const estado = el("p", "dica", "Ouvindo a pergunta...");
    const terminar = el("button", "botao-principal", "Terminei");
    const pular = el("button", "link", "Pular");
    const acoesS = el("div", "acoes-painel");
    acoesS.append(terminar, pular);
    caixa.append(topo, el("h2", "pergunta-simulado", q.pergunta), tempo, estado, area, acoesS);
    terminar.focus();
    const encerrar = (avaliar) => {
      try { rec?.stop(); } catch { /* ignore */ }
      rec = null;
      clearInterval(relogio);
      if (avaliar && area.value.trim()) {
        reg.respostas = { ...(reg.respostas || {}), [q.pergunta]: area.value.trim() };
        salvarRegistro(reg);
        const r = avaliarResposta(area.value);
        notas.push({ pergunta: q.pergunta, nota: r.nota });
        caixa.replaceChildren(el("h2", null, `Nota ${r.nota} de 100`));
        const ul = el("ul", "checklist");
        for (const it of r.itens) ul.append(el("li", it.ok ? "ok" : "falta", it.texto));
        const seguir = el("button", "botao-principal", i + 1 < perguntas.length ? "Próxima pergunta" : "Ver resultado");
        seguir.addEventListener("click", () => { i += 1; proxima(); });
        caixa.append(ul, seguir);
        seguir.focus();
      } else { i += 1; proxima(); }
    };
    terminar.addEventListener("click", () => encerrar(true));
    pular.addEventListener("click", () => encerrar(false));
    await falar(q.pergunta);
    if (!caixa.contains(area)) return;
    let resta = 120;
    estado.textContent = Reconhecer ? "Pode falar. Toque em Terminei quando acabar." : "Pode responder. Toque em Terminei quando acabar.";
    relogio = setInterval(() => {
      resta -= 1;
      tempo.textContent = `${Math.floor(resta / 60)}:${String(resta % 60).padStart(2, "0")}`;
      tempo.classList.toggle("acabando", resta <= 20);
      if (resta <= 0) encerrar(true);
    }, 1000);
    if (Reconhecer) {
      rec = new Reconhecer();
      rec.lang = "pt-BR"; rec.continuous = true; rec.interimResults = false;
      const antes = area.value.trim();
      let falado = "";
      rec.onresult = (ev) => { for (let k = ev.resultIndex; k < ev.results.length; k += 1) if (ev.results[k].isFinal) falado += `${ev.results[k][0].transcript} `; area.value = `${antes ? `${antes} ` : ""}${falado}`.trim(); };
      rec.onerror = (ev) => { if (ev.error === "not-allowed") estado.textContent = "O microfone está bloqueado. Libere nas configurações do navegador ou escreva a resposta."; };
      rec.onend = () => { if (rec) { try { rec.start(); } catch { /* ignore */ } } };
      try { rec.start(); } catch { /* ignore */ }
    }
  };
  fundo.addEventListener("keydown", (e) => { if (e.key === "Escape") fechar(); });
  caixa.replaceChildren(el("h2", null, "Simulado de entrevista"), el("p", null, `${perguntas.length} perguntas. O app lê cada pergunta em voz alta e você tem 2 minutos para responder${Reconhecer ? " falando" : ""}. No fim, sai a nota de cada resposta.`));
  const comecar = el("button", "botao-principal", "Começar");
  comecar.addEventListener("click", proxima);
  const cancelar = el("button", "link", "Agora não");
  cancelar.addEventListener("click", fechar);
  caixa.append(comecar, cancelar);
  comecar.focus();
}
