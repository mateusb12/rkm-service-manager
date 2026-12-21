import json

from app import app
from features.deployment_status import _deployment_status, _fetch_branch


app.config.update(TESTING=True)


def client():
    return app.test_client()


def test_http_contract(subtests):
    with subtests.test(msg="0.1 health check deve responder OK e identificar a requisição"):
        response = client().get("/health")

        assert response.status_code == 200
        assert response.json["status"] == "ok"
        assert response.headers["X-Request-ID"]

    with subtests.test(msg="0.2 X-Request-ID recebido deve ser propagado"):
        response = client().get(
            "/health", headers={"X-Request-ID": "test-request"}
        )

        assert response.headers["X-Request-ID"] == "test-request"

    with subtests.test(msg="0.3 origem do frontend deve receber cabeçalho CORS"):
        response = client().get(
            "/health", headers={"Origin": "http://localhost:5173"}
        )

        assert response.headers["Access-Control-Allow-Origin"] == "http://localhost:5173"

    with subtests.test(msg="0.4 rota inexistente deve usar contrato JSON de erro"):
        response = client().get("/does-not-exist")

        assert response.status_code == 404
        assert response.json["error"]["code"] == 404
        assert response.json["request_id"]


def test_version_uses_deployed_commit(monkeypatch):
    monkeypatch.setenv("SOURCE_COMMIT", "256ca68" + "0" * 33)
    monkeypatch.setenv("COOLIFY_BRANCH", "versions/v1")
    monkeypatch.setattr(
        "version._github_metadata",
        lambda commit, window: ("2026-12-21T21:11:31Z", "feat: exemplo"),
    )

    assert client().get("/health/version").json == {
        "commit": "256ca68",
        "branch": "versions/v1",
        "date": "2026-12-21T21:11:31Z",
        "title": "feat: exemplo",
    }


def test_version_reads_local_git(monkeypatch, tmp_path):
    commit = "a" * 40
    (tmp_path / "logs").mkdir()
    (tmp_path / "HEAD").write_text("ref: refs/heads/versions/v1\n")
    (tmp_path / "logs" / "HEAD").write_text(
        f"{'0' * 40} {commit} Dev <dev@example.com> 0 -0300\tcommit: feat: local\n"
    )
    monkeypatch.delenv("SOURCE_COMMIT", raising=False)
    monkeypatch.setattr("version.GIT_DIRECTORIES", (tmp_path,))

    assert client().get("/health/version").json == {
        "commit": "aaaaaaa",
        "branch": "versions/v1",
        "date": "1970-01-01T00:00:00+00:00",
        "title": "feat: local",
    }


def test_deployment_status_comes_from_coolify(monkeypatch, subtests):
    monkeypatch.setenv("RKM_COOLIFY_API_URL", "https://coolify.example.com/")
    monkeypatch.setenv("RKM_COOLIFY_API_TOKEN", "token")
    monkeypatch.setenv("COOLIFY_RESOURCE_UUID", "app-uuid")
    monkeypatch.setattr(
        "version._github_metadata",
        lambda commit, window: ("2026-12-21T18:59:00Z", "feat: exemplo"),
    )

    def status(*deployments):
        _deployment_status.cache_clear()
        _fetch_branch.cache_clear()
        monkeypatch.setattr(
            "features.deployment_status._fetch",
            lambda base_url, token, path: {
                "deployments": list(deployments),
                "git_branch": "versions/v1",
            },
        )
        return client().get("/health/deployment").json

    finished = {
        "status": "finished",
        "commit": "a" * 40,
        "created_at": "2026-12-21T19:00:00Z",
        "finished_at": "2026-12-21T19:01:00Z",
    }
    completed = {
        "state": "completed",
        "commit": "aaaaaaa",
        "branch": "versions/v1",
        "date": "2026-12-21T18:59:00Z",
        "title": "feat: exemplo",
        "publishedAt": "2026-12-21T19:01:00Z",
    }

    with subtests.test(msg="deploy em andamento prevalece sobre o anterior"):
        running = {"status": "in_progress", "commit": "HEAD", "created_at": "2026-12-21T20:00:00Z"}
        assert status(running, finished) == {
            "state": "publishing",
            "publishedAt": "2026-12-21T20:00:00Z",
        }

    with subtests.test(msg="publicação mostra a última linha visível do log"):
        logs = [
            {"type": "stdout", "hidden": False, "command": None, "output": "Removing old containers."},
            {"type": "stdout", "hidden": False, "command": None, "output": "----------"},
            {"type": "stdout", "hidden": True, "command": "docker build", "output": "segredo"},
            {"type": "stderr", "hidden": False, "command": None, "output": "segredo"},
        ]
        assert (
            status({"status": "in_progress", "logs": json.dumps(logs)})["log"]
            == "Removing old containers."
        )
        assert "log" not in status({**finished, "logs": json.dumps(logs)})

    with subtests.test(msg="cancelados e previews de PR são ignorados"):
        assert (
            status(
                {"status": "cancelled-by-user"},
                {"status": "failed", "pull_request_id": 7},
                finished,
            )
            == completed
        )

    with subtests.test(msg="falha do deploy é informada"):
        assert status({"status": "failed"}, finished) == {"state": "failed"}

    with subtests.test(msg="resposta inválida do Coolify vira estado desconhecido"):
        assert status({}) == {"state": "unknown"}

    with subtests.test(msg="sem configuração o estado é desconhecido"):
        monkeypatch.delenv("RKM_COOLIFY_API_TOKEN")
        assert status(finished) == {"state": "unknown"}
