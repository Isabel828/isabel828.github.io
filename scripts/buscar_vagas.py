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
- Jobicy (vagas remotas, sem chave): só vagas que contratam da América Latina, filtradas por
  nível (júnior, por padrão). O Jobicy pede o crédito e o link para a vaga original, que o app mostra.
- Repositórios de vagas no GitHub (sem chave): comunidades como backend-br/vagas publicam vagas
  como issues abertas. No Actions o robô usa o GITHUB_TOKEN do próprio fluxo, que tem limite maior.
- Querido Diário (diários oficiais das prefeituras, sem chave): procura concursos e seletivos nos
  diários das cidades configuradas. Nem toda cidade tem diário no projeto; as que não têm voltam vazias.
- Get on Board (vagas de tecnologia da América Latina, API pública sem chave): só vagas abertas ao
  Brasil ou remotas. A Get on Board pede o nome dela como fonte e o link para a vaga original.
- Gupy (busca pública do portal, sem chave): não é uma API documentada, então pode mudar sem aviso;
  o robô faz poucas buscas por dia e, se ela falhar, segue com as outras fontes.
- Histórico do mercado (comparador/mercado.json): por mês, quantas vagas novas apareceram, de onde vieram
  e os requisitos mais pedidos. O app mostra a tendência de um mês para o outro.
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
import ssl
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from email.utils import parsedate_to_datetime
from datetime import datetime, timedelta, timezone
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
CONFIG = RAIZ / "comparador" / "busca-vagas.json"
SAIDA = RAIZ / "comparador" / "vagas-do-dia.json"
RSS = RAIZ / "comparador" / "vagas.xml"
MERCADO = RAIZ / "comparador" / "mercado.json"
AGENTE = "VagaXCurriculo/1.0 (+https://isabel828.github.io/comparador/)"


def limpar_html(texto: str) -> str:
    texto = re.sub(r"<(br|/p|/li|/h\d)[^>]*>", "\n", texto or "", flags=re.I)
    texto = re.sub(r"<li[^>]*>", "\n- ", texto, flags=re.I)
    texto = re.sub(r"<[^>]+>", " ", texto)
    texto = html.unescape(texto)
    linhas = [re.sub(r"[ \t\u00a0]+", " ", l).strip() for l in texto.splitlines()]
    return "\n".join(l for l in linhas if l)[:4000]


MESES = {"jan": 1, "fev": 2, "mar": 3, "abr": 4, "mai": 5, "jun": 6, "jul": 7, "ago": 8, "set": 9, "out": 10, "nov": 11, "dez": 12}


def prazo_do_texto(texto: str, hoje: datetime | None = None) -> str:
    """Data-limite de inscrição escrita no texto ("inscrições até 15/01", "até 20 de janeiro de 2027"). Vazio se não achar."""
    hoje = hoje or datetime.now(timezone.utc)
    t = unicodedata.normalize("NFKD", texto or "").encode("ascii", "ignore").decode().lower()
    contexto = r"(?:inscric\w*|candidatur\w*|prazo|encerra\w*|aberta\w*|recebimento)[^.\n]{0,60}?(?:ate|ate o dia|ate dia|em)\s+"
    for m in re.finditer(contexto + r"(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?", t):
        dia, mes, ano = int(m.group(1)), int(m.group(2)), m.group(3)
        data = _montar_data(dia, mes, ano, hoje)
        if data:
            return data
    for m in re.finditer(contexto + r"(\d{1,2})\s+de\s+([a-z]{3})[a-z]*(?:\s+de\s+(\d{4}))?", t):
        mes = MESES.get(m.group(2))
        if mes:
            data = _montar_data(int(m.group(1)), mes, m.group(3), hoje)
            if data:
                return data
    return ""


def _montar_data(dia: int, mes: int, ano: str | None, hoje: datetime) -> str:
    try:
        a = int(ano) + (2000 if ano and len(ano) == 2 else 0) if ano else hoje.year
        data = datetime(a, mes, dia, tzinfo=timezone.utc)
        if not ano and (hoje - data).days > 60:
            data = datetime(a + 1, mes, dia, tzinfo=timezone.utc)
    except ValueError:
        return ""
    if (data - hoje).days < -7 or (data - hoje).days > 400:
        return ""
    return data.date().isoformat()


def chave(titulo: str, empresa: str) -> str:
    base = unicodedata.normalize("NFKD", f"{titulo}|{empresa}").encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9|]+", "", base)


