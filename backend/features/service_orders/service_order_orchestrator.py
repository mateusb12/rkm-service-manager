"""Coordinate service-order workflow updates and server-owned transitions."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone

try:
    from ..auth.model import authorization_role
except ImportError:
    from features.auth.model import authorization_role

from .disassembly import DIMENSIONS, apply_disassembly_transition, normalize_disassembly_checklist
from .policy import can_update_service_order
from .repair import apply_repair_transition
from .stages import SERVICE_ORDER_STAGES, STAGE_STATUSES, ServiceOrderStage, parse_stage


MECHANIC_DISASSEMBLY_FIELDS = {
    "orderNumber", "stage", "status", "updatedAt", "disassemblyAction", "disassemblyIndex",
    "disassemblyOperator", "disassemblyControlled", "partsSeparated", "oilCollected",
    "disassemblyNotes", "partsDisposition", "disassemblyChecklist", "cylinderOptionalItems",
    "cylinderOptionalItemsOther", *DIMENSIONS,
}

MECHANIC_REPAIR_FIELDS = {
    "orderNumber", "stage", "status", "updatedAt", "repairAction", "repairComponent", "repairLineIndex",
    "repairMechanic", "repairMechanicAssignedAt", "repairMechanicAssignedBy", "repairStartedAt",
    "repairTimingVersion", "repairCompletedAt", "workPerformed", "testResult",
    "qualityApproved", "disassemblyChecklist",
}

SERVER_TIMED_WORK = (
    "disassemblyStartedAt",
    "repairMechanicAssignedAt",
    "repairTimingVersion",
    "approvalDecisionAt",
)


@dataclass(frozen=True)
class ServiceOrderUpdateResult:
    error: str | None
    stage: ServiceOrderStage
    payload: dict


def _merge_mechanic_payload(existing: dict, incoming: dict, current_stage: ServiceOrderStage) -> dict:
    allowed_fields = MECHANIC_REPAIR_FIELDS if current_stage == ServiceOrderStage.REPARO else MECHANIC_DISASSEMBLY_FIELDS
    merged = {**existing, **{key: value for key, value in incoming.items() if key in allowed_fields}}
    old_photos = dict(existing.get("photos") or {})
    for category, files in (incoming.get("photos") or {}).items():
        if current_stage == ServiceOrderStage.REPARO and category == "execution":
            old_photos[category] = files
        elif current_stage != ServiceOrderStage.REPARO and (
            category == "disassembly" or category.startswith("disassemblyChecklist-")
        ):
            old_photos[category] = files
    merged["photos"] = old_photos
    return merged


def update_service_order(existing: dict, incoming: dict, user) -> ServiceOrderUpdateResult:
    """Coordinate one service-order update through its role and transition rules."""
    existing = normalize_disassembly_checklist(existing)
    current_stage = parse_stage(existing.get("stage", "recebimento"))
    requested_stage = parse_stage(incoming["stage"])
    is_downgrade = SERVICE_ORDER_STAGES.index(requested_stage) < SERVICE_ORDER_STAGES.index(current_stage)
    target_stage = current_stage if is_downgrade else requested_stage
    role = authorization_role(user.role)

    has_server_owned_work = any(existing.get(field) for field in SERVER_TIMED_WORK)
    has_transition_action = incoming.get("disassemblyAction") or incoming.get("repairAction") or incoming.get("approvalAction")
    if (has_server_owned_work or has_transition_action) and incoming.get("updatedAt") != existing.get("updatedAt"):
        return ServiceOrderUpdateResult("stale_service_order", current_stage, incoming)
    if not can_update_service_order(role, current_stage, target_stage):
        return ServiceOrderUpdateResult("service_order_update_restricted", current_stage, incoming)

    if role == "mechanic":
        incoming = _merge_mechanic_payload(existing, incoming, current_stage)

    approval_action = incoming.pop("approvalAction", None)
    if (incoming.get("approvalDecisionAt") or None) != (existing.get("approvalDecisionAt") or None):
        return ServiceOrderUpdateResult("approval_transition_requires_action", current_stage, incoming)
    approval_status_changed = (incoming.get("approvalStatus") or "Pendente") != (
        existing.get("approvalStatus") or "Pendente"
    )
    if approval_status_changed and not approval_action:
        return ServiceOrderUpdateResult("approval_transition_requires_action", current_stage, incoming)
    if approval_action:
        if current_stage != ServiceOrderStage.ORCAMENTO or role != "admin":
            return ServiceOrderUpdateResult("approval_transition_requires_action", current_stage, incoming)
        if approval_action not in {"approve", "reject"}:
            return ServiceOrderUpdateResult("approval_transition_requires_action", current_stage, incoming)
        incoming["approvalStatus"] = "Aprovada" if approval_action == "approve" else "Recusada"
        incoming["approvalDecisionAt"] = datetime.now(timezone.utc).isoformat()

    if (
        current_stage == ServiceOrderStage.ORCAMENTO
        and SERVICE_ORDER_STAGES.index(requested_stage) > SERVICE_ORDER_STAGES.index(ServiceOrderStage.ORCAMENTO)
        and incoming.get("approvalStatus", existing.get("approvalStatus")) != "Aprovada"
    ):
        return ServiceOrderUpdateResult("customer_approval_required", current_stage, incoming)

    error = apply_disassembly_transition(
        existing,
        incoming,
        user,
        current_stage.value,
        target_stage.value,
        can_correct=role == "admin",
    )
    if error:
        return ServiceOrderUpdateResult(error, current_stage, incoming)

    error = apply_repair_transition(
        existing, incoming, user, current_stage.value, target_stage.value
    )
    if error:
        return ServiceOrderUpdateResult(error, current_stage, incoming)

    if incoming.get("stage") != requested_stage.value:
        target_stage = parse_stage(incoming["stage"])
    elif is_downgrade:
        incoming["stage"] = target_stage.value
        incoming["status"] = STAGE_STATUSES[target_stage]

    return ServiceOrderUpdateResult(None, target_stage, incoming)
