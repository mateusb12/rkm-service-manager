import pytest
from sqlalchemy import select

from app import app, create_app
from features.auth.model import AuthSession, User
from features.auth.repository import auth_database, password_hash, session, verify_password


@pytest.fixture
def auth_client(tmp_path, monkeypatch):
    database_path = tmp_path / "auth.db"
    monkeypatch.setitem(app.config, "DB_PATH", str(database_path))
    monkeypatch.setitem(app.config, "DATABASE_URL", "")
    monkeypatch.setitem(app.config, "APP_ENV", "development")
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.setenv("AUTH_JWT_SECRET", "test-secret-with-at-least-32-bytes")
    monkeypatch.setenv("DUMMY_PASSWORD_PCP", "Rkm@123456")
    with app.app_context():
        auth_database.create_schema()
        auth_database.seed_users()
    return app.test_client()


def login(client, email="pcp@rkm.com.br", password="Rkm@123456"):
    return client.post(
        "/auth/login",
        json={"email": email, "password": password},
        headers={"X-Auth-Transport": "bearer"},
    )


def test_auth_contract(auth_client, subtests):
    with subtests.test(msg="1.1 usuário autenticado deve completar login, refresh e logout"):
        login_response = login(auth_client)
        assert login_response.status_code == 200
        tokens = login_response.json
        assert tokens["user"]["role"] == "pcp"
        assert tokens["accessToken"]
        assert tokens["refreshToken"]

        me_response = auth_client.get(
            "/auth/me",
            headers={"Authorization": f"Bearer {tokens['accessToken']}"},
        )
        assert me_response.status_code == 200
        assert me_response.json["email"] == "pcp@rkm.com.br"

        refresh_response = auth_client.post(
            "/auth/refresh",
            headers={"X-Refresh-Token": tokens["refreshToken"]},
        )
        assert refresh_response.status_code == 200
        assert refresh_response.json["refreshToken"] != tokens["refreshToken"]

        reused_response = auth_client.post(
            "/auth/refresh",
            headers={"X-Refresh-Token": tokens["refreshToken"]},
        )
        assert reused_response.status_code == 401
        assert reused_response.json["error"] == "refresh_expired"

        logout_response = auth_client.post(
            "/auth/logout",
            headers={"Authorization": f"Bearer {refresh_response.json['accessToken']}"},
        )
        assert logout_response.status_code == 200

        after_logout_response = auth_client.get(
            "/auth/me",
            headers={"Authorization": f"Bearer {refresh_response.json['accessToken']}"},
        )
        assert after_logout_response.status_code == 401

    with subtests.test(msg="1.2 credenciais inválidas devem ser rejeitadas"):
        response = auth_client.post(
            "/auth/login",
            json={"email": "pcp@rkm.com.br", "password": "wrong"},
        )
        assert response.status_code == 401
        assert response.json == {"error": "invalid_credentials"}

    with subtests.test(msg="1.3 usuários não autenticados devem ser barrados de rotas protegidas"):
        unauthenticated_response = auth_client.get("/auth/active-users")
        assert unauthenticated_response.status_code == 401

        authenticated_response = auth_client.get(
            "/auth/active-users",
            headers={"Authorization": f"Bearer {login(auth_client).json['accessToken']}"},
        )
        assert authenticated_response.status_code == 200
        assert len(authenticated_response.json) == 4

    with subtests.test(msg="1.4 PCP e admin devem poder gerenciar usuários"):
        pcp_tokens = login(auth_client)
        pcp_listed_response = auth_client.get(
            "/admin/users",
            headers={"Authorization": f"Bearer {pcp_tokens.json['accessToken']}"},
        )
        assert pcp_listed_response.status_code == 200

        admin_tokens = login(auth_client, "admin@rkm.com.br")
        admin_headers = {"Authorization": f"Bearer {admin_tokens.json['accessToken']}"}
        listed_response = auth_client.get("/admin/users", headers=admin_headers)
        assert listed_response.status_code == 200
        assert len(listed_response.json) == 4

        created_response = auth_client.post(
            "/admin/users",
            headers=admin_headers,
            json={
                "name": "Usuário Teste",
                "email": "teste@rkm.com.br",
                "role": "commercial",
                "password": "Senha@123",
            },
        )
        assert created_response.status_code == 201
        user_id = created_response.json["id"]

        created_login_response = login(auth_client, "teste@rkm.com.br", "Senha@123")
        assert created_login_response.status_code == 200
        created_access_token = created_login_response.json["accessToken"]

        fetched_response = auth_client.get(
            f"/admin/users/{user_id}", headers=admin_headers
        )
        assert fetched_response.status_code == 200
        assert fetched_response.json["email"] == "teste@rkm.com.br"

        updated_response = auth_client.patch(
            f"/admin/users/{user_id}",
            headers=admin_headers,
            json={"name": "Usuário Atualizado", "role": "mechanic", "bench": "Mecânico A"},
        )
        assert updated_response.status_code == 200
        assert updated_response.json["name"] == "Usuário Atualizado"

        active_delete_response = auth_client.delete(
            f"/admin/users/{user_id}/permanent", headers=admin_headers
        )
        assert active_delete_response.status_code == 409

        deactivated_response = auth_client.delete(
            f"/admin/users/{user_id}", headers=admin_headers
        )
        assert deactivated_response.status_code == 200
        assert deactivated_response.json["active"] is False

        deleted_response = auth_client.delete(
            f"/admin/users/{user_id}/permanent", headers=admin_headers
        )
        assert deleted_response.status_code == 204

        with app.app_context():
            database = session()
            try:
                assert database.get(User, user_id) is None
                assert database.scalar(
                    select(AuthSession).where(AuthSession.user_id == user_id)
                ) is None
            finally:
                database.close()

        deleted_session_response = auth_client.get(
            "/auth/me",
            headers={"Authorization": f"Bearer {created_access_token}"},
        )
        assert deleted_session_response.status_code == 401

    with subtests.test(msg="1.5 hash de senha deve seguir contrato Argon2id do Go"):
        encoded_password = password_hash("Rkm@123456")
        assert encoded_password.startswith("argon2id$v=19$m=65536,t=3,p=2$")
        assert verify_password(encoded_password, "Rkm@123456")
        assert not verify_password(encoded_password, "wrong")

    with subtests.test(msg="1.6 tabelas de auth devem estar disponíveis pelo ORM"):
        response = login(auth_client, "admin@rkm.com.br")
        assert response.status_code == 200

        with app.app_context():
            database = session()
            try:
                assert database.scalar(select(User).where(User.email == "admin@rkm.com.br"))
                assert database.scalar(select(AuthSession))
            finally:
                database.close()

    with subtests.test(msg="1.8 token Bearer inválido deve ser rejeitado"):
        response = auth_client.get(
            "/auth/me", headers={"Authorization": "Bearer invalid-token"}
        )
        assert response.status_code == 401

    with subtests.test(msg="1.9 usuário desativado não deve conseguir fazer login"):
        admin_response = login(auth_client, "admin@rkm.com.br")
        user_response = auth_client.post(
            "/admin/users",
            headers={"Authorization": f"Bearer {admin_response.json['accessToken']}"},
            json={
                "name": "Desativado",
                "email": "desativado@rkm.com.br",
                "role": "mechanic",
                "bench": "Mecânico A",
                "password": "Senha@123",
            },
        )
        user_id = user_response.json["id"]
        auth_client.delete(
            f"/admin/users/{user_id}",
            headers={"Authorization": f"Bearer {admin_response.json['accessToken']}"},
        )
        response = login(auth_client, "desativado@rkm.com.br", "Senha@123")
        assert response.status_code == 401

    with subtests.test(msg="1.10 credenciais de desenvolvimento devem sumir em produção"):
        production_app = create_app(
            {"APP_ENV": "production", "AUTH_JWT_SECRET": "production-secret"}
        )
        response = production_app.test_client().get("/auth/dev-credentials")
        assert response.status_code == 404

    with subtests.test(msg="1.11 segredo JWT deve ser obrigatório em produção"):
        with pytest.raises(RuntimeError, match="AUTH_JWT_SECRET"):
            create_app({"APP_ENV": "production", "AUTH_JWT_SECRET": ""})

    with subtests.test(msg="1.12 métodos HTTP inválidos devem seguir contrato do Go"):
        response = auth_client.get("/auth/login")
        assert response.status_code == 405
        assert response.json == {"error": "method_not_allowed"}


