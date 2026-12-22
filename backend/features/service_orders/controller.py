"""HTTP controllers for service orders."""

from __future__ import annotations

from datetime import datetime, timezone
from uuid import uuid4

from flask import g, jsonify, request
from flask_smorest import Blueprint
from sqlalchemy.exc import IntegrityError

try:
    from ..auth.controller import require_one_of_permissions, require_specific_permission
    from ..auth.model import authorization_role
    from ..auth.repository import session
except ImportError:
    from features.auth.controller import require_one_of_permissions, require_specific_permission
    from features.auth.model import authorization_role
    from features.auth.repository import session

from .model import ArrivalMethod, ServiceOrder, ServiceOrderStageChange
from . import service_order_orchestrator as orchestrator
from .disassembly import apply_disassembly_transition, normalize_disassembly_checklist
try:
    from ..clients.repository import find_client
    from ..file_storage.repository import find_record_by_id
except ImportError:
    from features.clients.repository import find_client
    from features.file_storage.repository import find_record_by_id
from .policy import can_create_service_order, can_edit_service_order_stage
from .repository import find_service_order, list_service_orders
from .schema import ServiceOrderInputSchema, normalize_order_number
from .service import (
    DELIVERY_FIELDS,
    DeliveryError,
    WarrantyOrderError,
    confirm_delivery,
    create_service_order,
    create_warranty_service_order,
)
from .serialization import (
    serialize_service_order,
    serialize_service_order_stage_catalog,
)
from .stages import ServiceOrderStage, parse_stage


SERVICE_ORDERS_BLUEPRINT = Blueprint(
    "service_orders",
    __name__,
    url_prefix="/service-orders",
    description="Ordens de serviço e seu documento operacional flexível.",
)

@SERVICE_ORDERS_BLUEPRINT.get("/stages")
@require_one_of_permissions("service.view_assigned", "service.view_status", "service.budget.view")
def list_stages():
    return jsonify(serialize_service_order_stage_catalog(authorization_role(g.current_user.role)))


def _validated_payload():
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return None, None, None, (jsonify({"error": "invalid_json"}), 400)
    if payload.get("arrivalMethod") == "":
        payload["arrivalMethod"] = None
    try:
        data = ServiceOrderInputSchema().load(payload)
    except Exception:
        return None, None, None, (jsonify({"error": "validation_failed"}), 400)
    order_number = normalize_order_number(data["orderNumber"])
    if not order_number:
        return None, None, None, (jsonify({"error": "order_number_required"}), 400)
    try:
        stage = parse_stage(data["stage"])
    except ValueError as error:
        return None, None, None, (jsonify({"error": str(error)}), 400)
    normalized = {
        **payload,
        **data,
        "orderNumber": order_number,
        "stage": stage.value,
    }
    normalized.pop("clientId", None)
    normalized.pop("invoiceFileId", None)
    normalized.pop("invoiceFile", None)
    normalized.pop("client", None)
    normalized.pop("arrivalMethod", None)
    for field in DELIVERY_FIELDS:
        normalized.pop(field, None)
    normalized = normalize_disassembly_checklist(normalized)
    return normalized, data["clientId"], data.get("invoiceFileId"), None


@SERVICE_ORDERS_BLUEPRINT.get("")
@require_one_of_permissions("service.view_assigned", "service.view_status", "service.budget.view")
def list_orders():
    database = session()
    try:
        orders = list_service_orders(database, request.args.get("status", "").strip())
        role = authorization_role(g.current_user.role)
        return jsonify([serialize_service_order(order, role) for order in orders])
    finally:
        database.close()


@SERVICE_ORDERS_BLUEPRINT.get("/<order_id>")
@require_one_of_permissions("service.view_assigned", "service.view_status", "service.budget.view")
def get_order(order_id: str):
    database = session()
    try:
        order = find_service_order(database, normalize_order_number(order_id))
        if not order:
            return jsonify({"error": "service_order_not_found"}), 404
        return jsonify(serialize_service_order(order, authorization_role(g.current_user.role)))
    finally:
        database.close()


