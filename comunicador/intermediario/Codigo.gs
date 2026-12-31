/**
 * Intermediário do Comunicador (Google Apps Script, grátis).
 * O ntfy.sh recusa avisos enviados de dentro de sites; este script recebe o pedido do app
 * e repassa ao ntfy pelo servidor do Google, como o robô das vagas faz.
 *
 * Proteções: só aceita canais no formato do app, mensagem curta e no máximo 30 pedidos
 * por canal a cada 10 minutos. Não guarda nada.
 */
const NTFY = "https://ntfy.sh";
const CANAL = /^[A-Za-z0-9_-]{8,70}$/;
const LIMITE = 30;

function doPost(e) {
  let d;
  try { d = JSON.parse(e.postData.contents); } catch (erro) { return resposta({ ok: false, erro: "formato" }); }
  const canal = String(d.topic || "");
  if (!CANAL.test(canal)) return resposta({ ok: false, erro: "canal" });
  const cache = CacheService.getScriptCache();
  const chave = "n:" + canal;
  const usados = Number(cache.get(chave) || 0);
  if (usados >= LIMITE) return resposta({ ok: false, erro: "limite" });
  cache.put(chave, String(usados + 1), 600);

  const corpo = {
    topic: canal,
    message: String(d.message || "").slice(0, 300),
    title: String(d.title || "").slice(0, 80),
    priority: Math.min(5, Math.max(1, Number(d.priority) || 3)),
    tags: (Array.isArray(d.tags) ? d.tags : []).slice(0, 3).map(String),
  };
  // Botões "Estou indo": só para o canal de volta do mesmo canal.
  if (Array.isArray(d.actions)) {
    corpo.actions = d.actions.slice(0, 3)
      .filter((a) => a && a.action === "http" && String(a.url) === NTFY + "/" + canal + "-volta")
      .map((a) => ({ action: "http", label: String(a.label).slice(0, 30), url: String(a.url), method: "POST", body: String(a.body || "").slice(0, 100), clear: true }));
  }
  const r = UrlFetchApp.fetch(NTFY + "/", { method: "post", contentType: "application/json", payload: JSON.stringify(corpo), muteHttpExceptions: true });
  return resposta({ ok: r.getResponseCode() === 200, codigo: r.getResponseCode() });
}

function doGet() {
  return resposta({ ok: true, servico: "intermediario do comunicador" });
}

function resposta(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
