"""Busca vagas do dia e salva em comparador/vagas-do-dia.json para o app Vaga x Currículo.

Fontes:
- Adzuna (vagas do Brasil): precisa de ADZUNA_APP_ID e ADZUNA_APP_KEY nos segredos do repositório.
  Sem elas, essa fonte é pulada. A Adzuna passou a pedir cartão para uso contínuo.
- Remotive (vagas remotas de tecnologia, sem chave): a Remotive pede poucas chamadas por dia
  e um link de volta para a vaga original, que o app mostra em cada vaga.
- Google Notícias (RSS público, sem chave): notícias recentes de editais de concursos,
  seletivos, mestrado, especialização e bolsas. O app mostra a notícia com o link para ler.
- Jooble (JOOBLE_API_KEY, opcional): a chave gratuita tem poucas chamadas no total, então o robô
  usa só "chamadas_por_dia" (2 por padrão), trocando o termo a cada dia.
- IA (GEMINI_API_KEY e/ou GROQ_API_KEY, opcionais): lê só o texto público das vagas novas e
  devolve requisitos, escolaridade, tipo, modalidade e um resumo em português (traduz as vagas
  em inglês). Se o Gemini falhar, tenta o Groq. Vagas já lidas aproveitam a leitura anterior.
  O currículo nunca passa por aqui: a comparação com ele é feita no celular.

Só a biblioteca padrão do Python, para rodar no GitHub Actions sem instalar nada.
"""

from __future__ import annotations

import html
import json
import os
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from email.utils import parsedate_to_datetime
from datetime import datetime, timezone
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
CONFIG = RAIZ / "comparador" / "busca-vagas.json"
SAIDA = RAIZ / "comparador" / "vagas-do-dia.json"
AGENTE = "VagaXCurriculo/1.0 (+https://isabel828.github.io/comparador/)"


def limpar_html(texto: str) -> str:
    texto = re.sub(r"<(br|/p|/li|/h\d)[^>]*>", "\n", texto or "", flags=re.I)
    texto = re.sub(r"<li[^>]*>", "\n- ", texto, flags=re.I)
    texto = re.sub(r"<[^>]+>", " ", texto)
    texto = html.unescape(texto)
    linhas = [re.sub(r"[ \t\u00a0]+", " ", l).strip() for l in texto.splitlines()]
    return "\n".join(l for l in linhas if l)[:4000]


def chave(titulo: str, empresa: str) -> str:
    base = unicodedata.normalize("NFKD", f"{titulo}|{empresa}").encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9|]+", "", base)


def pegar_json(url: str, tentativas: int = 3) -> dict:
    for i in range(tentativas):
        try:
            pedido = urllib.request.Request(url, headers={"User-Agent": AGENTE, "Accept": "application/json"})
            with urllib.request.urlopen(pedido, timeout=30) as resposta:
                return json.loads(resposta.read().decode("utf-8"))
        except Exception as erro:  # noqa: BLE001 - uma fonte fora do ar não pode derrubar a busca
            if i == tentativas - 1:
                raise
            print(f"  nova tentativa depois de erro: {erro}", file=sys.stderr)
            time.sleep(3 * (i + 1))
    return {}


def vaga_adzuna(item: dict) -> dict:
    salario = None
    if item.get("salary_min") or item.get("salary_max"):
        salario = {"minimo": item.get("salary_min"), "maximo": item.get("salary_max"), "estimado": item.get("salary_is_predicted") == "1"}
    local = (item.get("location") or {}).get("display_name", "")
    titulo = item.get("title", "").strip()
    descricao = limpar_html(item.get("description", ""))
    return {
        "id": f"adzuna-{item.get('id')}",
        "titulo": titulo,
        "empresa": (item.get("company") or {}).get("display_name", ""),
        "local": local,
        "remoto": bool(re.search(r"remot|home.?office", f"{titulo} {descricao} {local}", re.I)),
        "descricao": descricao,
        "link": item.get("redirect_url", ""),
        "fonte": "Adzuna",
        "publicada": (item.get("created") or "")[:10],
        "salario": salario,
        "contrato": item.get("contract_type") or item.get("contract_time") or "",
    }