def contexto_compativel() -> ssl.SSLContext:
    """Alguns servidores públicos (como o do Querido Diário) recusam a configuração TLS mais rígida do Python."""
    ctx = ssl.create_default_context()
    ctx.set_ciphers("DEFAULT:@SECLEVEL=1")
    ctx.minimum_version = ssl.TLSVersion.TLSv1_2
    return ctx


def pegar_json(url: str, tentativas: int = 3, compativel: bool = False, espera: int = 30) -> dict:
    for i in range(tentativas):
        try:
            pedido = urllib.request.Request(url, headers={"User-Agent": AGENTE, "Accept": "application/json"})
            with urllib.request.urlopen(pedido, timeout=espera, context=contexto_compativel() if compativel else None) as resposta:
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


# ---------- We Work Remotely (feed RSS público, vagas remotas em inglês) ----------
REGIOES_ACEITAS = re.compile(r"anywhere|worldwide|latin america|latam|south america|americas|brazil|brasil", re.I)


def vaga_wwr(item: ET.Element) -> dict:
    titulo_bruto = (item.findtext("title") or "").strip()
    empresa, _, titulo = titulo_bruto.partition(": ")
    if not titulo:
        empresa, titulo = "", titulo_bruto
    guid = (item.findtext("guid") or item.findtext("link") or "").strip()
    regiao = (item.findtext("region") or "").strip() or "qualquer lugar"
    try:
        publicada = parsedate_to_datetime(item.findtext("pubDate") or "").date().isoformat()
    except (TypeError, ValueError):
        publicada = ""
    return {
        "id": "wwr-" + guid.rstrip("/").rsplit("/", 1)[-1],
        "titulo": titulo.strip(),
        "empresa": empresa.strip(),
        "local": f"Remoto ({regiao})",
        "remoto": True,
        "descricao": limpar_html(item.findtext("description") or ""),
        "link": guid,
        "fonte": "We Work Remotely",
        "publicada": publicada,
        "salario": None,
        "contrato": (item.findtext("type") or "").strip(),
        "idioma": "en",
        "aceitaBrasil": bool(REGIOES_ACEITAS.search(regiao)),
    }


def ler_wwr(xml: str, termos: list[str], maximo: int) -> list[dict]:
    """Só as vagas que falam de algum termo do dia e aceitam gente de fora dos EUA."""
    palavras = [t.lower() for t in termos if t.strip()]
    vagas = []
    for item in ET.fromstring(xml).iter("item"):
        texto = " ".join((item.findtext(c) or "") for c in ("title", "skills", "category")).lower()
        if palavras and not any(p in texto for p in palavras):
            continue
        vaga = vaga_wwr(item)
        if vaga["titulo"] and vaga["aceitaBrasil"]:
            vagas.append(vaga)
        if len(vagas) >= maximo:
            break
    return vagas


def buscar_wwr(cfg: dict) -> list[dict]:
    conf = cfg.get("weworkremotely") or {}
    if not conf.get("ativo"):
        return []
    try:
        xml = pegar_texto("https://weworkremotely.com/remote-jobs.rss")
    except Exception as erro:  # noqa: BLE001
        print(f"We Work Remotely falhou: {erro}", file=sys.stderr)
        return []
    termos = conf.get("termos") or [t.split()[-1] for t in cfg.get("termos", [])]
    vagas = ler_wwr(xml, termos, conf.get("maximo", 25))
    print(f"We Work Remotely: {len(vagas)} vagas")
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
                      "link": link, "publicada": data.date().isoformat(), "prazo": prazo_do_texto(titulo, agora)})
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


def termos_do_dia(termos: list[str], quantos: int, dia: int) -> list[str]:
    """Revezamento: a cada dia pega os próximos termos da lista, sem repetir no mesmo dia."""
    if not termos or quantos <= 0:
        return []
    return [termos[(dia * quantos + i) % len(termos)] for i in range(min(quantos, len(termos)))]


def buscar_jooble(cfg: dict, chave_api: str) -> list[dict]:
    jc = cfg.get("jooble", {})
    termos, locais = cfg["termos"], cfg["locais"] or ["Brasil"]
    dia = datetime.now(timezone.utc).timetuple().tm_yday
    # Termos da área da Isabel e termos de vagas comuns na cidade (comércio, saúde, administrativo, logística).
    buscas = termos_do_dia(termos, jc.get("chamadas_por_dia", 2), dia) + termos_do_dia(jc.get("termos_locais", []), jc.get("chamadas_locais", 0), dia)
    vagas = []
    for i, termo in enumerate(buscas):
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


