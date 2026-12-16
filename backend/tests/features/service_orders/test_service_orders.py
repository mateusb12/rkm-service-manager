from datetime import datetime, timedelta, timezone

import pytest

from app import app
from features.auth.repository import auth_database
from features.clients.model import Client
from features.file_storage.model import File
from features.service_orders.model import ServiceOrder, ServiceOrderStageChange


@pytest.fixture
def service_orders_client(tmp_path, monkeypatch):
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.setitem(app.config, "DATABASE_URL", "")
    monkeypatch.setitem(app.config, "DB_PATH", str(tmp_path / "service-orders.db"))
    monkeypatch.setitem(app.config, "APP_ENV", "development")
    monkeypatch.setenv("AUTH_JWT_SECRET", "test-secret-with-at-least-32-bytes")
    with app.app_context():
        auth_database.create_schema()
        auth_database.seed_users()
        database = auth_database.session()
        database.add(Client(id=1, cnpj="10203040000150", razao_social="RKM HIDRAULICA LTDA", nome_fantasia="RKM HIDRAULICA"))
        database.commit()
        database.close()
    return app.test_client()


def login(client, email="mecanico@rkm.com.br"):
    response = client.post(
        "/auth/login",
        json={"email": email, "password": "Rkm@123456"},
        headers={"X-Auth-Transport": "bearer"},
    )
    return {"Authorization": f"Bearer {response.json['accessToken']}"}


def order_payload(order_number="20265584"):
    return {
        "orderNumber": order_number,
        "clientId": 1,
        "client": "RKM HIDRAULICA",
        "invoiceNumber": "NF-123",
        "status": "Aguardando desmontagem",
        "stage": "desmontagem",
        "photos": {"arrival": [{"id": "photo-1", "name": "nf.jpg"}]},
        "futureField": {"canChangeWithoutMigration": True},
    }


def create_service_order_as_admin(client, payload):
    return client.post(
        "/service-orders",
        headers=login(client, "admin@rkm.com.br"),
        json=payload,
    )


def test_service_order_persists_flexible_document(service_orders_client):
    headers = login(service_orders_client, "admin@rkm.com.br")
    create = service_orders_client.post(
        "/service-orders", headers=headers, json=order_payload()
    )

    assert create.status_code == 201
    assert create.json["id"] == "OS-20265584"
    assert create.json["futureField"]["canChangeWithoutMigration"] is True
    assert create.json["clientId"] == 1

    listed = service_orders_client.get("/service-orders", headers=headers)
    assert listed.status_code == 200
    assert listed.json[0]["invoiceNumber"] == "NF-123"

    fetched = service_orders_client.get("/service-orders/20265584", headers=headers)
    assert fetched.status_code == 200
    assert fetched.json["photos"]["arrival"][0]["id"] == "photo-1"


def test_update_never_downgrades_service_order_stage(service_orders_client):
    headers = login(service_orders_client, "admin@rkm.com.br")
    create = service_orders_client.post(
        "/service-orders",
        headers=headers,
        json={**order_payload("20265589"), "stage": "orcamento", "status": "Em orçamento"},
    )
    assert create.status_code == 201

    update_payload = {
        **create.json,
        "stage": "identificacao",
        "status": "Em identificação",
    }
    update = service_orders_client.put(
        "/service-orders/20265589",
        headers=headers,
        json=update_payload,
    )

    assert update.status_code == 200
    assert update.json["stage"] == "orcamento"
    assert update.json["status"] == "Em orçamento"

    with app.app_context():
        database = auth_database.session()
        try:
            order = database.get(ServiceOrder, "OS-20265589")
            assert order.stage == "orcamento"
            assert order.status == "Em orçamento"
            assert order.payload["stage"] == "orcamento"
            assert order.payload["status"] == "Em orçamento"
        finally:
            database.close()


def test_arrival_method_is_persisted_as_a_column(service_orders_client):
    create = create_service_order_as_admin(
        service_orders_client,
        {**order_payload("20265586"), "arrivalMethod": "coleta_cliente"},
    )

    assert create.status_code == 201
    assert create.json["arrivalMethod"] == "coleta_cliente"

    with app.app_context():
        database = auth_database.session()
        try:
            order = database.get(ServiceOrder, "OS-20265586")
            assert order.arrival_method.value == "coleta_cliente"
            assert order.client_id == 1
            assert "arrivalMethod" not in order.payload
            assert "client" not in order.payload
        finally:
            database.close()


