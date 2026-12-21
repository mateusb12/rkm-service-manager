from app import app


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