def vaga_jobicy(item: dict) -> dict:
    tipos = item.get("jobType") or []
    return {
        "id": f"jobicy-{item.get('id')}",
        "titulo": html.unescape(item.get("jobTitle", "")).strip(),
        "empresa": html.unescape(item.get("companyName", "")),
        "local": f"Remoto ({re.sub(r'\s+', ' ', item.get('jobGeo') or 'América Latina')})",
        "remoto": True,
        "descricao": limpar_html(item.get("jobDescription") or item.get("jobExcerpt", "")),
        "link": item.get("url", ""),
        "fonte": "Jobicy",
        "publicada": (item.get("pubDate") or "")[:10],
        "salario": None,
        "contrato": ", ".join(tipos) if isinstance(tipos, list) else str(tipos),
        "nivel": item.get("jobLevel", ""),
    }


def buscar_jobicy(cfg: dict) -> list[dict]:
    jc = cfg.get("jobicy", {})
    if not jc.get("ativo", True):
        return []
    niveis = {n.lower() for n in jc.get("niveis", [])}
    vagas = []
    for tag in jc.get("tags", ["python", "data"]):
        url = "https://jobicy.com/api/v2/remote-jobs?" + urllib.parse.urlencode({"count": jc.get("por_busca", 30), "geo": jc.get("regiao", "latam"), "tag": tag})
        try:
            dados = pegar_json(url)
        except Exception as erro:  # noqa: BLE001
            print(f"Jobicy falhou para '{tag}': {erro}", file=sys.stderr)
            continue
        achadas = [vaga_jobicy(i) for i in dados.get("jobs", [])]
        if niveis:
            achadas = [v for v in achadas if not v["nivel"] or v["nivel"].lower() in niveis]
        print(f"Jobicy: {len(achadas)} vagas em '{tag}'")
        vagas += achadas
        time.sleep(1)
    return vagas


def vaga_github(item: dict, repo: str) -> dict:
    etiquetas = [e.get("name", "") for e in item.get("labels", []) if isinstance(e, dict)]
    titulo = (item.get("title") or "").strip()
    local = re.match(r"\s*\[([^\]]+)\]", titulo)
    texto = f"{titulo} {' '.join(etiquetas)}"
    contratos = [e for e in etiquetas if e.upper() in {"CLT", "PJ", "ESTÁGIO", "ESTAGIO", "FREELA", "FREELANCE"}]
    return {
        "id": f"github-{repo.replace('/', '-')}-{item.get('number')}",
        "titulo": titulo,
        "empresa": "",
        "local": local.group(1).strip() if local else ("Remoto" if re.search(r"remot", texto, re.I) else ""),
        "remoto": bool(re.search(r"remot", texto, re.I)),
        "descricao": (("Etiquetas: " + ", ".join(etiquetas) + "\n") if etiquetas else "") + limpar_html(item.get("body") or ""),
        "link": item.get("html_url", ""),
        "fonte": f"GitHub {repo}",
        "publicada": (item.get("created_at") or "")[:10],
        "salario": None,
        "contrato": ", ".join(contratos),
    }


def buscar_github(cfg: dict, token: str = "") -> list[dict]:
    gc = cfg.get("github_vagas", {})
    desde = (datetime.now(timezone.utc) - timedelta(days=gc.get("dias", cfg.get("dias", 7)))).strftime("%Y-%m-%dT%H:%M:%SZ")
    cabecalho = {"User-Agent": AGENTE, "Accept": "application/vnd.github+json"}
    if token:
        cabecalho["Authorization"] = f"Bearer {token}"
    vagas = []
    for repo in gc.get("repositorios", []):
        url = f"https://api.github.com/repos/{repo}/issues?" + urllib.parse.urlencode({"state": "open", "since": desde, "per_page": gc.get("por_repositorio", 30), "sort": "created"})
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=cabecalho), timeout=30) as resposta:
                itens = json.loads(resposta.read().decode("utf-8"))
        except Exception as erro:  # noqa: BLE001
            print(f"GitHub falhou para '{repo}': {erro}", file=sys.stderr)
            continue
        achadas = [vaga_github(i, repo) for i in itens if isinstance(i, dict) and "pull_request" not in i and (i.get("created_at") or "") >= desde]
        print(f"GitHub {repo}: {len(achadas)} vagas")
        vagas += achadas
    return vagas


