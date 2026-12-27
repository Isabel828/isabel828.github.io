// Usuários, senhas e histórico de ações.
//
// O sistema roda só no navegador, então este login organiza quem acessa o quê, mas não
// substitui a autenticação de um servidor: quem tem acesso ao computador pode ler o
// armazenamento local. Mesmo assim, as senhas nunca são guardadas em texto: ficam como
// hash PBKDF2-SHA256 com sal aleatório por usuário.

export const ITERACOES = 100000;
export const TENTATIVAS_ANTES_DO_BLOQUEIO = 5;
export const SEGUNDOS_DE_BLOQUEIO = 60;

function paraHex(buffer) {
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function gerarSal() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return paraHex(bytes);
}

export async function hashSenha(senha, sal, iteracoes = ITERACOES) {
  const chave = await crypto.subtle.importKey("raw", new TextEncoder().encode(senha), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(sal), iterations: iteracoes }, chave, 256);
  return paraHex(bits);
}

// Comparação que não para no primeiro caractere diferente.
function iguais(a, b) {
  if (a.length !== b.length) return false;
  let diferenca = 0;
  for (let i = 0; i < a.length; i++) diferenca |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diferenca === 0;
}

export function normalizarEmail(email) {
  return String(email || "").trim().toLowerCase();
}

export function problemaNaSenha(senha) {
  if (String(senha || "").length < 8) return "A senha precisa ter pelo menos 8 caracteres.";
  if (!/[a-zA-Z]/.test(senha) || !/\d/.test(senha)) return "Use letras e números na senha.";
  return "";
}

// Valida o cadastro. "senha" só é obrigatória para usuário novo.
export function validarUsuario(u, usuarios, perfis) {
  const erros = [];
  if (!u.nome || u.nome.trim().split(/\s+/).length < 2) erros.push("Informe nome e sobrenome.");
  const email = normalizarEmail(u.email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) erros.push("Informe um e-mail válido.");
  else if (usuarios.some((x) => x.id !== u.id && normalizarEmail(x.email) === email)) erros.push("Já existe um usuário com este e-mail.");
  if (!perfis[u.perfil]) erros.push("Escolha o perfil de acesso.");
  if (!u.id || u.senha) { const p = problemaNaSenha(u.senha); if (p) erros.push(p); }
  return erros;
}

export async function criarUsuario(dados, usuarios) {
  const sal = gerarSal();
  return {
    id: usuarios.reduce((m, x) => Math.max(m, x.id), 0) + 1,
    nome: dados.nome.trim(),
    email: normalizarEmail(dados.email),
    perfil: dados.perfil,
    ativo: true,
    sal,
    senhaHash: await hashSenha(dados.senha, sal),
    ultimoAcesso: null,
  };
}

export async function trocarSenha(usuario, senha) {
  usuario.sal = gerarSal();
  usuario.senhaHash = await hashSenha(senha, usuario.sal);
}

// Devolve o usuário quando e-mail e senha conferem; usuário desativado não entra.
export async function autenticar(usuarios, email, senha) {
  const u = usuarios.find((x) => normalizarEmail(x.email) === normalizarEmail(email));
  if (!u || !u.ativo) return null;
  return iguais(await hashSenha(senha, u.sal), u.senhaHash) ? u : null;
}

// Segundos que faltam para liberar o login depois de várias senhas erradas.
export function segundosBloqueado(falhas, ultimaFalha, agora) {
  if (falhas < TENTATIVAS_ANTES_DO_BLOQUEIO) return 0;
  return Math.max(0, Math.ceil(SEGUNDOS_DE_BLOQUEIO - (agora - ultimaFalha) / 1000));
}

// A clínica nunca pode ficar sem uma gestora ativa, e ninguém desativa o próprio acesso.
export function podeDesativar(usuario, usuarios, usuarioLogadoId) {
  if (usuario.id === usuarioLogadoId) return "Você não pode desativar o seu próprio acesso.";
  const gestorasAtivas = usuarios.filter((x) => x.ativo && x.perfil === "GESTOR");
  if (usuario.perfil === "GESTOR" && usuario.ativo && gestorasAtivas.length === 1) return "A clínica precisa de pelo menos uma gestora ativa.";
  return "";
}

// Histórico: quem fez o quê e quando. Guarda as últimas 500 ações.
export function registrarAcao(dados, usuarioId, acao, quando) {
  dados.historico = dados.historico || [];
  dados.historico.push({ id: (dados.historico.at(-1)?.id || 0) + 1, quando, usuarioId, acao });
  if (dados.historico.length > 500) dados.historico.splice(0, dados.historico.length - 500);
}

// Acessos da demonstração. As senhas são públicas de propósito (aparecem na tela de login)
// e ficam guardadas só como hash, como as de qualquer outro usuário.
export const ACESSOS_DEMONSTRACAO = [
  { perfil: "GESTOR", nome: "Ana Paula Rocha", email: "gestora@clinicamodelo.com", senha: "gestora2026" },
  { perfil: "SECRETARIA", nome: "Juliana Mendes", email: "secretaria@clinicamodelo.com", senha: "secretaria2026" },
];

export const USUARIOS_DEMONSTRACAO = [
  { id: 1, nome: "Ana Paula Rocha", email: "gestora@clinicamodelo.com", perfil: "GESTOR", ativo: true, sal: "df3a3b8a543815f139a6c9c921d2691a", senhaHash: "d1c4ab1d2d6ee5103669a9d2da022041f97d4bcd7846850b28ce189a6b5a9f7c", ultimoAcesso: null },
  { id: 2, nome: "Juliana Mendes", email: "secretaria@clinicamodelo.com", perfil: "SECRETARIA", ativo: true, sal: "0291a0108fca2773c722dc983cf52ca0", senhaHash: "aaca112da52971b4f268359255e15f43a49ef03d5ad6315839863f289e669a9f", ultimoAcesso: null },
];