def buscar_adzuna(cfg: dict, app_id: str, app_key: str) -> list[dict]:
    vagas = []
    consultas = [(t, l) for t in cfg["termos"] for l in cfg["locais"]]
    if cfg.get("buscar_remoto"):
        consultas += [(f"{t} remoto", "") for t in cfg["termos"]]
    for termo, local in consultas:
        params = {
            "app_id": app_id, "app_key": app_key, "what": termo,
            "results_per_page": cfg.get("maximo_por_busca", 20), "max_days_old": cfg.get("dias", 7),
            "content-type": "application/json", "sort_by": "date",
        }
        if local:
            params["where"] = local
        url = "https://api.adzuna.com/v1/api/jobs/br/search/1?" + urllib.parse.urlencode(params)
        try:
            dados = pegar_json(url)
        except Exception as erro:  # noqa: BLE001
            print(f"Adzuna falhou para '{termo}' em '{local or 'remoto'}': {erro}", file=sys.stderr)
            continue
        achadas = [vaga_adzuna(i) for i in dados.get("results", [])]
        print(f"Adzuna: {len(achadas)} vagas para '{termo}' {local or '(remoto)'}")
        vagas += achadas
        time.sleep(1)
    return vagas


def vaga_remotive(item: dict) -> dict:
    return {
        "id": f"remotive-{item.get('id')}",
        "titulo": item.get("title", "").strip(),
        "empresa": item.get("company_name", ""),
        "local": f"Remoto ({item.get('candidate_required_location') or 'qualquer lugar'})",
        "remoto": True,
        "descricao": limpar_html(item.get("description", "")),
        "link": item.get("url", ""),
        "fonte": "Remotive",
        "publicada": (item.get("publication_date") or "")[:10],
        "salario": None,
        "contrato": item.get("job_type", ""),
    }


def buscar_remotive(cfg: dict) -> list[dict]:
    if not cfg.get("buscar_remoto"):
        return []
    vagas = []
    for categoria in ("data", "software-dev"):
        url = f"https://remotive.com/api/remote-jobs?category={categoria}&limit={cfg.get('maximo_por_busca', 20) * 2}"
        try:
            dados = pegar_json(url)
        except Exception as erro:  # noqa: BLE001
            print(f"Remotive falhou para '{categoria}': {erro}", file=sys.stderr)
            continue
        achadas = [vaga_remotive(i) for i in dados.get("jobs", [])]
        print(f"Remotive: {len(achadas)} vagas em '{categoria}'")
        vagas += achadas
    return vagas


def pegar_texto(url: str) -> str:
    pedido = urllib.request.Request(url, headers={"User-Agent": AGENTE})
    with urllib.request.urlopen(pedido, timeout=30) as resposta:
        return resposta.read().decode("utf-8", "replace")


def ler_rss(xml: str, tipo: str, dias: int, agora: datetime) -> list[dict]:
    itens = []
    for item in ET.fromstring(xml).iter("item"):
        titulo = (item.findtext("title") or "").strip()
        link = (item.findtext("link") or "").strip()
        fonte = (item.findtext("source") or "").strip()
        try:
            data = parsedate_to_datetime(item.findtext("pubDate") or "")
        except (TypeError, ValueError):
            continue
        if (agora - data).days > dias or not titulo or not link:
            continue
        if fonte and titulo.endswith(f" - {fonte}"):
            titulo = titulo[: -len(fonte) - 3].strip()
        itens.append({"id": "edital-" + chave(titulo, fonte)[:80], "titulo": titulo, "tipo": tipo, "fonte": fonte or "Google Notícias",
                      "link": link, "publicada": data.date().isoformat()})
    return itens