def edital_diario(item: dict, tipo: str, busca: str) -> dict:
    cidade = f"{item.get('territory_name', '')}-{item.get('state_code', '')}".strip("-")
    trechos = [re.sub(r"\s+", " ", t).strip() for t in item.get("excerpts") or []]
    titulo = f"{tipo} no Diário Oficial de {cidade}" + (f" ({item.get('date')})" if item.get("date") else "")
    return {
        "id": "diario-" + chave(f"{item.get('territory_id')}{item.get('date')}{item.get('edition') or ''}", busca)[:80],
        "titulo": titulo,
        "tipo": tipo,
        "fonte": "Querido Diário",
        "link": item.get("url") or item.get("txt_url", ""),
        "publicada": item.get("date", ""),
        "trecho": (trechos[0][:400] if trechos else ""),
        "prazo": prazo_do_texto(" ".join(trechos)),
    }


def buscar_diarios(cfg: dict) -> list[dict]:
    dc = cfg.get("querido_diario", {})
    if not dc.get("cidades_ibge") or not dc.get("buscas"):
        return []
    desde = (datetime.now(timezone.utc) - timedelta(days=cfg.get("dias_editais", 21))).date().isoformat()
    achados = []
    for b in dc["buscas"]:
        params = [("territory_ids", c) for c in dc["cidades_ibge"]]
        params += [("querystring", b["busca"]), ("published_since", desde), ("size", dc.get("por_busca", 10)),
                   ("excerpt_size", 400), ("number_of_excerpts", 1), ("sort_by", "descending_date")]
        dados = None
        for base in dc.get("enderecos", ["https://queridodiario.ok.org.br/api/gazettes", "https://api.queridodiario.ok.org.br/gazettes"]):
            try:
                dados = pegar_json(f"{base}?{urllib.parse.urlencode(params)}", tentativas=1, compativel=True, espera=dc.get("espera", 60))
                break
            except Exception as erro:  # noqa: BLE001
                print(f"Querido Diário falhou em {base} para '{b['busca']}': {erro}", file=sys.stderr)
        if dados is None:
            continue
        itens = [edital_diario(g, b["tipo"], b["busca"]) for g in dados.get("gazettes", [])]
        print(f"Querido Diário: {len(itens)} diários para '{b['busca']}'")
        achados += [i for i in itens if i["link"]]
        time.sleep(1.5)
    return achados

NIVEIS_GETONBOARD = {1: "Sem experiência", 2: "Júnior", 3: "Pleno", 4: "Sênior", 5: "Especialista"}
MODALIDADE_GETONBOARD = {"fully_remote": "Remoto", "remote_local": "Remoto", "temporarily_remote": "Remoto", "hybrid": "Híbrido", "no_remote": "Presencial"}


def vaga_getonboard(item: dict) -> dict:
    a = item.get("attributes", {})
    empresa = (((a.get("company") or {}).get("data") or {}).get("attributes") or {}).get("name", "")
    nivel = (((a.get("seniority") or {}).get("data") or {}).get("id"))
    modalidade = MODALIDADE_GETONBOARD.get(a.get("remote_modality") or "", "")
    remoto = bool(a.get("remote")) or modalidade == "Remoto"
    paises = ", ".join(a.get("countries") or [])
    publicada = a.get("published_at")
    partes = [a.get("description_headline"), a.get("description"), a.get("functions_headline"), a.get("functions"),
              a.get("desirable_headline"), a.get("desirable")]
    salario = None
    if a.get("min_salary") or a.get("max_salary"):
        salario = f"USD {a.get('min_salary') or '?'} a {a.get('max_salary') or '?'} por mês"
    return {
        "id": f"getonboard-{item.get('id')}",
        "titulo": (a.get("title") or "").strip(),
        "empresa": empresa,
        "local": ("Remoto" if remoto else (modalidade or "")) + (f" ({paises})" if paises else ""),
        "remoto": remoto,
        "descricao": limpar_html("\n".join(x for x in partes if x)),
        "link": (item.get("links") or {}).get("public_url", ""),
        "fonte": "Get on Board",
        "publicada": datetime.fromtimestamp(publicada, timezone.utc).date().isoformat() if isinstance(publicada, (int, float)) else "",
        "salario": salario,
        "contrato": "",
        "nivel": NIVEIS_GETONBOARD.get(nivel, ""),
    }


