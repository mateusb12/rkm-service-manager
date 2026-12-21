"""Consulta no Coolify o estado do deploy mais recente desta instância."""

from __future__ import annotations

import json
import logging
import os
import re
import time
import urllib.request
from functools import lru_cache
from urllib.parse import quote

try:
    from .. import version
except ImportError:
    import version

LOGGER = logging.getLogger(__name__)
CACHE_SECONDS = 2
BRANCH_CACHE_SECONDS = 600
# Deploys cancelados ou ignorados não mudam a instância: vale o anterior a eles.
STATES = {
    "queued": "publishing",
    "in_progress": "publishing",
    "finished": "completed",
    "failed": "failed",
}


def _fetch(base_url: str, token: str, path: str) -> dict:
    request = urllib.request.Request(
        f"{base_url}/api/v1{path}",
        headers={
            "Accept": "application/json",
            "Authorization": f"Bearer {token}",
            "User-Agent": "deployment-status",
        },
    )
    with urllib.request.urlopen(request, timeout=3) as response:
        return json.load(response)


@lru_cache(maxsize=1)
def _fetch_branch(base_url: str, token: str, application_uuid: str, _cache_window: int) -> str:
    return _fetch(base_url, token, f"/applications/{application_uuid}")["git_branch"] or version.UNKNOWN


def _commit_details(base_url: str, token: str, application_uuid: str, deployment: dict) -> dict[str, str]:
    """Branch, data e título são complementares: a falta deles não invalida o estado."""

    now = time.time()
    try:
        branch = _fetch_branch(base_url, token, application_uuid, int(now // BRANCH_CACHE_SECONDS))
    except (OSError, ValueError, KeyError, TypeError):
        branch = version.UNKNOWN
    commit = deployment["commit"]
    date, title = version._github_metadata(commit, int(now // version.GITHUB_CACHE_SECONDS))
    if title == version.UNKNOWN:
        title = (deployment.get("commit_message") or version.UNKNOWN).split("\n")[0]
    return {"commit": commit[:7], "branch": branch, "date": date, "title": title}


def _last_log(deployment: dict) -> str:
    """Última mensagem do próprio Coolify; a rota é pública, então comandos, saídas ocultas e avisos ficam de fora."""

    try:
        # Sem a permissão read:sensitive no token, o Coolify omite os logs.
        for entry in reversed(json.loads(deployment.get("logs") or "[]")):
            line = (entry.get("output") or "").strip().split("\n")[0]
            visible = entry.get("hidden") is False and not entry.get("command")
            if visible and entry.get("type") == "stdout" and line.strip("-"):
                return line[:160]
    except (ValueError, TypeError, AttributeError):
        pass
    return ""


@lru_cache(maxsize=1)
def _deployment_status(base_url: str, token: str, application_uuid: str, _cache_window: int) -> dict[str, str]:
    """A rota é pública; o cache evita repassar cada acesso ao Coolify, inclusive em falhas."""

    application_uuid = quote(application_uuid, safe="")
    try:
        history = _fetch(base_url, token, f"/deployments/applications/{application_uuid}?take=10")
        for deployment in history["deployments"]:
            state = STATES.get(deployment["status"])
            if not state or deployment.get("pull_request_id"):
                continue
            status = {"state": state}
            if state == "publishing" and (log := _last_log(deployment)):
                status["log"] = log
            # Deploys manuais podem começar com "HEAD" até o Coolify resolver o commit.
            commit = deployment.get("commit") or ""
            if re.fullmatch(r"[0-9a-f]{7,40}", commit):
                status |= _commit_details(base_url, token, application_uuid, deployment)
            published_at = deployment.get("finished_at") or deployment.get("created_at")
            if published_at:
                status["publishedAt"] = published_at
            return status
    except (OSError, ValueError, KeyError, TypeError, AttributeError) as error:
        LOGGER.warning("Falha ao consultar o deploy no Coolify: %s", error)
    return {"state": "unknown"}


def current_deployment() -> dict[str, str]:
    base_url = os.getenv("RKM_COOLIFY_API_URL", "").strip().rstrip("/")
    token = os.getenv("RKM_COOLIFY_API_TOKEN", "").strip()
    # O Coolify injeta COOLIFY_RESOURCE_UUID no container.
    application_uuid = os.getenv("COOLIFY_RESOURCE_UUID", "").strip().strip('"')
    if not (base_url and token and application_uuid):
        return {"state": "unknown"}
    return _deployment_status(base_url, token, application_uuid, int(time.time() // CACHE_SECONDS))