def buscar_editais(cfg: dict) -> list[dict]:
    agora = datetime.now(timezone.utc)
    editais = []
    for e in cfg.get("editais", []):
        url = "https://news.google.com/rss/search?" + urllib.parse.urlencode({"q": e["busca"], "hl": "pt-BR", "gl": "BR", "ceid": "BR:pt-419"})
        try:
            achados = ler_rss(pegar_texto(url), e["tipo"], cfg.get("dias_editais", 21), agora)
        except Exception as erro:  # noqa: BLE001
            print(f"Editais falharam para '{e['busca']}': {erro}", file=sys.stderr)
            continue
        print(f"Editais: {len(achados)} para '{e['busca']}'")
        editais += achados
        time.sleep(1)
    vistos, saida = set(), []
    for e in sorted(editais, key=lambda x: x["publicada"], reverse=True):
        if e["id"] in vistos:
            continue
        vistos.add(e["id"])
        saida.append(e)
    return saida[: cfg.get("maximo_editais", 80)]


def vaga_jooble(item: dict) -> dict:
    titulo = (item.get("title") or "").strip()
    descricao = limpar_html(item.get("snippet", ""))
    local = item.get("location", "")
    return {
        "id": f"jooble-{item.get('id')}",
        "titulo": titulo,
        "empresa": item.get("company", ""),
        "local": local,
        "remoto": bool(re.search(r"remot|home.?office", f"{titulo} {descricao} {local}", re.I)),
        "descricao": descricao,
        "link": item.get("link", ""),
        "fonte": "Jooble",
        "publicada": (item.get("updated") or "")[:10],
        "salario": None,
        "contrato": item.get("type", ""),
    }


def buscar_jooble(cfg: dict, chave_api: str) -> list[dict]:
    jc = cfg.get("jooble", {})
    termos, locais = cfg["termos"], cfg["locais"] or ["Brasil"]
    dia = datetime.now(timezone.utc).timetuple().tm_yday
    vagas = []
    for i in range(jc.get("chamadas_por_dia", 2)):
        termo = termos[(dia * jc.get("chamadas_por_dia", 2) + i) % len(termos)]
        corpo = json.dumps({"keywords": termo, "location": jc.get("local") or locais[i % len(locais)], "page": "1"}).encode("utf-8")
        pedido = urllib.request.Request(jc.get("url", "https://jooble.org/api/") + chave_api, data=corpo,
                                        headers={"Content-Type": "application/json", "User-Agent": AGENTE}, method="POST")
        try:
            with urllib.request.urlopen(pedido, timeout=30) as resposta:
                dados = json.loads(resposta.read().decode("utf-8"))
        except Exception as erro:  # noqa: BLE001
            print(f"Jooble falhou para '{termo}': {erro}", file=sys.stderr)
            continue
        achadas = [vaga_jooble(j) for j in dados.get("jobs", [])]
        print(f"Jooble: {len(achadas)} vagas para '{termo}'")
        vagas += achadas
    return vagas


# ---------- leitura das vagas por IA ----------

TIPOS = {"Emprego", "Estágio", "Trainee", "Jovem aprendiz", "Concurso público", "Processo seletivo", "Bolsa", "Mestrado ou doutorado"}
MODALIDADES = {"Remoto", "Híbrido", "Presencial"}


def pedido_ia(lote: list[dict]) -> str:
    vagas = [{"id": v["id"], "titulo": v["titulo"], "texto": v["descricao"][:1000]} for v in lote]
    return (
        "Leia as vagas abaixo e responda só com JSON no formato "
        '{"vagas": [{"id": "...", "requisitos": ["..."], "escolaridade": "...", "tipo": "...", "modalidade": "...", "resumo": "..."}]}.\n'
        "Regras: requisitos = até 10 competências, ferramentas ou formações pedidas, curtas e em português "
        "(mantenha nomes de ferramentas como SQL, Power BI, Excel); escolaridade = a exigida, em português, ou vazio; "
        f"tipo = um de {sorted(TIPOS)}; modalidade = Remoto, Híbrido, Presencial ou vazio; "
        "resumo = uma frase em português dizendo o que a pessoa vai fazer. Use só o que está no texto; não invente.\n\n"
        + json.dumps(vagas, ensure_ascii=False)
    )