def buscar_getonboard(cfg: dict) -> list[dict]:
    gc = cfg.get("getonboard", {})
    if not gc.get("ativo", True):
        return []
    vagas = []
    for termo in gc.get("termos", ["python", "dados"]):
        url = "https://www.getonbrd.com/api/v0/search/jobs?" + urllib.parse.urlencode({"query": termo, "per_page": gc.get("por_busca", 30), "expand": '["company"]'})
        try:
            dados = pegar_json(url)
        except Exception as erro:  # noqa: BLE001
            print(f"Get on Board falhou para '{termo}': {erro}", file=sys.stderr)
            continue
        achadas = [vaga_getonboard(i) for i in dados.get("data", []) if isinstance(i, dict)]
        achadas = [v for v in achadas if v["remoto"] or re.search(r"bra[sz]il", v["local"], re.I)]
        print(f"Get on Board: {len(achadas)} vagas para '{termo}'")
        vagas += achadas
        time.sleep(1)
    return vagas


TIPOS_GUPY = {"vacancy_type_effective": "CLT", "vacancy_type_internship": "Estágio", "vacancy_type_apprentice": "Jovem aprendiz",
              "vacancy_type_trainee": "Trainee", "vacancy_legal_entity": "PJ", "vacancy_type_temporary": "Temporário",
              "vacancy_type_freelancer": "Freelance", "vacancy_type_associate": "Associado", "vacancy_type_autonomous": "Autônomo"}
MODALIDADE_GUPY = {"remote": "Remoto", "hybrid": "Híbrido", "on-site": "Presencial"}


def vaga_gupy(item: dict) -> dict:
    modalidade = MODALIDADE_GUPY.get(item.get("workplaceType") or "", "")
    remoto = bool(item.get("isRemoteWork")) or modalidade == "Remoto"
    cidade = ", ".join(x for x in (item.get("city"), item.get("state")) if x)
    return {
        "id": f"gupy-{item.get('id')}",
        "titulo": (item.get("name") or "").strip(),
        "empresa": item.get("careerPageName", ""),
        "local": " - ".join(x for x in (cidade, modalidade) if x) or ("Remoto" if remoto else ""),
        "remoto": remoto,
        "descricao": limpar_html(item.get("description") or ""),
        "link": item.get("jobUrl", ""),
        "fonte": "Gupy",
        "publicada": (item.get("publishedDate") or "")[:10],
        "salario": None,
        "contrato": TIPOS_GUPY.get(item.get("type") or "", ""),
    }


# ---------- InHire: cada empresa tem a sua página <empresa>.inhire.app, servida por uma API pública sem chave ----------
INHIRE_API = "https://api.inhire.app/job-posts/public/pages"
MODALIDADE_INHIRE = {"Remote": "Remoto", "Hybrid": "Híbrido", "On-site": "Presencial"}


def pegar_inhire(url: str, empresa: str) -> dict:
    pedido = urllib.request.Request(url, headers={"User-Agent": AGENTE, "Accept": "application/json", "X-Tenant": empresa})
    with urllib.request.urlopen(pedido, timeout=30) as resposta:
        return json.loads(resposta.read().decode("utf-8"))


def vaga_inhire(empresa: str, resumo: dict, detalhe: dict) -> dict:
    d = {**resumo, **(detalhe or {})}
    modalidade = MODALIDADE_INHIRE.get(d.get("workplaceType") or "", "")
    local = d.get("location") or ""
    titulo = re.sub(r"\s+", " ", (d.get("displayName") or d.get("name") or "").strip())
    contrato = d.get("contractType")
    if isinstance(contrato, list):
        contrato = ", ".join(c for c in contrato if isinstance(c, str))
    return {
        "id": f"inhire-{empresa}-{d.get('jobId')}",
        "titulo": titulo,
        "empresa": d.get("tenantName") or (empresa.upper() if len(empresa) <= 4 else empresa.title()),
        "local": " - ".join(x for x in (local, modalidade) if x) or ("Remoto" if modalidade == "Remoto" else ""),
        "remoto": modalidade == "Remoto",
        "descricao": limpar_html(d.get("description") or ""),
        # Qualquer texto depois do id serve; sem ele a página diz que o link é inválido.
        "link": f"https://{empresa}.inhire.app/vagas/{d.get('jobId')}/{re.sub(r'[^a-z0-9]+', '-', unicodedata.normalize('NFKD', titulo).encode('ascii', 'ignore').decode().lower()).strip('-') or 'vaga'}",
        "fonte": "InHire",
        "publicada": (d.get("publishedAt") or d.get("lastPublishedAt") or "")[:10],
        "salario": None,
        "contrato": contrato or "",
    }


