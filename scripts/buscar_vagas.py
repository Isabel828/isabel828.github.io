"""Busca vagas do dia e salva em comparador/vagas-do-dia.json para o app Vaga x Currículo.

Fontes:
- Adzuna (vagas do Brasil): precisa de ADZUNA_APP_ID e ADZUNA_APP_KEY nos segredos do repositório.
  Sem elas, essa fonte é pulada.
- Remotive (vagas remotas de tecnologia, sem chave): a Remotive pede poucas chamadas por dia
  e um link de volta para a vaga original, que o app mostra em cada vaga.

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
import urllib.parse
import urllib.request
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
    remotas = buscar_remotive(cfg)
    if remotas:
        fontes.append("Remotive")
        vagas += remotas
    resultado = juntar(vagas, cfg.get("maximo_total", 200))
    if not resultado and SAIDA.exists():
        print("Nenhuma vaga nova encontrada: mantendo a lista anterior.")
        return 0
    SAIDA.write_text(json.dumps({
        "atualizado": datetime.now(timezone.utc).isoformat(timespec="minutes"),
        "fontes": fontes,
        "termos": cfg["termos"],
        "vagas": resultado,
    }, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{len(resultado)} vagas salvas em {SAIDA.name}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