def test_mechanic_receives_full_service_order_details(service_orders_client):
    checklist = [
        {
            "component": "Haste",
            "status": "Não conforme",
            "notes": "Veio quebrada",
        }
    ]
    photos = {
        "disassembly": [{"id": "foto-desmontagem"}],
        "disassemblyChecklist-0": [{"id": "foto-haste"}],
    }
    create = service_orders_client.post(
        "/service-orders",
        headers=login(service_orders_client, "admin@rkm.com.br"),
        json={**order_payload("20265588"), "disassemblyChecklist": checklist, "photos": photos},
    )

    assert create.status_code == 201

    fetched = service_orders_client.get(
        "/service-orders/20265588",
        headers=login(service_orders_client),
    )

    assert fetched.status_code == 200
    assert fetched.json["disassemblyChecklist"] == create.json["disassemblyChecklist"]
    assert fetched.json["photos"]["disassembly"] == photos["disassembly"]
    assert fetched.json["photos"]["disassemblyChecklist-0"] == photos["disassemblyChecklist-0"]


def test_service_order_links_invoice_file_by_foreign_key(service_orders_client):
    with app.app_context():
        database = auth_database.session()
        database.add(
            File(
                id="f-invoice-1",
                storage_key="files/invoice-1.png",
                original_name="nota-fiscal.png",
                content_type="image/png",
                size=128,
                etag="etag-1",
                uploaded_by_id="u2",
                uploaded_by_name="Mecanico RKM",
                uploaded_at=datetime.now(timezone.utc),
            )
        )
        database.commit()
        database.close()

    response = create_service_order_as_admin(
        service_orders_client,
        {**order_payload("20265587"), "invoiceFileId": "f-invoice-1"},
    )

    assert response.status_code == 201
    assert response.json["invoiceFileId"] == "f-invoice-1"
    assert response.json["invoiceFile"]["name"] == "nota-fiscal.png"

    with app.app_context():
        database = auth_database.session()
        try:
            order = database.get(ServiceOrder, "OS-20265587")
            assert order.invoice_file_id == "f-invoice-1"
            assert "invoiceFileId" not in order.payload
        finally:
            database.close()


def test_warranty_order_copies_intake_and_identity_and_resets_later_stages(service_orders_client):
    client = service_orders_client
    headers = login(client, "admin@rkm.com.br")
    year = datetime.now().year
    source_number = f"OS-LD.TC-{year}-900"
    photos = {
        "arrival": [{"id": "photo-arrival", "fileId": "arrival-file"}],
        "disassembly": [{"id": "photo-disassembly", "fileId": "disassembly-file"}],
    }
    source = client.post(
        "/service-orders",
        headers=headers,
        json={
            **order_payload(source_number),
            "orderType": "Cilindro hidráulico",
            "equipment": "RKM TESTE DE GARANTIA",
            "clientReference": "REF-578",
            "hydraulic": True,
            "pneumatic": False,
            "fluidApplication": "Óleo hidráulico",
            "equipmentLocation": "Linha de produção",
            "cylinderInternalDiameter": "80",
            "cylinderExternalDiameter": "50",
            "cylinderLength": "500",
            "cylinderStroke": "400",
            "cylinderRodDiameter": "40",
            "cylinderOptionalItems": ["Camisa", "Vedação"],
            "cylinderOptionalItemsOther": "",
            "invoiceNumber": "NF-GARANTIA",
            "expectedDeliveryDate": "2026-12-20",
            "urgent": True,
            "requester": "Solicitante",
            "openingDate": "2026-10-01",
            "receivedBy": "Recebedor",
            "seller": "Vendedor",
            "deliveredBy": "Entregador",
            "receivedAccessories": "Tampa e conexões",
            "shippingNotes": "Observação de recebimento",
            "arrivalMethod": "cliente_entregou",
            "stage": "entrega",
            "status": "Em entrega",
            "photos": photos,
            "disassemblyChecklist": [{"component": "Camisa", "status": "Não conforme", "diagnosis": "Riscada"}],
            "disassemblyNotes": "Dados que não devem seguir",
            "diagnosis": "Diagnóstico antigo",
            "workPerformed": "Reparo antigo",
            "testResult": "Teste antigo",
            "qualityApproved": True,
        },
    )
    assert source.status_code == 201

    with app.app_context():
        database = auth_database.session()
        try:
            database.add(
                ServiceOrderStageChange(
                    id="warranty-source-delivery",
                    service_order_id=source.json["id"],
                    from_stage="reparo",
                    to_stage="entrega",
                    changed_at=datetime.now(timezone.utc) - timedelta(days=2),
                    changed_by_id="u1",
                    changed_by_name="Admin RKM",
                )
            )
            database.commit()
        finally:
            database.close()

    created = client.post(
        f"/service-orders/{source.json['id']}/warranty",
        headers=headers,
        json={"customerReport": "  Vazamento após a entrega.  "},
    )

    assert created.status_code == 201
    warranty = created.json
    assert warranty["orderNumber"] == f"OS-LD.TC-{year}-901"
    assert warranty["previousOrderNumber"] == source.json["orderNumber"]
    assert warranty["equipment"] == "[GARANTIA] RKM TESTE DE GARANTIA"
    assert warranty["claimedDefect"] == "Vazamento após a entrega."
    assert warranty["stage"] == "desmontagem"
    assert warranty["status"] == "Em desmontagem"
    assert warranty["clientId"] == source.json["clientId"]
    assert warranty["arrivalMethod"] == "cliente_entregou"
    assert warranty["invoiceNumber"] == "NF-GARANTIA"
    assert warranty["clientReference"] == "REF-578"
    assert warranty["receivedBy"] == "Recebedor"
    assert warranty["receivedAccessories"] == "Tampa e conexões"
    assert warranty["cylinderOptionalItems"] == ["Camisa", "Vedação"]
    assert warranty["photos"] == photos
    assert warranty["disassemblyStartedAt"] == ""
    assert warranty["disassemblyComplete"] is False
    assert warranty["disassemblyNotes"] == ""
    assert warranty["disassemblyChecklist"] == [
        {
            "component": "Camisa",
            "status": "",
            "diagnosis": "",
            "solution": "",
            "firstAssessedAt": None,
            "confirmedAt": None,
            "confirmedBy": None,
            "budgetItem": "",
            "budgetItemId": None,
            "budgetUnit": "",
            "budgetUnitPriceCents": 0,
            "budgetQuantity": "",
            "stockReceived": False,
            "budgetItems": [],
        },
        {
            "component": "Vedação",
            "status": "",
            "diagnosis": "",
            "solution": "",
            "firstAssessedAt": None,
            "confirmedAt": None,
            "confirmedBy": None,
            "budgetItem": "",
            "budgetItemId": None,
            "budgetUnit": "",
            "budgetUnitPriceCents": 0,
            "budgetQuantity": "",
            "stockReceived": False,
            "budgetItems": [],
        },
    ]
    assert warranty["diagnosis"] == ""
    assert warranty["workPerformed"] == ""
    assert warranty["testResult"] == ""
    assert warranty["qualityApproved"] is False