def validar_ia(bruto: str, ids: set[str]) -> dict[str, dict]:
    try:
        dados = json.loads(re.sub(r"^```(?:json)?\s*|\s*```$", "", bruto.strip()))
    except (json.JSONDecodeError, AttributeError):
        return {}
    saida = {}
    for v in (dados.get("vagas") if isinstance(dados, dict) else None) or []:
        if not isinstance(v, dict) or v.get("id") not in ids:
            continue
        lista = v.get("requisitos") if isinstance(v.get("requisitos"), list) else []
        req = [r.strip()[:40] for r in lista if isinstance(r, str) and r.strip()][:10]
        tipo = v.get("tipo") if v.get("tipo") in TIPOS else ""
        modalidade = v.get("modalidade") if v.get("modalidade") in MODALIDADES else ""
        escolaridade = v.get("escolaridade").strip()[:60] if isinstance(v.get("escolaridade"), str) else ""
        resumo = v.get("resumo").strip()[:240] if isinstance(v.get("resumo"), str) else ""
        saida[v["id"]] = {"requisitos": req, "tipo": tipo, "modalidade": modalidade, "escolaridade": escolaridade, "resumo": resumo}
    return saida


def com_novas_tentativas(chamar, tentativas: int = 3, espera: float = 8):
    """Tenta de novo quando o serviço está ocupado (503) ou no limite por minuto (429)."""
    for i in range(tentativas):
        try:
            return chamar()
        except urllib.error.HTTPError as erro:
            if erro.code not in (429, 500, 502, 503, 504) or i == tentativas - 1:
                raise
            print(f"  serviço ocupado ({erro.code}), tentando de novo em {espera * (i + 1):.0f}s", file=sys.stderr)
            time.sleep(espera * (i + 1))
        except (TimeoutError, urllib.error.URLError) as erro:
            # Demorou demais para responder: tenta de novo (e depois outro modelo).
            if i == tentativas - 1:
                raise
            print(f"  sem resposta a tempo ({erro}), tentando de novo", file=sys.stderr)
            time.sleep(espera)
    return None


def chamar_gemini(texto: str, chave_api: str, modelo: str, reservas: tuple[str, ...] = ("gemini-3.5-flash-lite",)) -> str:
    corpo = json.dumps({"contents": [{"role": "user", "parts": [{"text": texto}]}],
                        "generationConfig": {"responseMimeType": "application/json", "temperature": 0.1}}).encode("utf-8")
    ultimo_erro = None
    for nome in (modelo, *[r for r in reservas if r != modelo]):
        def uma_vez(nome=nome):
            pedido = urllib.request.Request(f"https://generativelanguage.googleapis.com/v1beta/models/{nome}:generateContent", data=corpo,
                                            headers={"Content-Type": "application/json", "x-goog-api-key": chave_api}, method="POST")
            with urllib.request.urlopen(pedido, timeout=180) as resposta:
                return json.loads(resposta.read().decode("utf-8"))
        try:
            dados = com_novas_tentativas(uma_vez)
            return "".join(p.get("text", "") for p in dados["candidates"][0]["content"]["parts"])
        except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError) as erro:
            ultimo_erro = erro
            print(f"  Gemini {nome} falhou ({getattr(erro, 'code', erro)}); tentando o próximo modelo", file=sys.stderr)
    raise ultimo_erro


def chamar_groq(texto: str, chave_api: str, modelo: str) -> str:
    corpo = json.dumps({"model": modelo, "temperature": 0.1, "response_format": {"type": "json_object"},
                        "messages": [{"role": "user", "content": texto}]}).encode("utf-8")
    pedido = urllib.request.Request("https://api.groq.com/openai/v1/chat/completions", data=corpo,
                                    headers={"Content-Type": "application/json", "Authorization": f"Bearer {chave_api}", "User-Agent": AGENTE}, method="POST")
    def uma_vez():
        with urllib.request.urlopen(pedido, timeout=90) as resposta:
            return json.loads(resposta.read().decode("utf-8"))
    return com_novas_tentativas(uma_vez)["choices"][0]["message"]["content"]