def buscar_inhire(cfg: dict) -> list[dict]:
    ic = cfg.get("inhire", {})
    if not ic.get("ativo", True):
        return []
    vagas = []
    for empresa in ic.get("empresas", []):
        try:
            lista = pegar_inhire(INHIRE_API, empresa).get("jobsPage", [])
        except Exception as erro:  # noqa: BLE001 - uma empresa fora do ar não pode derrubar as outras
            print(f"InHire falhou para '{empresa}': {erro}", file=sys.stderr)
            continue
        abertas = [j for j in lista if isinstance(j, dict) and j.get("jobId") and j.get("status", "published") == "published"]
        achadas = []
        for resumo in abertas[: ic.get("por_empresa", 20)]:
            try:
                detalhe = pegar_inhire(f"{INHIRE_API}/{resumo['jobId']}", empresa)
            except Exception:  # noqa: BLE001 - sem o detalhe, fica só o título e o local
                detalhe = {}
            achadas.append(vaga_inhire(empresa, resumo, detalhe))
            time.sleep(0.5)
        print(f"InHire: {len(achadas)} vagas de '{empresa}'")
        vagas += achadas
    return vagas


# ---------- avisos fora do app, sem servidor: ntfy (notificação no celular) e feed RSS ----------
APP = "https://isabel828.github.io/comparador/"


def linha_da_vaga(v: dict) -> str:
    extra = " · ".join(x for x in (v.get("empresa"), "Remoto" if v.get("remoto") else v.get("local")) if x)
    return f"{v['titulo']}" + (f" ({extra})" if extra else "")


def rotulo_curto(titulo: str, limite: int = 28) -> str:
    t = re.sub(r"\s+", " ", titulo).strip()
    return t if len(t) <= limite else t[: limite - 1].rstrip() + "…"


def avisar_ntfy(cfg: dict, novas: list[dict], enviar=None) -> bool:
    """Manda uma notificação com as vagas novas para o tópico público do ntfy.sh (grátis, sem conta)."""
    nc = cfg.get("ntfy", {})
    topico = (nc.get("topico") or "").strip()
    if not topico or not novas or not nc.get("ativo", True):
        return False
    maximo = nc.get("maximo", 5)
    linhas = [f"• {linha_da_vaga(v)}" for v in novas[:maximo]]
    if len(novas) > maximo:
        linhas.append(f"e mais {len(novas) - maximo} no app")
    corpo = {
        "topic": topico,
        "title": f"{len(novas)} vaga{'s' if len(novas) > 1 else ''} nova{'s' if len(novas) > 1 else ''} hoje",
        "message": "\n".join(linhas),
        "click": nc.get("app", APP + "?tela=historico"),
        "tags": ["briefcase"],
        # Até 3 botões no aviso: cada um abre o app direto na vaga, destacada nas Vagas do dia.
        "actions": [
            {"action": "view", "label": rotulo_curto(v.get("titulo", "Vaga")), "url": f"{APP}?vaga={urllib.parse.quote(str(v.get('id', '')))}", "clear": True}
            for v in novas[:3] if v.get("id")
        ],
    }
    if enviar is None:
        def enviar(dados: dict) -> None:
            pedido = urllib.request.Request(nc.get("servidor", "https://ntfy.sh/"), data=json.dumps(dados).encode("utf-8"),
                                            headers={"Content-Type": "application/json", "User-Agent": AGENTE}, method="POST")
            with urllib.request.urlopen(pedido, timeout=20):
                pass
    try:
        enviar(corpo)
        print(f"Aviso enviado ao ntfy ({topico}): {len(novas)} vagas novas")
        return True
    except Exception as erro:  # noqa: BLE001 - o aviso não pode derrubar a busca
        print(f"Aviso do ntfy falhou: {erro}", file=sys.stderr)
        return False


def montar_rss(vagas: list[dict], agora: datetime, maximo: int = 60) -> str:
    """Feed RSS das vagas do dia: dá para seguir em qualquer leitor de RSS ou receber por e-mail."""
    from email.utils import format_datetime
    itens = []
    for v in vagas[:maximo]:
        try:
            data = datetime.fromisoformat(v["publicada"]).replace(tzinfo=timezone.utc) if v.get("publicada") else agora
        except ValueError:
            data = agora
        resumo = " · ".join(x for x in (v.get("empresa"), v.get("local"), v.get("contrato")) if x)
        texto = (v.get("descricao") or "")[:400]
        itens.append(
            "<item>"
            f"<title>{html.escape(v['titulo'])}</title>"
            f"<link>{html.escape(v.get('link') or APP)}</link>"
            f"<guid isPermaLink=\"false\">{html.escape(v['id'])}</guid>"
            f"<pubDate>{format_datetime(data)}</pubDate>"
            f"<description>{html.escape((resumo + '. ' if resumo else '') + texto)}</description>"
            "</item>"
        )
    return ('<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel>'
            "<title>Vagas do dia - Vaga x Currículo</title>"
            f"<link>{APP}</link>"
            "<description>Vagas encontradas todo dia pelo robô do app Vaga x Currículo.</description>"
            "<language>pt-BR</language>"
            f"<lastBuildDate>{format_datetime(agora)}</lastBuildDate>"
            + "".join(itens) + "</channel></rss>\n")