def test_dev_credentials_include_supervisor_profiles(auth_client):
    response = auth_client.get("/auth/dev-credentials")

    assert response.status_code == 200
    profiles = {credential["role"]: credential for credential in response.json}
    assert profiles["workshop_supervisor"]["email"] == "raimundo@rkm.com.br"
    assert profiles["workshop_supervisor"]["label"] == "Supervisor de Oficina"
    assert profiles["commercial_supervisor"]["email"] == "comercial@rkmhidro.com.br"
    assert profiles["commercial_supervisor"]["label"] == "Supervisor Comercial"


def test_role_access_rules_endpoint_returns_backend_profiles(auth_client):
    admin_tokens = login(auth_client, "admin@rkm.com.br")
    headers = {"Authorization": f"Bearer {admin_tokens.json['accessToken']}"}

    response = auth_client.get("/admin/roles/permissions", headers=headers)

    assert response.status_code == 200
    assert [role["key"] for role in response.json] == [
        "admin",
        "pcp",
        "workshop_supervisor",
        "commercial_supervisor",
        "mechanic",
        "commercial",
    ]
    by_key = {role["key"]: role for role in response.json}
    assert by_key["admin"]["permissions"] == ["*"]
    assert by_key["admin"]["label"] == "Administrador"
    assert by_key["commercial_supervisor"]["label"] == "Supervisor Comercial"
    assert by_key["commercial_supervisor"]["permissions"] == by_key["admin"]["permissions"]
    assert by_key["commercial_supervisor"]["capabilities"] == by_key["admin"]["capabilities"]
    for role_key in ("mechanic", "commercial"):
        assert "*" not in by_key[role_key]["permissions"]
        assert "users.manage" not in by_key[role_key]["permissions"]
        assert "ui.users" not in by_key[role_key]["capabilities"]
    for role_key in ("pcp", "workshop_supervisor"):
        assert "users.manage" in by_key[role_key]["permissions"]
        assert "ui.users" in by_key[role_key]["capabilities"]
    assert "service.create" not in by_key["mechanic"]["permissions"]
    assert "clients.manage" not in by_key["commercial"]["permissions"]
    assert "service.delete" not in by_key["mechanic"]["permissions"]
    assert "service.delete" not in by_key["commercial"]["permissions"]

    mechanic_tokens = login(auth_client, "mecanico@rkm.com.br")
    denied = auth_client.get(
        "/admin/roles/permissions",
        headers={"Authorization": f"Bearer {mechanic_tokens.json['accessToken']}"},
    )
    assert denied.status_code == 403

    commercial_tokens = login(auth_client, "comercial@rkm.com.br")
    denied = auth_client.get(
        "/admin/roles/permissions",
        headers={"Authorization": f"Bearer {commercial_tokens.json['accessToken']}"},
    )
    assert denied.status_code == 403