def ler_com_ia(vagas: list[dict], cfg: dict, anteriores: dict[str, dict]) -> int:
    ic = cfg.get("ia", {})
    provedores = []
    if os.environ.get("GEMINI_API_KEY", "").strip():
        provedores.append(("Gemini", lambda t: chamar_gemini(t, os.environ["GEMINI_API_KEY"].strip(), ic.get("modelo_gemini", "gemini-3.8-flash"), tuple(ic.get("modelos_reserva_gemini", ["gemini-3.5-flash-lite"])))))
    if os.environ.get("GROQ_API_KEY", "").strip():
        provedores.append(("Groq", lambda t: chamar_groq(t, os.environ["GROQ_API_KEY"].strip(), ic.get("modelo_groq", "openai/gpt-oss-20b"))))
    for v in vagas:
        if v["id"] in anteriores:
            v["ia"] = anteriores[v["id"]]
    novas = [v for v in vagas if "ia" not in v]
    if not provedores:
        print("Sem chave de IA nos segredos: as vagas vão sem leitura por IA.")
        return 0
    lidas, tamanho = 0, ic.get("vagas_por_pedido", 20)
    for inicio in range(0, min(len(novas), tamanho * ic.get("pedidos_por_dia", 10)), tamanho):
        lote = novas[inicio:inicio + tamanho]
        texto = pedido_ia(lote)
        for nome, chamar in provedores:
            try:
                resultado = validar_ia(chamar(texto), {v["id"] for v in lote})
            except Exception as erro:  # noqa: BLE001 - limite ou falha: tenta a outra IA
                print(f"{nome} falhou: {erro}", file=sys.stderr)
                continue
            for v in lote:
                if v["id"] in resultado:
                    v["ia"] = resultado[v["id"]]
                    lidas += 1
            print(f"{nome}: {len(resultado)} de {len(lote)} vagas lidas")
            break
        time.sleep(4)
    return lidas


def juntar(vagas: list[dict], maximo: int) -> list[dict]:
    vistas, saida = set(), []
    for v in sorted(vagas, key=lambda v: v.get("publicada", ""), reverse=True):
        k = chave(v["titulo"], v["empresa"])
        if not v["titulo"] or not v["link"] or k in vistas:
            continue
        vistas.add(k)
        saida.append(v)
    return saida[:maximo]


def main() -> int:
    cfg = json.loads(CONFIG.read_text(encoding="utf-8"))
    app_id, app_key = os.environ.get("ADZUNA_APP_ID", "").strip(), os.environ.get("ADZUNA_APP_KEY", "").strip()
    fontes, vagas = [], []
    if app_id and app_key:
        fontes.append("Adzuna")
        vagas += buscar_adzuna(cfg, app_id, app_key)
    else:
        print("Sem chave da Adzuna nos segredos: pulando as vagas do Brasil.")
    chave_jooble = os.environ.get("JOOBLE_API_KEY", "").strip()
    if chave_jooble:
        achadas = buscar_jooble(cfg, chave_jooble)
        if achadas:
            fontes.append("Jooble")
            vagas += achadas
    remotas = buscar_remotive(cfg)
    if remotas:
        fontes.append("Remotive")
        vagas += remotas
    resultado = juntar(vagas, cfg.get("maximo_total", 200))
    anteriores = {}
    if SAIDA.exists():
        try:
            anteriores = {v["id"]: v["ia"] for v in json.loads(SAIDA.read_text(encoding="utf-8")).get("vagas", []) if v.get("ia")}
        except (json.JSONDecodeError, KeyError):
            anteriores = {}
    lidas = ler_com_ia(resultado, cfg, anteriores)
    print(f"IA: {lidas} vagas novas lidas; {sum(1 for v in resultado if v.get('ia'))} com leitura no total")
    editais = buscar_editais(cfg)
    if editais:
        fontes.append("Google Notícias")
    if not resultado and not editais and SAIDA.exists():
        print("Nenhuma vaga nova encontrada: mantendo a lista anterior.")
        return 0
    SAIDA.write_text(json.dumps({
        "atualizado": datetime.now(timezone.utc).isoformat(timespec="minutes"),
        "fontes": fontes,
        "termos": cfg["termos"],
        "vagas": resultado,
        "editais": editais,
    }, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{len(resultado)} vagas e {len(editais)} editais salvos em {SAIDA.name}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