def test_warranty_order_requires_customer_report(service_orders_client):
    client = service_orders_client
    headers = login(client, "admin@rkm.com.br")
    created = create_service_order_as_admin(client, order_payload("30997"))
    assert created.status_code == 201

    response = client.post(
        f"/service-orders/{created.json['id']}/warranty",
        headers=headers,
        json={"customerReport": "   "},
    )

    assert response.status_code == 400
    assert response.json["error"] == "warranty_report_required"


def test_stage_catalog_respects_role_permissions(service_orders_client):
    admin = service_orders_client.get(
        "/service-orders/stages", headers=login(service_orders_client, "admin@rkm.com.br")
    )
    pcp = service_orders_client.get(
        "/service-orders/stages",
        headers=login(service_orders_client, "pcp@rkm.com.br"),
    )
    mechanic = service_orders_client.get(
        "/service-orders/stages", headers=login(service_orders_client)
    )
    commercial = service_orders_client.get(
        "/service-orders/stages", headers=login(service_orders_client, "comercial@rkm.com.br")
    )
    assert all(response.status_code == 200 for response in (admin, pcp, mechanic, commercial))
    assert mechanic.json != admin.json
    assert commercial.json != admin.json


def test_service_order_updates_without_changing_identity(service_orders_client):
    headers = login(service_orders_client, "admin@rkm.com.br")
    assert service_orders_client.post(
        "/service-orders", headers=headers, json=order_payload()
    ).status_code == 201

    updated = service_orders_client.put(
        "/service-orders/OS-20265584",
        headers=headers,
        json={**order_payload(), "status": "Finalizado", "stage": "entrega"},
    )
    assert updated.status_code == 200
    assert updated.json["status"] == "Finalizado"
    assert updated.json["stage"] == "entrega"

    history = service_orders_client.get(
        f"/service-orders/{updated.json['id']}/stage-history", headers=headers
    )
    assert history.status_code == 200
    assert len(history.json) == 1
    assert history.json[0]["fromStage"] == "desmontagem"
    assert history.json[0]["toStage"] == "entrega"
    assert history.json[0]["changedBy"]["id"]
    assert history.json[0]["changedAt"]
    assert set(history.json[0]) == {"fromStage", "toStage", "changedAt", "changedBy"}

    conflict = service_orders_client.post(
        "/service-orders", headers=headers, json=order_payload()
    )
    assert conflict.status_code == 409