def test_commercial_supervisor_can_manage_users_and_reset_password(auth_client):
    admin_tokens = login(auth_client, "admin@rkm.com.br")
    admin_headers = {"Authorization": f"Bearer {admin_tokens.json['accessToken']}"}
    supervisor = auth_client.post(
        "/admin/users",
        headers=admin_headers,
        json={
            "name": "Supervisor Comercial",
            "email": "supervisor.comercial@rkm.com.br",
            "role": "commercial_supervisor",
            "password": "Senha@123",
        },
    )
    assert supervisor.status_code == 201

    supervisor_tokens = login(auth_client, "supervisor.comercial@rkm.com.br", "Senha@123")
    supervisor_headers = {"Authorization": f"Bearer {supervisor_tokens.json['accessToken']}"}
    assert auth_client.get("/admin/users", headers=supervisor_headers).status_code == 200

    created = auth_client.post(
        "/admin/users",
        headers=supervisor_headers,
        json={
            "name": "Usuário Gerenciado",
            "email": "gerenciado@rkm.com.br",
            "role": "commercial",
            "password": "Senha@123",
        },
    )
    assert created.status_code == 201

    updated = auth_client.patch(
        f"/admin/users/{created.json['id']}",
        headers=supervisor_headers,
        json={"password": "NovaSenha@123"},
    )
    assert updated.status_code == 200
    assert login(auth_client, "gerenciado@rkm.com.br", "Senha@123").status_code == 401
    assert login(auth_client, "gerenciado@rkm.com.br", "NovaSenha@123").status_code == 200


