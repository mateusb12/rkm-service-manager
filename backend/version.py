"""Identifica o commit e a branch em execução."""

from __future__ import annotations

import json
import os
import re
import time
import urllib.request
from datetime import datetime, timezone
from functools import lru_cache
from pathlib import Path

UNKNOWN = "unknown"
GITHUB_COMMIT_URL = "https://api.github.com/repos/mateusb12/rkm-service-manager/commits/"
GITHUB_CACHE_SECONDS = 600
# No container o .git é montado em /app; fora dele fica na raiz do repositório.
GIT_DIRECTORIES = (
    Path(__file__).resolve().parent / ".git",
    Path(__file__).resolve().parent.parent / ".git",
)


@lru_cache(maxsize=4)
def _github_metadata(commit: str, _cache_window: int) -> tuple[str, str]:
    """Busca data e título; falhas também ficam em cache até a próxima janela."""

    request = urllib.request.Request(
        GITHUB_COMMIT_URL + commit,
        headers={
            "Accept": "application/vnd.github+json",
            "User-Agent": "rkm-service-manager",
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=3) as response:
            details = json.load(response)["commit"]
        return details["committer"]["date"], details["message"].split("\n")[0]
    except (OSError, ValueError, KeyError, TypeError):
        return UNKNOWN, UNKNOWN


def _local_version() -> tuple[str, str, str, str]:
    """Lê commit, branch, data e título do .git, sem precisar do binário git."""

    for directory in GIT_DIRECTORIES:
        try:
            head = (directory / "HEAD").read_text().strip()
            entries = (directory / "logs" / "HEAD").read_text().splitlines()
            commit = entries[-1].split()[1]
        except (OSError, IndexError):
            continue

        branch = head.removeprefix("ref: refs/heads/") if head.startswith("ref: ") else UNKNOWN
        # O reflog só tem a data do commit nas entradas "commit"; checkout e pull caem no GitHub.
        for entry in reversed(entries):
            details, _, action = entry.partition("\t")
            if details.split()[1:2] == [commit] and action.startswith("commit"):
                timestamp = int(details.split()[-2])
                date = datetime.fromtimestamp(timestamp, timezone.utc).isoformat()
                return commit, branch, date, action.partition(": ")[2]
        return commit, branch, UNKNOWN, UNKNOWN
    return UNKNOWN, UNKNOWN, UNKNOWN, UNKNOWN


def current_version() -> dict[str, str]:
    # O Coolify injeta SOURCE_COMMIT e COOLIFY_BRANCH no container a cada deploy.
    commit = os.getenv("SOURCE_COMMIT", "")
    if commit:
        branch = os.getenv("COOLIFY_BRANCH", "").strip('"') or UNKNOWN
        date = title = UNKNOWN
    else:
        commit, branch, date, title = _local_version()

    if date == UNKNOWN and re.fullmatch(r"[0-9a-f]{7,40}", commit):
        date, title = _github_metadata(commit, int(time.time() // GITHUB_CACHE_SECONDS))

    return {"commit": commit[:7], "branch": branch, "date": date, "title": title}