def test_commercial_does_not_have_admin_operational_access(service_orders_client):
    client = service_orders_client
    admin = login(client, "admin@rkm.com.br")
    commercial = login(client, "comercial@rkm.com.br")
    created = client.post(
        "/service-orders",
        headers=admin,
        json={
            **order_payload("20265586"),
            "orderType": "Acumulador",
            "stage": "orcamento",
            "status": "Em orçamento",
            "disassemblyChecklist": [
                {
                    "component": "Haste",
                    "status": "Não conforme",
                    "notes": "Desgaste confirmado",
                    "budgetItem": "",
                    "budgetQuantity": "",
                }
            ],
        },
    )
    assert created.status_code == 201

    denied_create = client.post(
        "/service-orders",
        headers=commercial,
        json=order_payload("20265585"),
    )
    assert denied_create.status_code == 403

    detail = client.get("/service-orders/20265586", headers=commercial)
    assert detail.status_code == 200
    denied_update = _put_order(client, commercial, detail.json)
    assert denied_update.status_code == 403


def test_pcp_receives_full_service_order_details(service_orders_client):
    create = create_service_order_as_admin(service_orders_client, order_payload())
    assert create.status_code == 201
    assert create.json["stage"] == "desmontagem"

    pcp_headers = login(service_orders_client, "pcp@rkm.com.br")
    listed = service_orders_client.get("/service-orders", headers=pcp_headers)
    assert listed.status_code == 200
    assert listed.json[0]["stage"] == "desmontagem"
    assert listed.json[0] == create.json

    details = service_orders_client.get(
        "/service-orders/OS-20265584", headers=pcp_headers
    )
    assert details.status_code == 200
    assert details.json["stage"] == "desmontagem"
    assert details.json == create.json


def test_mechanic_gets_order_data_without_budget_details(service_orders_client):
    create = create_service_order_as_admin(
        service_orders_client,
        {
            **order_payload("20265589"),
            "orderType": "Cilindro",
            "equipment": "Cilindro hidráulico",
            "cylinderInternalDiameter": "80",
            "cylinderExternalDiameter": "95",
            "cylinderLength": "500",
            "cylinderRodDiameter": "50",
            "cylinderOptionalItems": ["Articulação traseira", "Garfo"],
            "disassemblyNotes": "Abrir e registrar os componentes.",
            "diagnosis": "Informação restrita ao orçamento.",
        },
    )
    assert create.status_code == 201

    details = service_orders_client.get(
        "/service-orders/OS-20265589", headers=login(service_orders_client)
    )
    assert details.status_code == 200
    assert details.json["orderType"] == "Cilindro"
    assert details.json["equipment"] == "Cilindro hidráulico"
    assert details.json["cylinderInternalDiameter"] == "80"
    assert details.json["cylinderOptionalItems"] == ["Articulação traseira", "Garfo"]
    assert "serialNumber" not in details.json
    assert details.json["disassemblyNotes"] == "Abrir e registrar os componentes."
    assert "diagnosis" not in details.json


def test_mechanic_can_save_cylinder_dimensions_in_disassembly(service_orders_client):
    headers = login(service_orders_client)
    create = create_service_order_as_admin(
        service_orders_client,
        {**order_payload("20265590"), "orderType": "Cilindro"},
    )
    assert create.status_code == 201

    update = service_orders_client.put(
        "/service-orders/OS-20265590",
        headers=headers,
        json={
            **create.json,
            "stage": "desmontagem",
            "cylinderInternalDiameter": "80",
            "cylinderExternalDiameter": "95",
            "cylinderLength": "500",
            "cylinderStroke": "300",
            "cylinderRodDiameter": "50",
        },
    )

    assert update.status_code == 200
    assert update.json["stage"] == "desmontagem"
    assert update.json["cylinderStroke"] == "300"


def test_pcp_cannot_fill_cylinder_dimensions(service_orders_client):
    response = service_orders_client.post(
        "/service-orders",
        headers=login(service_orders_client, "pcp@rkm.com.br"),
        json={
            **order_payload("20265591"),
            "stage": "identificacao",
            "orderType": "Cilindro",
            "cylinderInternalDiameter": "80",
        },
    )

    assert response.status_code == 201
    assert response.json["cylinderInternalDiameter"] == "80"


def test_pcp_can_advance_service_order_through_all_stages(service_orders_client):
    headers = login(service_orders_client, "pcp@rkm.com.br")
    create = service_orders_client.post(
        "/service-orders",
        headers=headers,
        json={**order_payload("20265585"), "stage": "identificacao"},
    )

    assert create.status_code == 201
    assert create.json["stage"] == "identificacao"

    advance = service_orders_client.put(
        "/service-orders/OS-20265585",
        headers=headers,
        json={**order_payload("20265585"), "stage": "desmontagem"},
    )
    assert advance.status_code == 200
    assert advance.json["stage"] == "desmontagem"

    advanced = service_orders_client.put(
        "/service-orders/OS-20265585",
        headers=headers,
        json={**order_payload("20265585"), "stage": "orcamento"},
    )
    assert advanced.status_code == 200
    assert advanced.json["stage"] == "orcamento"