def test_workshop_supervisor_manages_users_except_privileged_roles(auth_client):
    admin_tokens = login(auth_client, "admin@rkm.com.br")
    supervisor = auth_client.post(
        "/admin/users",
        headers={"Authorization": f"Bearer {admin_tokens.json['accessToken']}"},
        json={
            "name": "Raimundo",
            "email": "raimundo@rkm.com.br",
            "role": "workshop_supervisor",
            "password": "Senha@123",
        },
    )
    assert supervisor.status_code == 201
    tokens = login(auth_client, "raimundo@rkm.com.br", "Senha@123")
    headers = {"Authorization": f"Bearer {tokens.json['accessToken']}"}
    listed = auth_client.get("/admin/users", headers=headers)
    assert listed.status_code == 200
    ids = {user["role"]: user["id"] for user in listed.json}

    payload = {"name": "Novo", "email": "novo@rkm.com.br", "password": "Senha@123"}
    for role in ("admin", "commercial_supervisor", "pcp"):
        denied = auth_client.post("/admin/users", headers=headers, json={**payload, "role": role})
        assert denied.status_code == 403
    created = auth_client.post("/admin/users", headers=headers, json={**payload, "role": "commercial"})
    assert created.status_code == 201
    created_url = f"/admin/users/{created.json['id']}"
    assert auth_client.patch(created_url, headers=headers, json={"role": "admin"}).status_code == 403
    assert auth_client.patch(created_url, headers=headers, json={"name": "Editado"}).status_code == 200

    admin_url = f"/admin/users/{ids['admin']}"
    assert auth_client.patch(admin_url, headers=headers, json={"password": "Invadida@123"}).status_code == 403
    assert auth_client.delete(admin_url, headers=headers).status_code == 403
    assert auth_client.delete(f"{admin_url}/permanent", headers=headers).status_code == 403


@pytest.mark.parametrize("role", ["admin", "commercial_supervisor"])
def test_pcp_cannot_touch_admin_accounts(auth_client, role):
    admin_tokens = login(auth_client, "admin@rkm.com.br")
    target = auth_client.post(
        "/admin/users",
        headers={"Authorization": f"Bearer {admin_tokens.json['accessToken']}"},
        json={"name": "Alvo", "email": "alvo@rkm.com.br", "role": role, "password": "Senha@123"},
    )
    assert target.status_code == 201
    url = f"/admin/users/{target.json['id']}"
    pcp_tokens = login(auth_client)
    headers = {"Authorization": f"Bearer {pcp_tokens.json['accessToken']}"}

    assert auth_client.patch(url, headers=headers, json={"password": "Invadida@123"}).status_code == 403
    assert auth_client.patch(url, headers=headers, json={"role": "mechanic", "bench": "Mecânico A"}).status_code == 403
    assert auth_client.delete(url, headers=headers).status_code == 403
    assert auth_client.delete(f"{url}/permanent", headers=headers).status_code == 403
    assert login(auth_client, "alvo@rkm.com.br", "Senha@123").status_code == 200


def test_commercial_supervisor_cannot_touch_or_grant_admin(auth_client):
    admin_tokens = login(auth_client, "admin@rkm.com.br")
    admin_headers = {"Authorization": f"Bearer {admin_tokens.json['accessToken']}"}
    payload = {"name": "Supervisor", "email": "sup@rkm.com.br", "password": "Senha@123"}
    supervisor = auth_client.post(
        "/admin/users", headers=admin_headers, json={**payload, "role": "commercial_supervisor"}
    )
    assert supervisor.status_code == 201
    tokens = login(auth_client, "sup@rkm.com.br", "Senha@123")
    headers = {"Authorization": f"Bearer {tokens.json['accessToken']}"}
    admin_url = f"/admin/users/{admin_tokens.json['user']['id']}"

    assert auth_client.patch(admin_url, headers=headers, json={"password": "Invadida@123"}).status_code == 403
    assert auth_client.delete(admin_url, headers=headers).status_code == 403
    assert auth_client.delete(f"{admin_url}/permanent", headers=headers).status_code == 403

    new_user = {**payload, "email": "novo@rkm.com.br"}
    assert auth_client.post("/admin/users", headers=headers, json={**new_user, "role": "admin"}).status_code == 403
    created = auth_client.post("/admin/users", headers=headers, json={**new_user, "role": "pcp"})
    assert created.status_code == 201
    promoted = auth_client.patch(
        f"/admin/users/{created.json['id']}", headers=headers, json={"role": "admin"}
    )
    assert promoted.status_code == 403