def buscar_gupy(cfg: dict) -> list[dict]:
    gc = cfg.get("gupy", {})
    if not gc.get("ativo", True):
        return []
    estados = {e.lower() for e in gc.get("estados", ["Maranhão"])}
    termos = gc.get("termos") or cfg["termos"]
    dia = datetime.now(timezone.utc).timetuple().tm_yday
    por_dia = min(gc.get("buscas_por_dia", 4), len(termos))
    vagas = []
    for i in range(por_dia):
        termo = termos[(dia * por_dia + i) % len(termos)]
        consulta = urllib.parse.urlencode({"jobName": termo, "limit": gc.get("por_busca", 50), "offset": 0})
        dados = None
        for base in gc.get("enderecos", ["https://employability-portal.gupy.io/api/v1/jobs", "https://portal.api.gupy.io/api/v1/jobs"]):
            try:
                dados = pegar_json(f"{base}?{consulta}", tentativas=1)
                break
            except Exception as erro:  # noqa: BLE001
                print(f"Gupy falhou em {base} para '{termo}': {erro}", file=sys.stderr)
        if dados is None:
            continue
        achadas = [vaga_gupy(i) for i in dados.get("data", []) if isinstance(i, dict)]
        achadas = [v for v in achadas if v["remoto"] or any(e in v["local"].lower() for e in estados)]
        print(f"Gupy: {len(achadas)} vagas para '{termo}' (remotas ou no Maranhão)")
        vagas += achadas
        time.sleep(2)
    return vagas

# ---------- leitura das vagas por IA ----------

TIPOS = {"Emprego", "Estágio", "Trainee", "Jovem aprendiz", "Concurso público", "Processo seletivo", "Bolsa", "Mestrado ou doutorado"}
MODALIDADES = {"Remoto", "Híbrido", "Presencial"}