def test_mechanic_cannot_create_service_order(service_orders_client):
    response = service_orders_client.post(
        "/service-orders",
        headers=login(service_orders_client),
        json=order_payload("20265592"),
    )

    assert response.status_code == 403


def test_mechanic_cannot_delete_service_order(service_orders_client):
    created = create_service_order_as_admin(
        service_orders_client,
        order_payload("20265593"),
    )
    assert created.status_code == 201

    response = service_orders_client.delete(
        "/service-orders/OS-20265593",
        headers=login(service_orders_client),
    )

    assert response.status_code == 403


def test_pcp_can_update_receiving_and_workshop_data_on_advanced_order(service_orders_client):
    create = create_service_order_as_admin(
        service_orders_client,
        {
            **order_payload("20265588"),
            "disassemblyNotes": "Registrado pela oficina",
        },
    )
    assert create.status_code == 201

    with app.app_context():
        database = auth_database.session()
        database.add(
            File(
                id="f-invoice-pcp-1",
                storage_key="files/invoice-pcp-1.png",
                original_name="nota-pcp.png",
                content_type="image/png",
                size=128,
                etag="etag-pcp-1",
                uploaded_by_id="u4",
                uploaded_by_name="PCP RKM",
                uploaded_at=datetime.now(timezone.utc),
            )
        )
        database.commit()
        database.close()

    update = service_orders_client.put(
        "/service-orders/OS-20265588",
        headers=login(service_orders_client, "pcp@rkm.com.br"),
        json={
            **order_payload("20265588"),
            "stage": "identificacao",
            "invoiceFileId": "f-invoice-pcp-1",
            "invoiceNumber": "NF-PCP-1",
            "disassemblyNotes": "Tentativa indevida do PCP",
        },
    )

    assert update.status_code == 200
    assert update.json["stage"] == "desmontagem"
    assert update.json["invoiceFileId"] == "f-invoice-pcp-1"
    assert update.json["invoiceNumber"] == "NF-PCP-1"

    with app.app_context():
        database = auth_database.session()
        try:
            order = database.get(ServiceOrder, "OS-20265588")
            assert order.payload["disassemblyNotes"] == "Tentativa indevida do PCP"
        finally:
            database.close()


def _new_cylinder(client, headers, number="30991", components=None):
    selected = components or ["Haste", "Vedação"]
    response = create_service_order_as_admin(client, {
        **order_payload(number), "orderType": "Cilindro hidráulico",
        "cylinderOptionalItems": selected,
        "disassemblyChecklist": [{"component": name, "status": "", "notes": ""} for name in selected],
    })
    assert response.status_code == 201
    return response.json


def _put_order(client, headers, order, **changes):
    return client.put(f"/service-orders/{order['id']}", headers=headers, json={**order, **changes})


def _prepared(order):
    return {**order, "disassemblyOperator": "Mecânico RKM", "cylinderInternalDiameter": "80",
            "cylinderExternalDiameter": "95", "cylinderLength": "500", "cylinderStroke": "300",
            "cylinderRodDiameter": "50"}


def _repair_order(client, number, checklist_item=None):
    response = client.post(
        "/service-orders",
        headers=login(client, "admin@rkm.com.br"),
        json={
            **order_payload(number),
            "orderType": "Acumulador",
            "stage": "reparo",
            "status": "Em reparo",
            "disassemblyChecklist": [checklist_item or {
                    "component": "Haste",
                    "status": "Não conforme",
                    "budgetItem": "Usinagem da haste",
                    "budgetUnit": "h",
                    "budgetQuantity": "2",
                    "budgetUnitPriceCents": 5000,
                    "stockReceived": False,
                }],
        },
    )
    assert response.status_code == 201
    return response.json


def test_disassembly_start_requires_dimensions_and_is_server_owned(service_orders_client):
    client = service_orders_client
    headers = login(client)
    order = _new_cylinder(client, headers)
    assert not order.get("disassemblyStartedAt")
    rejected = _put_order(client, headers, order, disassemblyAction="start")
    assert rejected.status_code == 409
    assert rejected.json["error"] == "disassembly_preparation_incomplete"
    started = _put_order(client, headers, _prepared(order), disassemblyAction="start")
    assert started.status_code == 200
    assert started.json["disassemblyStartedAt"].endswith("+00:00")
    assert started.json["disassemblyTimingVersion"] == 1
    duplicate = _put_order(client, headers, started.json, disassemblyAction="start")
    assert duplicate.status_code == 409
    assert duplicate.json["error"] == "disassembly_already_started"