@SERVICE_ORDERS_BLUEPRINT.get("/<order_id>/stage-history")
@require_one_of_permissions("service.view_assigned", "service.view_status", "service.budget.view")
def get_order_stage_history(order_id: str):
    database = session()
    try:
        order = find_service_order(database, normalize_order_number(order_id))
        if not order:
            return jsonify({"error": "service_order_not_found"}), 404
        return jsonify([
            {
                "fromStage": change.from_stage,
                "toStage": change.to_stage,
                "changedAt": change.changed_at.replace(
                    tzinfo=change.changed_at.tzinfo or timezone.utc
                ).astimezone(timezone.utc).isoformat(),
                "changedBy": {
                    "id": change.changed_by_id,
                    "name": change.changed_by_name,
                },
            }
            for change in order.stage_changes
        ])
    finally:
        database.close()


@SERVICE_ORDERS_BLUEPRINT.post("/<order_id>/delivery")
@require_one_of_permissions("service.edit_assigned", "service.update_initial", "service.budget.update")
def confirm_order_delivery(order_id: str):
    role = authorization_role(g.current_user.role)
    if not can_edit_service_order_stage(role, ServiceOrderStage.ENTREGA):
        return jsonify({"error": "service_order_update_restricted"}), 403
    request_payload = request.get_json(silent=True)
    warranty_days = request_payload.get("warrantyDays") if isinstance(request_payload, dict) else None
    database = session()
    try:
        order = database.query(ServiceOrder).filter_by(
            id=normalize_order_number(order_id)
        ).with_for_update().one_or_none()
        if not order:
            return jsonify({"error": "service_order_not_found"}), 404
        try:
            confirm_delivery(order, g.current_user, warranty_days)
        except DeliveryError as error:
            status_code = 400 if error.code == "warranty_period_required" else 409
            return jsonify({"error": error.code}), status_code
        database.commit()
        return jsonify(serialize_service_order(order, role))
    finally:
        database.close()


@SERVICE_ORDERS_BLUEPRINT.post("/<order_id>/warranty")
@require_one_of_permissions(
    "service.create", "service.update_initial", "service.edit_assigned", "service.budget.update"
)
def create_warranty_order(order_id: str):
    request_payload = request.get_json(silent=True)
    customer_report = request_payload.get("customerReport") if isinstance(request_payload, dict) else None
    if not isinstance(customer_report, str) or not customer_report.strip():
        return jsonify({"error": "warranty_report_required"}), 400

    database = session()
    try:
        source = database.query(ServiceOrder).filter_by(
            id=normalize_order_number(order_id)
        ).one_or_none()
        if not source:
            return jsonify({"error": "service_order_not_found"}), 404
        try:
            created_order = create_warranty_service_order(
                database, source, customer_report.strip(), g.current_user
            )
        except WarrantyOrderError as error:
            status_code = 400 if error.code == "warranty_report_required" else 409
            return jsonify({"error": error.code}), status_code
        except IntegrityError:
            return jsonify({"error": "service_order_create_failed"}), 500
        return jsonify(serialize_service_order(created_order, authorization_role(g.current_user.role))), 201
    finally:
        database.close()