def pedido_ia(lote: list[dict]) -> str:
    vagas = [{"id": v["id"], "titulo": v["titulo"], "texto": v["descricao"][:1000]} for v in lote]
    return (
        "Leia as vagas abaixo e responda só com JSON no formato "
        '{"vagas": [{"id": "...", "requisitos": ["..."], "escolaridade": "...", "tipo": "...", "modalidade": "...", "resumo": "...", "prazo": "..."}]}.\n'
        "Regras: requisitos = até 10 competências, ferramentas ou formações pedidas, curtas e em português "
        "(mantenha nomes de ferramentas como SQL, Power BI, Excel); escolaridade = a exigida, em português, ou vazio; "
        f"tipo = um de {sorted(TIPOS)}; modalidade = Remoto, Híbrido, Presencial ou vazio; "
        "resumo = uma frase em português dizendo o que a pessoa vai fazer; "
        "prazo = data-limite de inscrição no formato AAAA-MM-DD, só se o texto disser, senão vazio. Use só o que está no texto; não invente.\n\n"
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
        prazo = v.get("prazo") if isinstance(v.get("prazo"), str) and re.fullmatch(r"20\d\d-[01]\d-[0-3]\d", v.get("prazo").strip()) else ""
        saida[v["id"]] = {"requisitos": req, "tipo": tipo, "modalidade": modalidade, "escolaridade": escolaridade, "resumo": resumo, "prazo": prazo.strip()}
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


def atualizar_mercado(vagas: list[dict], anterior: dict, hoje: datetime, meses: int = 12) -> dict:
    """Soma, por mês, quantas vagas novas apareceram e o que elas pedem. Cada vaga conta uma vez por mês."""
    mes = hoje.strftime("%Y-%m")
    todos = dict(anterior.get("meses", {}))
    atual = todos.get(mes) or {"total": 0, "ids": [], "requisitos": {}, "fontes": {}, "modalidades": {}, "tipos": {}, "remotas": 0}
    vistos = set(atual.get("ids", []))
    for v in vagas:
        if v["id"] in vistos:
            continue
        vistos.add(v["id"])
        atual["total"] += 1
        atual["remotas"] += 1 if v.get("remoto") else 0
        ia = v.get("ia") or {}
        for nome, chave in (("GitHub" if v.get("fonte", "").startswith("GitHub") else (v.get("fonte") or "Outra"), "fontes"), (ia.get("modalidade"), "modalidades"), (ia.get("tipo"), "tipos")):
            if nome:
                atual[chave][nome] = atual[chave].get(nome, 0) + 1
        for r in {r.strip() for r in ia.get("requisitos", []) if isinstance(r, str) and r.strip()}:
            atual["requisitos"][r] = atual["requisitos"].get(r, 0) + 1
    atual["ids"] = sorted(vistos)
    todos[mes] = atual
    ordem = sorted(todos)[-meses:]
    # Só o mês corrente precisa dos ids; os anteriores guardam só as contagens, com os 40 requisitos mais pedidos.
    saida = {}
    for m in ordem:
        d = dict(todos[m])
        if m != mes:
            d.pop("ids", None)
            d["requisitos"] = dict(sorted(d.get("requisitos", {}).items(), key=lambda x: -x[1])[:40])
        saida[m] = d
    return {"atualizado": hoje.isoformat(timespec="minutes"), "meses": saida}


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
    latam = buscar_jobicy(cfg)
    if latam:
        fontes.append("Jobicy")
        vagas += latam
    for nome, buscar in (("Get on Board", buscar_getonboard), ("Gupy", buscar_gupy), ("InHire", buscar_inhire), ("We Work Remotely", buscar_wwr)):
        achadas = buscar(cfg)
        if achadas:
            fontes.append(nome)
            vagas += achadas
    comunidade = buscar_github(cfg, os.environ.get("GITHUB_TOKEN", "").strip())
    if comunidade:
        fontes.append("GitHub")
        vagas += comunidade
    resultado = juntar(vagas, cfg.get("maximo_total", 200))
    for v in resultado:
        v["prazo"] = prazo_do_texto(f"{v['titulo']}\n{v['descricao']}")
    anteriores, ids_anteriores = {}, set()
    if SAIDA.exists():
        try:
            lista_anterior = json.loads(SAIDA.read_text(encoding="utf-8")).get("vagas", [])
            anteriores = {v["id"]: v["ia"] for v in lista_anterior if v.get("ia")}
            ids_anteriores = {v["id"] for v in lista_anterior if v.get("id")}
        except (json.JSONDecodeError, KeyError):
            anteriores = {}
    lidas = ler_com_ia(resultado, cfg, anteriores)
    print(f"IA: {lidas} vagas novas lidas; {sum(1 for v in resultado if v.get('ia'))} com leitura no total")
    editais = buscar_editais(cfg)
    if editais:
        fontes.append("Google Notícias")
    diarios = buscar_diarios(cfg)
    if diarios:
        fontes.append("Querido Diário")
        editais = sorted(diarios + editais, key=lambda e: e["publicada"], reverse=True)[: cfg.get("maximo_editais", 80) + len(diarios)]
    if not resultado and not editais and SAIDA.exists():
        print("Nenhuma vaga nova encontrada: mantendo a lista anterior.")
        return 0
    try:
        anterior_mercado = json.loads(MERCADO.read_text(encoding="utf-8")) if MERCADO.exists() else {}
    except json.JSONDecodeError:
        anterior_mercado = {}
    MERCADO.write_text(json.dumps(atualizar_mercado(resultado, anterior_mercado, datetime.now(timezone.utc)), ensure_ascii=False, indent=1), encoding="utf-8")
    SAIDA.write_text(json.dumps({
        "atualizado": datetime.now(timezone.utc).isoformat(timespec="minutes"),
        "fontes": fontes,
        "termos": cfg["termos"],
        "vagas": resultado,
        "editais": editais,
    }, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{len(resultado)} vagas e {len(editais)} editais salvos em {SAIDA.name}")
    agora = datetime.now(timezone.utc)
    RSS.write_text(montar_rss(resultado, agora), encoding="utf-8")
    # Só avisa quando há uma lista anterior para comparar, e só no robô do GitHub (não em testes locais).
    novas = [v for v in resultado if v["id"] not in ids_anteriores]
    if ids_anteriores and os.environ.get("GITHUB_ACTIONS") == "true":
        avisar_ntfy(cfg, novas)
    return 0


if __name__ == "__main__":
    sys.exit(main())
