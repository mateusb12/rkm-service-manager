"""Role-aware service order serialization."""

from __future__ import annotations

from typing import Any, Callable
from datetime import timezone

from .model import ServiceOrder
from .disassembly import DIMENSIONS, normalize_disassembly_checklist
from .repair import repair_items_completed
from ..file_storage.model import serialize_file
from .policy import ServiceOrderSection, service_order_stage_capabilities, visible_sections
from .service import DEFAULT_WARRANTY_DAYS, DELIVERY_FIELDS, WARRANTY_OPTIONS
from .stages import SERVICE_ORDER_STAGES, STAGE_LABELS, STAGE_STATUSES, ServiceOrderStage


def _utc_iso(value):
    return value.replace(tzinfo=value.tzinfo or timezone.utc).astimezone(timezone.utc).isoformat() if value else None


def serialize_service_order_stage_catalog(role: str) -> list[dict[str, Any]]:
    return [
        {
            "id": stage.value,
            "label": STAGE_LABELS[stage],
            "status": STAGE_STATUSES[stage],
            "position": position,
            **service_order_stage_capabilities(role, stage),
            **({"warrantyOptions": WARRANTY_OPTIONS} if stage == ServiceOrderStage.ENTREGA else {}),
        }
        for position, stage in enumerate(SERVICE_ORDER_STAGES, start=1)
    ]


def _section(
    payload: dict[str, Any],
    fields: tuple[str, ...],
    photo_category: str | None = None,
    photo_category_prefixes: tuple[str, ...] = (),
) -> dict[str, Any]:
    result = {field: payload[field] for field in fields if field in payload}
    if photo_category:
        photos = payload.get("photos") or {}
        result["photos"] = {
            category: files
            for category, files in photos.items()
            if category == photo_category
            or any(category.startswith(prefix) for prefix in photo_category_prefixes)
        }
    return result


def _build_service_order_payload(order: ServiceOrder) -> dict[str, Any]:
    payload = normalize_disassembly_checklist(order.payload or {})
    if order.client:
        payload["client"] = order.client.nome_fantasia or order.client.razao_social
    payload["clientId"] = order.client_id
    payload["invoiceFileId"] = order.invoice_file_id
    payload["invoiceFile"] = serialize_file(order.invoice_file) if order.invoice_file else None
    if order.arrival_method:
        payload["arrivalMethod"] = order.arrival_method.value
    if payload.get("deliveryConfirmedAt"):
        payload.setdefault("warrantyDays", DEFAULT_WARRANTY_DAYS)
    return payload


SECTION_SERIALIZERS: dict[ServiceOrderSection, Callable[[dict[str, Any]], dict[str, Any]]] = {
    ServiceOrderSection.RECEBIMENTO: lambda payload: _section(
        payload,
        (
            "client", "orderNumber", "invoiceNumber", "invoiceFileId", "invoiceFile",
            "expectedDeliveryDate", "urgent",
            "requester", "openingDate", "arrivalMethod", "receivedBy", "seller", "deliveredBy",
            "receivedAccessories",
        ),
        "arrival",
    ),
    ServiceOrderSection.IDENTIFICACAO: lambda payload: _section(
        payload,
        (
            "orderType", "clientReference", "equipment", "claimedDefect", "hydraulic", "pneumatic", "fluidApplication",
            "equipmentLocation", "cylinderOptionalItems", "cylinderOptionalItemsOther",
        ),
    ),
    ServiceOrderSection.DESMONTAGEM: lambda payload: _section(
        payload,
        (
            "disassemblyOperator", "disassemblyStartedAt", "disassemblyEndedAt",
            "disassemblyControlled", "partsSeparated", "oilCollected", "disassemblyNotes",
            "partsDisposition", "disassemblyChecklist", *DIMENSIONS, "cylinderOptionalItems", "cylinderOptionalItemsOther",
        ),
        "disassembly",
        ("disassemblyChecklist-",),
    ),
    ServiceOrderSection.ORCAMENTO: lambda payload: _section(
        payload,
        (
            "diagnosis", "measurements", "repairRecommendation", "approvalRequired",
            "approvalStatus", "approvalDecisionAt", "materialStatus", "approvalReference", "disassemblyChecklist",
        ),
        "diagnosis",
    ),
    ServiceOrderSection.REPARO: lambda payload: _section(
        payload,
        (
            "repairMechanic", "repairMechanicAssignedAt", "repairMechanicAssignedBy", "repairStartedAt",
            "repairTimingVersion", "repairCompletedAt", "workPerformed", "testResult", "qualityApproved",
            "disassemblyChecklist",
        ),
        "execution",
    ),
    ServiceOrderSection.ENTREGA: lambda payload: _section(payload, DELIVERY_FIELDS),
}


