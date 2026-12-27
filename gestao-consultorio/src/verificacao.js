// Verificação "não sou um robô": caracteres desenhados em uma imagem com ruído.
//
// Aparece ao criar a conta da clínica, ao entrar com convite e no login depois de
// duas senhas erradas. Como o sistema não tem servidor, a conferência acontece no
// próprio navegador: serve para barrar envios automáticos simples na demonstração.
// Em produção, o mesmo lugar recebe um serviço como reCAPTCHA, hCaptcha ou Turnstile,
// com a resposta conferida no servidor.

// Sem caracteres que se confundem (0/O, 1/I/L, 5/S, 2/Z)
export const ALFABETO_VERIFICACAO = "346789ABCDEFGHJKMNPQRTUVWXY";
export const TENTATIVAS_ANTES_DA_VERIFICACAO = 2;

export function gerarDesafio(tamanho = 5, aleatorio = Math.random) {
  let texto = "";
  for (let i = 0; i < tamanho; i++) texto += ALFABETO_VERIFICACAO[Math.floor(aleatorio() * ALFABETO_VERIFICACAO.length)];
  return texto;
}

export function conferirResposta(desafio, resposta) {
  const r = String(resposta || "").toUpperCase().replace(/\s/g, "");
  return Boolean(desafio) && r === desafio;
}

export function precisaVerificacaoNoLogin(falhas) {
  return falhas >= TENTATIVAS_ANTES_DA_VERIFICACAO;
}

// Desenha o desafio em um <canvas>: letras inclinadas, cores e linhas de ruído.
export function desenharDesafio(canvas, texto, aleatorio = Math.random) {
  const ctx = canvas.getContext("2d");
  const { width: w, height: h } = canvas;
  ctx.clearRect(0, 0, w, h);
  const fundo = ctx.createLinearGradient(0, 0, w, h);
  fundo.addColorStop(0, "#e8eef6");
  fundo.addColorStop(1, "#f6f1e7");
  ctx.fillStyle = fundo;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = `rgba(44, 74, 110, ${0.08 + aleatorio() * 0.15})`;
    ctx.fillRect(aleatorio() * w, aleatorio() * h, 2, 2);
  }
  const cores = ["#2c4a6e", "#7a3b2e", "#2f6f3e", "#5b3f86", "#1f3550"];
  const passo = w / (texto.length + 1);
  [...texto].forEach((c, i) => {
    ctx.save();
    ctx.translate(passo * (i + 0.8), h / 2 + (aleatorio() - 0.5) * 10);
    ctx.rotate((aleatorio() - 0.5) * 0.7);
    ctx.font = `700 ${24 + Math.floor(aleatorio() * 6)}px "Segoe UI", Arial, sans-serif`;
    ctx.fillStyle = cores[i % cores.length];
    ctx.textBaseline = "middle";
    ctx.fillText(c, 0, 0);
    ctx.restore();
  });
  for (let i = 0; i < 4; i++) {
    ctx.strokeStyle = `rgba(44, 74, 110, ${0.25 + aleatorio() * 0.25})`;
    ctx.lineWidth = 1 + aleatorio();
    ctx.beginPath();
    ctx.moveTo(0, aleatorio() * h);
    ctx.bezierCurveTo(w * 0.3, aleatorio() * h, w * 0.7, aleatorio() * h, w, aleatorio() * h);
    ctx.stroke();
  }
}