def test_disassembly_assessment_locks_result_and_allows_mechanic_budget_update(service_orders_client):
    client = service_orders_client
    headers = login(client)
    order = _new_cylinder(client, headers, "30992")
    before = _put_order(client, headers, _prepared(order), disassemblyChecklist=[
        {"component": "Haste", "status": "Conforme", "notes": ""},
        {"component": "Vedação", "status": "", "notes": ""},
    ])
    assert before.status_code == 409
    assert before.json["error"] == "evaluation_before_start"
    started = _put_order(client, headers, _prepared(order), disassemblyAction="start").json
    first = _put_order(client, headers, started, disassemblyAction="assess", disassemblyIndex=0,
                       disassemblyChecklist=[{**started["disassemblyChecklist"][0], "status": "Conforme"}, started["disassemblyChecklist"][1]])
    assert first.status_code == 200
    stale = _put_order(client, headers, started, disassemblyAction="assess", disassemblyIndex=0,
                       disassemblyChecklist=[{**started["disassemblyChecklist"][0], "status": "Conforme"}, started["disassemblyChecklist"][1]])
    assert stale.status_code == 409
    assert stale.json["error"] == "stale_service_order"
    item = first.json["disassemblyChecklist"][0]
    assert item["confirmedBy"]["id"]
    assert item["confirmedAt"].endswith("+00:00")
    assert not first.json["disassemblyComplete"]
    tampered = _put_order(client, headers, first.json, disassemblyAction="assess", disassemblyIndex=0,
                          disassemblyChecklist=[{**item, "status": "Não conforme"}, first.json["disassemblyChecklist"][1]])
    assert tampered.status_code == 409
    assert tampered.json["error"] == "confirmed_evaluation_locked"
    assert _put_order(client, headers, first.json, orderType="Acumulador").status_code == 409
    budget_update = _put_order(client, headers, first.json, disassemblyChecklist=[
        {**item, "budgetItem": "Haste nova", "budgetQuantity": "1"}, first.json["disassemblyChecklist"][1]])
    assert budget_update.status_code == 200
    assert budget_update.json["disassemblyChecklist"][0]["budgetItem"] == "Haste nova"
    reloaded = client.get(f"/service-orders/{order['id']}", headers=headers)
    assert reloaded.json["disassemblyChecklist"][0]["confirmedAt"] == item["confirmedAt"]


def test_last_assessment_finishes_checklist_and_advance_requires_justification(service_orders_client):
    client = service_orders_client
    headers = login(client)
    order = _new_cylinder(client, headers, "30993", ["Vedação"])
    started = _put_order(client, headers, _prepared(order), disassemblyAction="start").json
    assessed = _put_order(client, headers, started, disassemblyAction="assess", disassemblyIndex=0,
                          disassemblyChecklist=[{**started["disassemblyChecklist"][0], "status": "Não conforme"}])
    assert assessed.status_code == 200
    assert assessed.json["disassemblyComplete"] is True
    assert assessed.json["disassemblyEndedAt"].endswith("+00:00")
    assert assessed.json["stage"] == "desmontagem"
    admin = login(client, "admin@rkm.com.br")
    rejected = _put_order(client, admin, assessed.json, stage="orcamento")
    assert rejected.status_code == 409
    assert rejected.json["error"] == "justification_required"
    confirmed = _put_order(client, admin, assessed.json, stage="orcamento",
                           disassemblyChecklist=[{**assessed.json["disassemblyChecklist"][0], "notes": "Vazamento"}])
    assert confirmed.status_code == 200
    assert confirmed.json["disassemblyComplete"] is True
    assert confirmed.json["disassemblyEndedAt"].endswith("+00:00")
    assert confirmed.json["stage"] == "orcamento"
    budget = _put_order(client, admin, confirmed.json, disassemblyChecklist=[
        {**confirmed.json["disassemblyChecklist"][0], "budgetItem": "Jogo de vedações", "budgetQuantity": "1"}])
    assert budget.status_code == 200, budget.json
    assert budget.json["disassemblyChecklist"][0]["budgetItem"] == "Jogo de vedações"
    assert budget.json["disassemblyChecklist"][0]["confirmedAt"] == confirmed.json["disassemblyChecklist"][0]["confirmedAt"]
    stale_after_advance = _put_order(client, headers, confirmed.json, disassemblyNotes="Formulário antigo")
    assert stale_after_advance.status_code == 409
    assert stale_after_advance.json["error"] == "stale_service_order"