def get_service_order_stage(order: ServiceOrder) -> ServiceOrderStage:
    return ServiceOrderStage(order.stage)


def serialize_service_order_summary(order: ServiceOrder) -> dict[str, Any]:
    payload = _build_service_order_payload(order)
    stage = get_service_order_stage(order)
    return {
        "id": order.id,
        "orderNumber": order.order_number,
        "createdAt": _utc_iso(order.created_at),
        "createdBy": {
            "id": order.created_by,
            "name": order.created_by_user.name if order.created_by_user else "",
        },
        "client": payload.get("client", ""),
        "seller": payload.get("seller", ""),
        "clientId": order.client_id,
        "arrivalMethod": order.arrival_method.value if order.arrival_method else None,
        "clientDetails": {
            "id": order.client.id,
            "razaoSocial": order.client.razao_social,
            "nomeFantasia": order.client.nome_fantasia,
        } if order.client else None,
        "invoiceFileId": order.invoice_file_id,
        "invoiceFile": serialize_file(order.invoice_file) if order.invoice_file else None,
        "orderType": payload.get("orderType", ""),
        "equipment": payload.get("equipment", ""),
        "status": order.status,
        "stage": stage.value,
        "stageLabel": STAGE_LABELS[stage],
        "awaitingDisassembly": stage == ServiceOrderStage.DESMONTAGEM,
        "awaitingCustomerApproval": (
            stage == ServiceOrderStage.ORCAMENTO
            and payload.get("approvalStatus", "Pendente") == "Pendente"
        ),
        "awaitingRepair": (
            stage in {ServiceOrderStage.ORCAMENTO, ServiceOrderStage.REPARO}
            and payload.get("approvalStatus") == "Aprovada"
            and not payload.get("repairTimingVersion")
        ),
        "repairItemsCompleted": repair_items_completed(payload),
        "updatedAt": _utc_iso(order.updated_at),
    }


def serialize_service_order(order: ServiceOrder, role: str) -> dict[str, Any]:
    payload = _build_service_order_payload(order)
    stage = get_service_order_stage(order)
    summary = serialize_service_order_summary(order)
    result = {
        **summary,
        "createdAt": _utc_iso(order.created_at),
    }
    if role == "pcp":
        result["availableThroughStage"] = ServiceOrderStage.IDENTIFICACAO.value
    for section in visible_sections(role):
        section_payload = SECTION_SERIALIZERS[section](payload)
        result[section.value] = section_payload
        if role in {"pcp", "mechanic", "workshop_supervisor", "commercial"}:
            # Keep the current form compatible while exposing only permitted fields.
            if "photos" in section_payload:
                section_payload = {**section_payload, "photos": {**result.get("photos", {}), **section_payload["photos"]}}
            result.update(section_payload)

    # Mechanics may inspect every photo attached to an OS without gaining
    # access to the receiving fields or navigating to that step in the stepper.
    if role == "mechanic":
        result["photos"] = payload.get("photos") or {}

    if role == "commercial":
        result["photos"] = {"arrival": (payload.get("photos") or {}).get("arrival") or []}
        # The commercial budget report consolidates these details from earlier
        # stages. Expose only the fields rendered by that report, without
        # granting access to those stages for editing.
        report_fields = (
            "invoiceNumber", "openingDate", "claimedDefect",
            "cylinderInternalDiameter", "cylinderExternalDiameter", "cylinderLength",
            "cylinderRodDiameter", "cylinderRodLength", "cylinderStroke",
            "disassemblyOperator", "disassemblyStartedAt", "disassemblyEndedAt",
            "disassemblyNotes",
        )
        result.update({field: payload[field] for field in report_fields if field in payload})

    # Keep the existing flat response for roles that can inspect the full OS.
    if role == "admin":
        result.update(payload)
        # Older payloads may contain stale dashboard metrics. Keep the values
        # derived from the current stage and workflow data in the summary.
        result.update(
            {
                "id": order.id,
                "orderNumber": order.order_number,
                "status": order.status,
                "stage": stage.value,
                "stageLabel": STAGE_LABELS[stage],
                "awaitingDisassembly": summary["awaitingDisassembly"],
                "awaitingCustomerApproval": summary["awaitingCustomerApproval"],
                "awaitingRepair": summary["awaitingRepair"],
                "repairItemsCompleted": summary["repairItemsCompleted"],
                "createdAt": _utc_iso(order.created_at),
                "updatedAt": _utc_iso(order.updated_at),
            }
        )
    return result
