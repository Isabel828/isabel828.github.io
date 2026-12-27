// Cadastro de uma clínica nova e convites para a equipe.
//
// Quem cria a conta da clínica vira a primeira gestora. A secretária não se cadastra
// sozinha: a gestora gera um código de convite, de uso único e válido por 7 dias, e a
// secretária usa o código para criar a própria senha.

import { PROCEDIMENTOS_PADRAO, somarDias } from "./logica.js?v=202612270811";
import { criarUsuario, normalizarEmail, validarUsuario } from "./usuarios.js?v=202612270811";

export const DIAS_VALIDADE_CONVITE = 7;
// Sem 0/O, 1/I/L: o código é lido em voz alta ou digitado do celular
const ALFABETO = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

export function iniciais(nome) {
  const palavras = String(nome || "").replace(/[^\p{L}\s]/gu, " ").split(/\s+/)
    .filter((p) => p.length > 2 || /^\p{Lu}/u.test(p)).filter((p) => !["da", "de", "do", "das", "dos", "e"].includes(p.toLowerCase()));
  return (palavras.slice(0, 2).map((p) => p[0]).join("") || "C").toUpperCase();
}

export function validarClinica(nomeClinica, gestora, emailsExistentes, perfis) {
  const erros = [];
  if (String(nomeClinica || "").trim().length < 3) erros.push("Informe o nome da clínica.");
  erros.push(...validarUsuario({ ...gestora, perfil: "GESTOR" }, [], perfis));
  if (emailsExistentes.includes(normalizarEmail(gestora.email))) erros.push("Este e-mail já está cadastrado em outra clínica.");
  if (gestora.senha !== gestora.confirmacao) erros.push("As duas senhas não são iguais.");
  return erros;
}

// Clínica vazia: só a lista de procedimentos de partida, que a gestora pode editar.
export async function criarClinicaVazia(nomeClinica, gestora, hoje) {
  const dados = {
    clinica: nomeClinica.trim(),
    criadaEm: hoje,
    procedimentos: PROCEDIMENTOS_PADRAO.map((p) => ({ ...p, materiais: [] })),
    pacientes: [], orcamentos: [], atendimentos: [], pagamentos: [], contatos: {},
    produtos: [], lotes: [], movimentos: [], pesquisas: [],
    usuarios: [], convites: [], historico: [],
  };
  dados.usuarios.push(await criarUsuario({ ...gestora, perfil: "GESTOR" }, dados.usuarios));
  return dados;
}

export function gerarCodigo(tamanho = 8) {
  const bytes = new Uint8Array(tamanho);
  crypto.getRandomValues(bytes);
  const c = [...bytes].map((b) => ALFABETO[b % ALFABETO.length]).join("");
  return `${c.slice(0, 4)}-${c.slice(4)}`;
}

export function normalizarCodigo(codigo) {
  const c = String(codigo || "").toUpperCase().replace(/[^0-9A-Z]/g, "");
  return c.length === 8 ? `${c.slice(0, 4)}-${c.slice(4)}` : c;
}

export function criarConvite(dados, perfil, usuarioId, hoje) {
  dados.convites = dados.convites || [];
  let codigo = gerarCodigo();
  while (dados.convites.some((c) => c.codigo === codigo)) codigo = gerarCodigo();
  const convite = { codigo, perfil, criadoPor: usuarioId, criadoEm: hoje, expiraEm: somarDias(hoje, DIAS_VALIDADE_CONVITE), usadoPor: null, usadoEm: null, cancelado: false };
  dados.convites.push(convite);
  return convite;
}

export function situacaoConvite(convite, hoje) {
  if (convite.cancelado) return "CANCELADO";
  if (convite.usadoPor) return "USADO";
  if (convite.expiraEm < hoje) return "EXPIRADO";
  return "VALIDO";
}

export const SITUACAO_CONVITE = { VALIDO: "Aguardando uso", USADO: "Usado", EXPIRADO: "Expirado", CANCELADO: "Cancelado" };

// Procura o convite válido; devolve o motivo quando não pode ser usado.
export function conferirConvite(dados, codigo, hoje) {
  const c = (dados.convites || []).find((x) => x.codigo === normalizarCodigo(codigo));
  if (!c) return { erro: "Código de convite não encontrado." };
  const s = situacaoConvite(c, hoje);
  if (s === "USADO") return { erro: "Este convite já foi usado." };
  if (s === "EXPIRADO") return { erro: "Este convite expirou. Peça um novo à gestora." };
  if (s === "CANCELADO") return { erro: "Este convite foi cancelado." };
  return { convite: c };
}

export async function aceitarConvite(dados, codigo, pessoa, hoje, emailsExistentes, perfis) {
  const { convite, erro } = conferirConvite(dados, codigo, hoje);
  if (erro) return { erros: [erro] };
  const erros = validarUsuario({ ...pessoa, perfil: convite.perfil }, dados.usuarios, perfis);
  if (emailsExistentes.includes(normalizarEmail(pessoa.email))) erros.push("Este e-mail já está cadastrado.");
  if (pessoa.senha !== pessoa.confirmacao) erros.push("As duas senhas não são iguais.");
  if (erros.length) return { erros };
  const usuario = await criarUsuario({ ...pessoa, perfil: convite.perfil }, dados.usuarios);
  dados.usuarios.push(usuario);
  convite.usadoPor = usuario.id;
  convite.usadoEm = hoje;
  return { usuario, erros: [] };
}