def test_legacy_and_non_cylinder_orders_keep_their_workflow(service_orders_client):
    client = service_orders_client
    headers = login(client, "admin@rkm.com.br")
    legacy = client.post("/service-orders", headers=headers, json={
        **order_payload("30994"), "orderType": "Cilindro hidráulico", "stage": "orcamento",
        "disassemblyStartedAt": "2025-01-02T10:00", "disassemblyChecklist": [
            {"component": "Haste", "status": "Conforme", "notes": ""}],
    })
    assert legacy.status_code == 201
    updated = _put_order(client, headers, legacy.json, stage="reparo", diagnosis="Orçamento histórico")
    assert updated.status_code == 200
    assert updated.json["disassemblyChecklist"][0].get("confirmedAt") is None
    assert updated.json["disassemblyStartedAt"] == "2025-01-02T10:00"
    other = client.post("/service-orders", headers=headers, json={**order_payload("30995"), "orderType": "Acumulador"})
    assert other.status_code == 201
    assert _put_order(client, headers, other.json, stage="orcamento").status_code == 200


def test_confirmed_photo_cannot_be_deleted_directly(service_orders_client):
    client = service_orders_client
    headers = login(client)
    with app.app_context():
        database = auth_database.session()
        database.add(File(id="f-confirmed", storage_key="files/confirmed.jpg", original_name="confirmed.jpg",
                          content_type="image/jpeg", size=10, etag="etag", uploaded_by_id="u1",
                          uploaded_by_name="Mecânico", uploaded_at=datetime.now(timezone.utc)))
        database.commit()
        database.close()
    order = _new_cylinder(client, headers, "30996", ["Haste"])
    started = _put_order(client, headers, _prepared(order), disassemblyAction="start").json
    confirmed = _put_order(client, headers, started, disassemblyAction="assess", disassemblyIndex=0,
                           disassemblyChecklist=[{**started["disassemblyChecklist"][0], "status": "Conforme"}],
                           photos={**started.get("photos", {}), "disassemblyChecklist-0": [{"id": "f-confirmed", "key": "files/confirmed.jpg"}]})
    assert confirmed.status_code == 200, confirmed.json
    delete = client.delete("/files/files/confirmed.jpg", headers=headers)
    assert delete.status_code == 409
    assert delete.json["error"] == "confirmed_evidence_locked"


def test_pcp_can_start_and_confirm_disassembly(service_orders_client):
    client = service_orders_client
    admin = login(client, "admin@rkm.com.br")
    pcp = login(client, "pcp@rkm.com.br")
    order = _new_cylinder(client, admin, "30997", ["Haste"])
    attempted = _put_order(client, pcp, _prepared(order), disassemblyAction="start")
    assert attempted.status_code == 200
    started = attempted.json
    attempted = _put_order(client, pcp, started, disassemblyAction="assess", disassemblyIndex=0)
    assert attempted.status_code == 409
    assert attempted.json["error"] == "invalid_assessment"


def test_legacy_in_disassembly_requires_explicit_new_start_without_inventing_assessment_time(service_orders_client):
    client = service_orders_client
    headers = login(client)
    order = _new_cylinder(client, headers, "30998", ["Haste"])
    with app.app_context():
        database = auth_database.session()
        saved = database.get(ServiceOrder, order["id"])
        saved.payload = {**saved.payload, "disassemblyStartedAt": "2025-01-02T10:00",
                         "disassemblyChecklist": [{"component": "Haste", "status": "Conforme", "notes": ""}]}
        database.commit()
        database.close()
    legacy = client.get(f"/service-orders/{order['id']}", headers=headers).json
    assert legacy["disassemblyChecklist"][0].get("firstAssessedAt") is None
    started = _put_order(client, headers, _prepared(legacy), disassemblyAction="start")
    assert started.status_code == 200
    assert started.json["disassemblyStartedAt"].endswith("+00:00")
    assert started.json["disassemblyStartedAt"] != "2025-01-02T10:00"
    assert started.json["disassemblyChecklist"][0].get("firstAssessedAt") is None
    reassessed = _put_order(client, headers, started.json, disassemblyAction="assess", disassemblyIndex=0,
                            disassemblyChecklist=[{**started.json["disassemblyChecklist"][0], "status": "Conforme"}])
    assert reassessed.status_code == 200, reassessed.json
    assert reassessed.json["disassemblyChecklist"][0]["firstAssessedAt"].endswith("+00:00")


def test_conforming_component_can_be_confirmed_immediately_after_assessment(service_orders_client):
    client = service_orders_client
    headers = login(client)
    order = _new_cylinder(client, headers, "30999", ["Camisa"])
    started = _put_order(client, headers, _prepared(order), disassemblyAction="start").json
    assessed = _put_order(client, headers, started, disassemblyAction="assess", disassemblyIndex=0,
                          disassemblyChecklist=[{**started["disassemblyChecklist"][0], "status": "Conforme"}]).json
    assert assessed["disassemblyChecklist"][0]["confirmedAt"]
    assert assessed["disassemblyComplete"] is True