@SERVICE_ORDERS_BLUEPRINT.post("")
@require_specific_permission("service.create")
def create_order():
    raw_payload = request.get_json(silent=True) or {}
    payload, client_id, invoice_file_id, error = _validated_payload()
    if error:
        return error
    role = authorization_role(g.current_user.role)
    if not can_create_service_order(role, parse_stage(payload["stage"])):
        return jsonify({"error": "service_order_stage_restricted"}), 403
    if payload.get("disassemblyAction"):
        return jsonify({"error": "save_order_before_disassembly"}), 409
    database = session()
    client = find_client(database, client_id)
    if not client:
        database.close()
        return jsonify({"error": "client_required_or_not_found"}), 400
    invoice_file = (
        find_record_by_id(database, invoice_file_id)
        if invoice_file_id
        else None
    )
    if invoice_file_id and not invoice_file:
        database.close()
        return jsonify({"error": "invoice_file_not_found"}), 400
    now = datetime.now(timezone.utc)
    if payload["stage"] in {"recebimento", "identificacao", "desmontagem"}:
        error = apply_disassembly_transition(
            {}, payload, g.current_user, payload["stage"], payload["stage"], can_correct=False
        )
        if error:
            database.close()
            return jsonify({"error": error}), 409
    payload["updatedAt"] = now.isoformat()
    try:
        order = create_service_order(
            database,
            order_number=payload["orderNumber"],
            client_id=client.id,
            invoice_file_id=invoice_file.id if invoice_file else None,
            created_by=g.current_user.id,
            status=payload.get("status", "Recebido"),
            stage=payload["stage"],
            arrival_method=ArrivalMethod(raw_payload["arrivalMethod"])
            if raw_payload.get("arrivalMethod")
            else None,
            payload=payload,
            now=now,
        )
        database.commit()
        return jsonify(serialize_service_order(order, role)), 201
    except IntegrityError:
        database.rollback()
        return jsonify({"error": "service_order_already_exists"}), 409
    finally:
        database.close()


@SERVICE_ORDERS_BLUEPRINT.put("/<order_id>")
@require_one_of_permissions("service.edit_assigned", "service.update_initial", "service.budget.update")
def update_order(order_id: str):
    raw_payload = request.get_json(silent=True) or {}
    payload, client_id, invoice_file_id, error = _validated_payload()
    if error:
        return error
    normalized_id = normalize_order_number(order_id)
    if normalized_id != payload["orderNumber"]:
        return jsonify({"error": "order_number_cannot_change"}), 400
    database = session()
    try:
        order = database.query(ServiceOrder).filter_by(id=normalized_id).with_for_update().one_or_none()
        if not order:
            return jsonify({"error": "service_order_not_found"}), 404
        workflow = orchestrator.update_service_order(order.payload, payload, g.current_user)
        if workflow.error:
            status_code = 403 if workflow.error == "service_order_update_restricted" else 409
            return jsonify({"error": workflow.error}), status_code
        payload = {
            **workflow.payload,
            **{field: order.payload[field] for field in DELIVERY_FIELDS if field in order.payload},
        }
        previous_stage = order.stage
        stage_changed = workflow.stage.value != previous_stage
        order.status = payload.get("status", order.status)
        order.stage = workflow.stage.value
        client = find_client(database, client_id)
        if not client:
            return jsonify({"error": "client_required_or_not_found"}), 400
        invoice_file = (
            find_record_by_id(database, invoice_file_id)
            if invoice_file_id
            else None
        )
        if invoice_file_id and not invoice_file:
            return jsonify({"error": "invoice_file_not_found"}), 400
        if authorization_role(g.current_user.role) != "mechanic":
            order.client_id = client.id
            order.invoice_file_id = invoice_file.id if invoice_file else None
            order.arrival_method = (
                ArrivalMethod(raw_payload["arrivalMethod"])
                if raw_payload.get("arrivalMethod")
                else None
            )
        order.updated_at = datetime.now(timezone.utc)
        payload["updatedAt"] = order.updated_at.isoformat()
        order.payload = payload
        if stage_changed:
            database.add(ServiceOrderStageChange(
                id=str(uuid4()),
                service_order_id=order.id,
                from_stage=previous_stage,
                to_stage=workflow.stage.value,
                changed_at=order.updated_at,
                changed_by_id=g.current_user.id,
                changed_by_name=g.current_user.name,
            ))
        database.commit()
        return jsonify(serialize_service_order(order, authorization_role(g.current_user.role)))
    finally:
        database.close()


@SERVICE_ORDERS_BLUEPRINT.delete("/<order_id>")
@require_specific_permission("service.delete")
def delete_order(order_id: str):
    database = session()
    try:
        order = find_service_order(database, normalize_order_number(order_id))
        if not order:
            return jsonify({"error": "service_order_not_found"}), 404
        database.delete(order)
        database.commit()
        return "", 204
    finally:
        database.close()


def register_service_orders(app) -> None:
    app.extensions["rkm_openapi"].register_blueprint(SERVICE_ORDERS_BLUEPRINT)