def test_mechanic_updates_preserve_receiving_fields_and_photos(service_orders_client):
    client = service_orders_client
    admin = login(client, "admin@rkm.com.br")
    mechanic = login(client)
    order = client.post("/service-orders", headers=admin, json={
        **order_payload("31000"), "orderType": "Cilindro hidráulico",
        "cylinderOptionalItems": ["Haste"], "disassemblyChecklist": [{"component": "Haste", "status": "", "notes": ""}],
        "receivedBy": "Recebimento RKM", "photos": {"arrival": [{"id": "arrival-photo"}]},
    }).json
    seen = client.get(f"/service-orders/{order['id']}", headers=mechanic).json
    started = _put_order(client, mechanic, _prepared(seen), disassemblyAction="start")
    assert started.status_code == 200
    reloaded = client.get(f"/service-orders/{order['id']}", headers=admin).json
    assert reloaded["receivedBy"] == "Recebimento RKM"
    assert reloaded["photos"]["arrival"] == [{"id": "arrival-photo"}]


def test_repair_assignment_start_and_completion_advance_order(service_orders_client):
    client = service_orders_client
    mechanic = login(client)
    order = _repair_order(client, "31001")

    assigned = _put_order(
        client,
        mechanic,
        order,
        repairMechanic="Mecânico RKM",
        repairAction="assign_mechanic",
    )
    assert assigned.status_code == 200
    assert assigned.json["repairMechanicAssignedAt"].endswith("+00:00")
    assert assigned.json["repairMechanicAssignedBy"]["id"]

    started = _put_order(client, mechanic, assigned.json, repairAction="start")
    assert started.status_code == 200
    assert started.json["repairStartedAt"].endswith("+00:00")
    assert started.json["repairTimingVersion"] == 1

    stale_start = _put_order(client, mechanic, assigned.json, repairAction="start")
    assert stale_start.status_code == 409
    assert stale_start.json["error"] == "stale_service_order"

    completed = _put_order(
        client,
        mechanic,
        started.json,
        repairAction="complete_item",
        repairComponent="Haste",
        repairLineIndex=0,
    )
    assert completed.status_code == 200
    assert completed.json["stage"] == "entrega"
    assert completed.json["status"] == "Em entrega"
    line = completed.json["disassemblyChecklist"][0]
    assert line["repairCompletedAt"].endswith("+00:00")
    assert line["repairCompletedBy"]["id"]


def test_repair_locks_server_timestamps_and_budget_after_start(service_orders_client):
    client = service_orders_client
    mechanic = login(client)
    order = _repair_order(client, "31002")

    forged = _put_order(
        client,
        mechanic,
        order,
        repairMechanicAssignedAt="2026-01-01T12:00:00+00:00",
    )
    assert forged.status_code == 409
    assert forged.json["error"] == "repair_transition_requires_action"

    assigned = _put_order(
        client,
        mechanic,
        order,
        repairMechanic="Mecânico RKM",
        repairAction="assign_mechanic",
    ).json
    started = _put_order(client, mechanic, assigned, repairAction="start").json
    changed_budget = [
        {**started["disassemblyChecklist"][0], "budgetItem": "Outra usinagem"}
    ]
    rejected = _put_order(client, mechanic, started, disassemblyChecklist=changed_budget)
    assert rejected.status_code == 409
    assert rejected.json["error"] == "repair_budget_locked"


def test_seal_repair_advances_after_every_budget_line_is_completed(service_orders_client):
    client = service_orders_client
    mechanic = login(client)
    order = _repair_order(
        client,
        "31003",
        {
            "component": "Vedação",
            "status": "Não conforme",
            "budgetItems": [
                {"budgetItem": "Vedação da haste", "budgetUnit": "un", "budgetQuantity": "1"},
                {"budgetItem": "Vedação do pistão", "budgetUnit": "un", "budgetQuantity": "2"},
            ],
        },
    )
    assigned = _put_order(
        client,
        mechanic,
        order,
        repairMechanic="Mecânico RKM",
        repairAction="assign_mechanic",
    ).json
    started = _put_order(client, mechanic, assigned, repairAction="start").json

    first_line = _put_order(
        client,
        mechanic,
        started,
        repairAction="complete_item",
        repairComponent="Vedação",
        repairLineIndex=0,
    )
    assert first_line.status_code == 200
    assert first_line.json["stage"] == "reparo"
    assert first_line.json["disassemblyChecklist"][0]["budgetItems"][0]["repairCompletedAt"]
    assert first_line.json["disassemblyChecklist"][0]["budgetItems"][1].get("repairCompletedAt") is None

    last_line = _put_order(
        client,
        mechanic,
        first_line.json,
        repairAction="complete_item",
        repairComponent="Vedação",
        repairLineIndex=1,
    )
    assert last_line.status_code == 200
    assert last_line.json["stage"] == "entrega"
    assert all(line["repairCompletedAt"] for line in last_line.json["disassemblyChecklist"][0]["budgetItems"])
